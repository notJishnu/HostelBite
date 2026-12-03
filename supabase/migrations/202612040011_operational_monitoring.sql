begin;
create table private.client_faults (
  id uuid primary key, code text not null check(code in ('render_failed','refresh_failed','command_uncertain','photo_failed')),
  app_version text not null check(length(app_version)<=30), platform text not null check(platform in ('android','ios','web')),
  reporter_hash text not null, created_at timestamptz not null default now()
);
create index client_faults_recent on private.client_faults(created_at desc);
alter table private.client_faults enable row level security;
revoke all on private.client_faults from public,anon,authenticated;
create table private.health_alerts (
  code text primary key, affected_count bigint not null default 0, active boolean not null default true,
  first_seen timestamptz not null default now(), last_seen timestamptz not null default now(), notified_at timestamptz
);
alter table private.health_alerts enable row level security;
revoke all on private.health_alerts from public,anon,authenticated;

-- Accept only coarse codes. No exception text, stack trace, email, message,
-- device token or profile fields are accepted by this endpoint.
create function public.hb_report_fault_v1(event_id uuid, fault_code text, app_version text, platform text)
returns void language plpgsql security definer set search_path='' as $$
declare reporter text; begin
  perform private.assert(exists(select 1 from private.profiles where id=auth.uid() and deleted_at is null),'Sign in to continue.');
  perform private.assert(event_id is not null and fault_code in ('render_failed','refresh_failed','command_uncertain','photo_failed'),'Invalid diagnostic code.');
  perform private.assert(app_version is not null and length(app_version) between 1 and 30 and platform in ('android','ios','web'),'Invalid diagnostic metadata.');
  -- Daily pseudonym supports rate limits without retaining a student identifier.
  reporter:=md5(auth.uid()::text||current_date::text);
  perform pg_advisory_xact_lock(hashtext(reporter));
  if (select count(*) from private.client_faults where reporter_hash=reporter and created_at>now()-interval '1 hour')>=10 then return; end if;
  insert into private.client_faults(id,code,app_version,platform,reporter_hash)
    values(event_id,fault_code,app_version,platform,reporter) on conflict(id) do nothing;
end $$;
revoke all on function public.hb_report_fault_v1(uuid,text,text,text) from public,anon;
grant execute on function public.hb_report_fault_v1(uuid,text,text,text) to authenticated;

create function private.scan_health() returns void language plpgsql security definer set search_path='' as $$
declare issue record; old private.health_alerts; recipient record; nid uuid; begin
  perform pg_advisory_xact_lock(721344902);
  for issue in
    select 'overdue_orders'::text as code,count(*)::bigint as affected from private.orders where status in ('pending','accepted') and deadline<now()-interval '2 minutes'
    union all select 'push_exhausted',count(*) from private.push_queue where sent_at is null and attempts>=5
    union all select 'push_stalled',count(*) from private.push_queue where sent_at is null and attempts<5 and available_at<now()-interval '5 minutes'
    union all select 'client_errors',case when count(*)>=5 then count(*) else 0 end from private.client_faults where created_at>now()-interval '15 minutes'
  loop
    select * into old from private.health_alerts where code=issue.code;
    if issue.affected=0 then
      update private.health_alerts set active=false,affected_count=0,last_seen=now() where code=issue.code;
      continue;
    end if;
    insert into private.health_alerts(code,affected_count) values(issue.code,issue.affected)
      on conflict(code) do update set active=true,affected_count=excluded.affected_count,last_seen=now(),
        first_seen=case when private.health_alerts.active then private.health_alerts.first_seen else now() end;
    if old.notified_at is null or old.notified_at<now()-interval '1 hour' then
      for recipient in select a.user_id from private.admin_members a join private.profiles p on p.id=a.user_id where p.deleted_at is null loop
        insert into private.notifications(user_id,title,body,category,data)
          values(recipient.user_id,'HostelBite service alert',replace(issue.code,'_',' ')||': '||issue.affected||'. Open team admin to investigate.','operations',jsonb_build_object('healthCode',issue.code)) returning id into nid;
        insert into private.push_queue(notification_id,token) select nid,token from private.device_tokens where user_id=recipient.user_id;
      end loop;
      update private.health_alerts set notified_at=now() where code=issue.code;
    end if;
  end loop;
  delete from private.client_faults where created_at<now()-interval '7 days';
end $$;
revoke all on function private.scan_health() from public,anon,authenticated;

create function public.hb_monitor_v1() returns jsonb language plpgsql security definer set search_path='' as $$
begin
  perform private.assert(private.is_admin(auth.uid()),'Admin access required.');
  return jsonb_build_object('activeAlerts',(select coalesce(jsonb_agg(jsonb_build_object('code',code,'count',affected_count,'since',private.millis(first_seen),'lastSeen',private.millis(last_seen)) order by code),'[]') from private.health_alerts where active),
    'recentClientErrors',(select count(*) from private.client_faults where created_at>now()-interval '24 hours'));
end $$;
revoke all on function public.hb_monitor_v1() from public,anon;
grant execute on function public.hb_monitor_v1() to authenticated;
commit;
