begin;
create table private.support_tickets (
  id uuid primary key,
  order_id text not null references private.orders,
  reporter_id uuid not null references private.profiles,
  hostel_id text not null references private.hostels,
  subject text not null check(length(subject) between 3 and 1000),
  status text not null default 'open' check(status in ('open','waiting','resolved','escalated')),
  assigned_id uuid references private.profiles,
  revision integer not null default 0,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  resolved_at timestamptz
);
create unique index support_one_open_order on private.support_tickets(reporter_id,order_id) where status<>'resolved';
create index support_reporter_page on private.support_tickets(reporter_id,created_at desc,id desc);
create index support_hostel_page on private.support_tickets(hostel_id,created_at desc,id desc);
create table private.support_events (
  id bigint generated always as identity primary key,
  ticket_id uuid not null references private.support_tickets,
  actor_id uuid not null references private.profiles,
  kind text not null,
  body text not null default '' check(length(body)<=1000),
  request_id uuid,
  request_payload jsonb,
  result jsonb,
  created_at timestamptz not null default clock_timestamp(),
  unique(actor_id,request_id)
);
create index support_events_page on private.support_events(ticket_id,id);
create index support_events_actor on private.support_events(actor_id,created_at);
alter table private.support_tickets enable row level security;
alter table private.support_events enable row level security;
revoke all on private.support_tickets,private.support_events from public,anon,authenticated;
revoke all on sequence private.support_events_id_seq from public,anon,authenticated;

