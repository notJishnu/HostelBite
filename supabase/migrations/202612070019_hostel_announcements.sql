begin;

create table private.announcements (
  id uuid primary key, creator_id uuid not null references private.profiles,
  title text not null check(length(title) between 2 and 120),
  body text not null check(length(body) between 2 and 4000),
  scope text not null check(scope in ('hostels','campus')),
  state text not null default 'draft' check(state in ('draft','published','archived')),
  expires_at timestamptz not null, published_at timestamptz, archived_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  revision integer not null default 1
);
create index announcements_updated on private.announcements(updated_at desc,id desc);
create index announcements_live on private.announcements(expires_at,id) where state='published';
create table private.announcement_targets (
  announcement_id uuid references private.announcements, hostel_id text references private.hostels,
  primary key(announcement_id,hostel_id)
);
create index announcement_targets_hostel on private.announcement_targets(hostel_id,announcement_id);
-- This additional capability is assigned explicitly by the database owner.
create table private.announcement_campus_publishers (
  user_id uuid primary key references private.admin_members(user_id) on delete cascade
);
create table private.announcement_activity (
  announcement_id uuid references private.announcements, user_id uuid references private.profiles,
  read_at timestamptz, queued_at timestamptz, primary key(announcement_id,user_id)
);
alter table private.announcements enable row level security;
alter table private.announcement_targets enable row level security;
alter table private.announcement_campus_publishers enable row level security;
alter table private.announcement_activity enable row level security;
revoke all on private.announcements,private.announcement_targets,private.announcement_campus_publishers,
  private.announcement_activity from public,anon,authenticated;
alter table private.profiles add column announcement_alerts boolean not null default false;
alter table private.notifications add column announcement_id uuid references private.announcements;
create index notifications_announcement on private.notifications(announcement_id) where announcement_id is not null;
create index profiles_announcement_alerts on private.profiles(hostel_id,id)
  where announcement_alerts and onboarded and deleted_at is null;

create function private.clear_announcement_activity() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  delete from private.announcement_activity where user_id=new.id;
  return new;
end $$;
create trigger announcement_account_closed after update of deleted_at on private.profiles
  for each row when (old.deleted_at is null and new.deleted_at is not null)
  execute function private.clear_announcement_activity();

create function private.announcement_visible(a private.announcements,who uuid) returns boolean
language sql stable set search_path='' as $$
  select a.state='published' and a.expires_at>statement_timestamp() and exists(
    select 1 from private.profiles p join private.hostels h on h.id=p.hostel_id and h.active
    join private.announcement_targets t on t.hostel_id=h.id and t.announcement_id=a.id
    where p.id=who and p.onboarded and p.deleted_at is null
  )
$$;

create function private.announcement_json(a private.announcements,who uuid,admin_view boolean)
returns jsonb language sql stable set search_path='' as $$
  select jsonb_build_object('id',a.id,'title',a.title,'body',a.body,'publishedAt',a.published_at,
    'expiresAt',a.expires_at,'read',exists(select 1 from private.announcement_activity r
      where r.announcement_id=a.id and r.user_id=who and r.read_at is not null))
  || case when admin_view then jsonb_build_object(
    'status',case when a.state='published' and a.expires_at<=statement_timestamp() then 'expired' else a.state end,
    'scope',a.scope,'creatorId',a.creator_id,'createdAt',a.created_at,'updatedAt',a.updated_at,
    'archivedAt',a.archived_at,'revision',a.revision,
    'hostelIds',case when a.scope='campus' then '[]'::jsonb else
      (select coalesce(jsonb_agg(t.hostel_id order by t.hostel_id),'[]') from private.announcement_targets t where t.announcement_id=a.id) end
  ) else '{}' end
$$;