create function public.hb_support_v1(action text, payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare who uuid:=auth.uid(); t private.support_tickets; o private.orders;
  eid uuid; assigned uuid; old_event private.support_events; result jsonb; rows jsonb;
  staff boolean; team boolean; body text:=trim(coalesce(payload->>'text',''));
begin
  perform private.assert(exists(select 1 from private.profiles where id=who and deleted_at is null),'Sign in to continue.');
  team:=private.moderation_admin(who);
  if action='metrics' then
    perform private.assert(team,'Administrator access is required.');
    return (select jsonb_build_object('open',count(*) filter(where status='open'),
      'waiting',count(*) filter(where status='waiting'),'escalated',count(*) filter(where status='escalated'),
      'resolved',count(*) filter(where status='resolved'),
      'meanResolutionMinutes',round(avg(extract(epoch from (resolved_at-created_at))/60) filter(where status='resolved'),1),
      'oldestOpenAt',min(created_at) filter(where status<>'resolved')) from private.support_tickets);
  elsif action='list' then
    select coalesce(jsonb_agg(to_jsonb(q) order by q.created_at desc,q.id desc),'[]') into rows from (
      select id,order_id,status,assigned_id,revision,created_at,updated_at from private.support_tickets s
      where (s.reporter_id=who or (coalesce((payload->>'staff')::boolean,false) and private.moderation_scope(who,s.hostel_id)))
        and (payload->>'beforeAt' is null or (s.created_at,s.id)<((payload->>'beforeAt')::timestamptz,(payload->>'beforeId')::uuid))
      order by created_at desc,id desc limit 30
    ) q;
    return jsonb_build_object('rows',rows);
  end if;
  -- Share grant serialization with moderation so queued writes recheck revocation.
  perform private.lock_moderation();
  eid:=(payload->>'id')::uuid;
  perform private.assert(eid is not null,'A ticket identifier is required.');
  select * into t from private.support_tickets where id=eid for update;
  if action='create' then
    select * into o from private.orders where id=payload->>'orderId';
    perform private.assert(who in (o.buyer_id,o.seller_id),'Choose one of your orders.');
    perform private.assert(length(body) between 3 and 1000,'Describe the issue in 3 to 1,000 characters.');
    if t.id is not null then
      perform private.assert(t.reporter_id=who and t.order_id=o.id and t.subject=body,'This ticket identifier is already in use.');
      return jsonb_build_object('id',t.id,'revision',t.revision);
    end if;
    perform private.assert((select count(*) from private.support_tickets where reporter_id=who and status<>'resolved')<10,'You can have up to 10 open support tickets.');
    insert into private.support_tickets(id,order_id,reporter_id,hostel_id,subject) values(eid,o.id,who,o.hostel_id,body);
    insert into private.support_events(ticket_id,actor_id,kind,body) values(eid,who,'create',body);
    return jsonb_build_object('id',eid,'revision',0);
  end if;
  staff:=private.moderation_scope(who,t.hostel_id);
  perform private.assert(t.id is not null and (t.reporter_id=who or staff),'Support ticket not found.');
  if action='detail' then
    select coalesce(jsonb_agg(to_jsonb(q) order by q.id),'[]') into rows from (
      select e.id,e.kind,e.body,e.created_at,e.actor_id=who as mine from private.support_events e
      where e.ticket_id=eid and e.id>coalesce((payload->>'after')::bigint,0) order by e.id limit 50
    ) q;
    return jsonb_build_object('ticket',to_jsonb(t),'messages',rows,'staff',staff,'admin',team);
  end if;
  perform private.assert(action in ('reply','assign','status'),'Unknown support action.');
  perform private.assert(payload->>'key' is not null,'A retry identifier is required.');
  select * into old_event from private.support_events where actor_id=who and request_id=(payload->>'key')::uuid;
  if found then
    perform private.assert(old_event.ticket_id=eid and old_event.kind=action and old_event.request_payload=payload,'Retry payload changed.');
    return old_event.result;
  end if;
  perform private.assert(t.revision=(payload->>'revision')::integer,'This ticket changed. Refresh before trying again.');
  perform private.assert((select count(*) from private.support_events where actor_id=who and created_at>clock_timestamp()-interval '1 minute')<20,'Please wait a minute before adding more support updates.');
  if action='assign' then
    perform private.assert(team,'Only an administrator can assign support.');
    assigned:=(payload->>'assignee')::uuid;
    perform private.assert(assigned is null or private.moderation_scope(assigned,t.hostel_id),'Choose staff with access to this hostel.');
    update private.support_tickets set assigned_id=assigned where id=eid;
  else
    perform private.assert(length(body) between 3 and 1000,'Write 3 to 1,000 characters.');
    if action='status' then
      perform private.assert(staff and (team or (t.assigned_id=who and t.status<>'escalated')),'Only the assigned staff member or an administrator can change status.');
      perform private.assert(payload->>'status' in ('open','waiting','resolved','escalated'),'Choose a support status.');
      update private.support_tickets set status=payload->>'status',
        resolved_at=case when payload->>'status'='resolved' then clock_timestamp() else null end where id=eid;
    else
      perform private.assert(t.status<>'resolved','This ticket is resolved. Open a new ticket if you still need help.');
      perform private.assert(t.reporter_id=who or team or (staff and t.assigned_id=who and t.status<>'escalated'),'Only assigned staff may respond.');
      if t.reporter_id=who and t.status='waiting' then update private.support_tickets set status='open' where id=eid; end if;
    end if;
  end if;
  update private.support_tickets set revision=revision+1,updated_at=clock_timestamp() where id=eid returning * into t;
  result:=jsonb_build_object('id',eid,'revision',t.revision);
  insert into private.support_events(ticket_id,actor_id,kind,body,request_id,request_payload,result)
    values(eid,who,action,body,(payload->>'key')::uuid,payload,result);
  return result;
end $$;
revoke all on function public.hb_support_v1(text,jsonb) from public,anon;
grant execute on function public.hb_support_v1(text,jsonb) to authenticated;
create function private.scrub_deleted_support() returns trigger language plpgsql set search_path='' as $$
begin
  if old.deleted_at is null and new.deleted_at is not null then
    update private.support_tickets set subject='Removed with account' where reporter_id=new.id;
    update private.support_events set body='Removed with account',request_payload=null where actor_id=new.id;
  end if;
  return new;
end $$;
create trigger support_deleted_account after update on private.profiles for each row execute function private.scrub_deleted_support();
revoke all on function private.scrub_deleted_support() from public,anon,authenticated;
notify pgrst,'reload schema';
commit;