create function public.hb_announcements_v1(admin_view boolean default false,
  before_at timestamptz default null,before_id uuid default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare who uuid:=auth.uid(); result jsonb; begin
  perform private.assert(exists(select 1 from private.profiles p where p.id=who and p.deleted_at is null),'Sign in to continue.');
  perform private.assert(admin_view is not null and (before_at is null)=(before_id is null),'Invalid page request.');
  perform private.assert(not admin_view or private.is_admin(who),'Admin access required.');
  with page as (
    select a from private.announcements a where (admin_view or private.announcement_visible(a,who))
      and (before_at is null or (a.updated_at,a.id)<(before_at,before_id))
    order by a.updated_at desc,a.id desc limit 21
  ), numbered as (
    select a,row_number() over(order by (a).updated_at desc,(a).id desc) as rn from page
  )
  select jsonb_build_object('items',coalesce(jsonb_agg(private.announcement_json(a,who,admin_view)
    order by rn) filter(where rn<=20),'[]'),
    'next',case when count(*)>20 then (jsonb_agg(jsonb_build_object('at',(a).updated_at,'id',(a).id)
      order by rn)->19) else null end,
    'canPublishCampus',admin_view and exists(select 1 from private.announcement_campus_publishers where user_id=who))
  into result from numbered;
  return result;
end $$;

create function public.hb_announcement_v1(announcement_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare who uuid:=auth.uid(); a private.announcements; begin
  select n.* into a from private.announcements n where n.id=announcement_id and private.announcement_visible(n,who);
  if not found then return null; end if;
  insert into private.announcement_activity(announcement_id,user_id,read_at)
  values(a.id,who,now()) on conflict on constraint announcement_activity_pkey
  do update set read_at=excluded.read_at where private.announcement_activity.read_at is null;
  return private.announcement_json(a,who,false);
end $$;

create function public.hb_announcement_preferences_v1(enabled boolean default null) returns boolean
language plpgsql security definer set search_path='' as $$
declare who uuid:=auth.uid(); current_value boolean; begin
  if enabled is null then
    select p.announcement_alerts into current_value from private.profiles p where p.id=who and p.deleted_at is null;
  else
    update private.profiles set announcement_alerts=enabled where id=who and deleted_at is null
    returning announcement_alerts into current_value;
  end if;
  perform private.assert(current_value is not null,'Sign in to continue.');
  return current_value;
end $$;

create function public.hb_manage_announcement_v1(announcement_id uuid, action text, expected_revision integer default null,
  title text default null, body text default null, expires_at timestamptz default null,
  scope text default null, hostel_ids text[] default null, confirmation text default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare who uuid:=auth.uid(); a private.announcements; targets text[]; existing_targets text[]; campus_allowed boolean;
begin
  perform private.assert(private.is_admin(who) and exists(select 1 from private.profiles p where p.id=who and p.deleted_at is null),'Admin access required.');
  perform private.assert(announcement_id is not null and action in ('save','publish','unpublish','archive'),'Invalid announcement action.');
  campus_allowed:=exists(select 1 from private.announcement_campus_publishers where user_id=who);
  select n.* into a from private.announcements n where n.id=announcement_id for update;
  if a.id is null then
    perform private.assert(action='save' and expected_revision is null,'Announcement unavailable. Refresh and try again.');
  else
    perform private.assert(expected_revision=a.revision,'This announcement changed. Refresh before saving.');
    perform private.assert(a.state<>'archived','Archived announcements are read-only.');
  end if;

  if action='save' then
    perform private.assert(length(trim(title)) between 2 and 120 and length(trim(body)) between 2 and 4000,'Enter an announcement title and message.');
    perform private.assert(expires_at>statement_timestamp() and expires_at<=statement_timestamp()+interval '30 days','Choose an expiry within the next 30 days.');
    perform private.assert(scope in ('hostels','campus'),'Choose the announcement audience.');
    perform private.assert(scope<>'campus' or campus_allowed,'Campus-wide authorization required.');
    targets:=array(select distinct hid from unnest(coalesce(hostel_ids,'{}')) as chosen(hid) order by hid);
    if scope='hostels' then
      perform private.assert(cardinality(hostel_ids) between 1 and 100 and cardinality(targets)=cardinality(hostel_ids)
        and not exists(select 1 from unnest(targets) as chosen(hid)
          where not private.hostel_is_active(hid)),'Choose one or more distinct active hostels.');
    else
      perform private.assert(cardinality(targets)=0,'Campus-wide drafts do not accept hostel IDs.');
    end if;
    if a.state='published' then
      existing_targets:=array(select t.hostel_id from private.announcement_targets t where t.announcement_id=a.id order by t.hostel_id);
      perform private.assert(a.expires_at>statement_timestamp() and a.scope=scope and (scope='campus' or existing_targets=targets),
        'Unpublish before changing the audience or editing an expired announcement.');
    end if;
    if a.id is null then
      insert into private.announcements(id,creator_id,title,body,scope,expires_at)
      values(announcement_id,who,trim(title),trim(body),scope,expires_at) returning * into a;
    else
      update private.announcements n set title=trim(hb_manage_announcement_v1.title),
        body=trim(hb_manage_announcement_v1.body),scope=hb_manage_announcement_v1.scope,
        expires_at=hb_manage_announcement_v1.expires_at,updated_at=clock_timestamp(),revision=n.revision+1
      where n.id=announcement_id returning n.* into a;
    end if;
    if a.state='draft' then
      delete from private.announcement_targets t where t.announcement_id=a.id;
      insert into private.announcement_targets select a.id,hid from unnest(targets) as chosen(hid);
    end if;
  elsif action='publish' then
    perform private.assert(a.state='draft' and a.expires_at>statement_timestamp(),'Publish an unexpired draft.');
    if a.scope='campus' then
      perform private.assert(campus_allowed and confirmation='PUBLISH CAMPUS-WIDE','Campus-wide publication requires a separate grant and explicit confirmation.');
      delete from private.announcement_targets t where t.announcement_id=a.id;
      insert into private.announcement_targets select a.id,h.id from private.hostels h where h.active;
    end if;
    perform private.assert(exists(select 1 from private.announcement_targets t where t.announcement_id=a.id)
      and not exists(select 1 from private.announcement_targets t where t.announcement_id=a.id and not private.hostel_is_active(t.hostel_id)),
      'The audience must contain active hostels. Edit the draft before publishing.');
    update private.announcements n set state='published',published_at=clock_timestamp(),
      updated_at=clock_timestamp(),revision=n.revision+1 where n.id=a.id returning n.* into a;
  elsif action='unpublish' then
    perform private.assert(a.state='published','Only a published announcement can be unpublished.');
    update private.announcements n set state='draft',updated_at=clock_timestamp(),revision=n.revision+1
    where n.id=a.id returning n.* into a;
  else
    update private.announcements n set state='archived',archived_at=clock_timestamp(),
      updated_at=clock_timestamp(),revision=n.revision+1 where n.id=a.id returning n.* into a;
  end if;

  insert into private.audit_events(actor_id,action,target)
  values(who,'announcement_'||action,announcement_id::text);
  return private.announcement_json(a,who,true);
end $$;

-- Queue transport rows only. The existing worker owns leases, retries and receipts.
create function public.hb_enqueue_announcement_push_v1() returns integer
language plpgsql security definer set search_path='' as $$
declare count_queued integer; begin
  with retired as (
    select q.id from private.push_queue q join private.notifications n on n.id=q.notification_id
    join private.announcements a on a.id=n.announcement_id
    where q.sent_at is null and (q.lease_until is null or q.lease_until<statement_timestamp())
      and (a.state<>'published' or a.expires_at<=statement_timestamp())
    order by q.id limit 500 for update of q skip locked
  )
  delete from private.push_queue q using retired r where q.id=r.id;

  with candidates as (
    select a.id as announcement_id,p.id as user_id
    from private.announcements a join private.announcement_targets t on t.announcement_id=a.id
    join private.hostels h on h.id=t.hostel_id and h.active
    join private.profiles p on p.hostel_id=h.id and p.onboarded and p.deleted_at is null and p.announcement_alerts
    where a.state='published' and a.expires_at>statement_timestamp()
      and exists(select 1 from private.device_tokens d where d.user_id=p.id)
      and not exists(select 1 from private.announcement_activity r
        where r.announcement_id=a.id and r.user_id=p.id and r.queued_at is not null)
    order by a.published_at,a.id,p.id limit 100
  ), marked as (
    insert into private.announcement_activity(announcement_id,user_id,queued_at)
    select c.announcement_id,c.user_id,statement_timestamp() from candidates c
    on conflict(announcement_id,user_id) do update set queued_at=excluded.queued_at
    where private.announcement_activity.queued_at is null returning announcement_id,user_id
  ), transport as (
    insert into private.notifications(user_id,title,body,data,category,announcement_id)
    select m.user_id,'HostelBite announcement','Open HostelBite to read the announcement.',
      jsonb_build_object('announcementId',m.announcement_id),'announcement',m.announcement_id
    from marked m returning id,user_id
  )
  insert into private.push_queue(notification_id,token)
    select n.id,d.token from transport n join private.device_tokens d on d.user_id=n.user_id;
  get diagnostics count_queued=row_count;
  return count_queued;
end $$;

create function private.announcement_push_expiry(aid uuid,who uuid) returns timestamptz
language sql stable set search_path='' as $$
  select a.expires_at from private.announcements a join private.profiles p on p.id=who and p.announcement_alerts
  where a.id=aid and private.announcement_visible(a,who)
$$;

create or replace function public.hb_claim_push(batch_size integer default 50) returns jsonb
language plpgsql security definer set search_path='' as $$
declare lease uuid:=gen_random_uuid(); result jsonb; begin
  with picked as (
    select q.id from private.push_queue q join private.notifications n on n.id=q.notification_id
    join private.device_tokens d on d.token=q.token and d.user_id=n.user_id
    where q.sent_at is null and q.attempts<5 and q.available_at<=now()
      and (q.lease_until is null or q.lease_until<now())
      and (n.announcement_id is null or private.announcement_push_expiry(n.announcement_id,n.user_id) is not null)
    order by q.id limit least(greatest(batch_size,1),100) for update of q skip locked
  ) update private.push_queue q set lease_id=lease,lease_until=now()+interval '3 minutes',attempts=attempts+1
  from picked where q.id=picked.id;
  select coalesce(jsonb_agg(jsonb_build_object('id',q.id,'lease',q.lease_id,'token',q.token,
    'title',n.title,'body',n.body,'data',n.data,'category',n.category,'userId',n.user_id)),'[]') into result
  from private.push_queue q join private.notifications n on n.id=q.notification_id where q.lease_id=lease;
  return result;
end $$;

create function public.hb_announcement_push_preflight_v1(jobs jsonb) returns jsonb
language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_object_agg(q.id,floor(extract(epoch from eligible.expiry))), '{}')
  from jsonb_to_recordset(jobs) args(id bigint,lease uuid)
  join private.push_queue q on q.id=args.id and q.lease_id=args.lease and q.lease_until>statement_timestamp() and q.sent_at is null
  join private.notifications n on n.id=q.notification_id
  join private.device_tokens d on d.token=q.token and d.user_id=n.user_id
  cross join lateral (select private.announcement_push_expiry(n.announcement_id,n.user_id) as expiry) eligible
  where eligible.expiry is not null and jsonb_array_length(jobs)<=100
$$;

-- Hide generic transport rows from both generations of the ordinary inbox.
create function private.without_announcement_transport(result jsonb) returns jsonb
language sql stable set search_path='' as $$
  select case when exists(select 1 from jsonb_array_elements(result->'notifications') as notes(n)
    where coalesce((n->'data') ? 'announcementId',false)) then
    jsonb_set(result,'{notifications}',(select coalesce(jsonb_agg(jsonb_build_object(
      'id',n.id,'title',n.title,'body',n.body,'data',n.data,'read',n.read,'createdAt',private.millis(n.created_at))
      order by n.created_at desc),'[]') from (
        select * from private.notifications where user_id=auth.uid() and announcement_id is null
        order by created_at desc limit 100
      ) n))
    else result end
$$;
alter function public.hb_snapshot() rename to hb_snapshot_before_announcements;
alter function public.hb_snapshot_v2() rename to hb_snapshot_v2_before_announcements;
revoke all on function public.hb_snapshot_before_announcements(),public.hb_snapshot_v2_before_announcements()
  from public,anon,authenticated;
create function public.hb_snapshot() returns jsonb language sql security definer set search_path='' as $$
  select private.without_announcement_transport(public.hb_snapshot_before_announcements())
$$;
create function public.hb_snapshot_v2() returns jsonb language sql security definer set search_path='' as $$
  select private.without_announcement_transport(public.hb_snapshot_v2_before_announcements())
$$;

revoke all on function private.announcement_visible(private.announcements,uuid),
  private.announcement_json(private.announcements,uuid,boolean),private.announcement_push_expiry(uuid,uuid),
  private.without_announcement_transport(jsonb),private.clear_announcement_activity() from public,anon,authenticated;
revoke all on function public.hb_announcements_v1(boolean,timestamptz,uuid),public.hb_announcement_v1(uuid),
  public.hb_announcement_preferences_v1(boolean),public.hb_manage_announcement_v1(uuid,text,integer,text,text,timestamptz,text,text[],text),
  public.hb_snapshot(),public.hb_snapshot_v2(),public.hb_enqueue_announcement_push_v1(),
  public.hb_announcement_push_preflight_v1(jsonb) from public,anon,authenticated;
grant execute on function public.hb_announcements_v1(boolean,timestamptz,uuid),public.hb_announcement_v1(uuid),
  public.hb_announcement_preferences_v1(boolean),public.hb_manage_announcement_v1(uuid,text,integer,text,text,timestamptz,text,text[],text),
  public.hb_snapshot(),public.hb_snapshot_v2() to authenticated;
grant execute on function public.hb_enqueue_announcement_push_v1(),
  public.hb_announcement_push_preflight_v1(jsonb) to service_role;
notify pgrst,'reload schema';
commit;
