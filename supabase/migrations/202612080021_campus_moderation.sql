begin;

alter table private.reports
  add column moderation_priority smallint not null default 2 check (moderation_priority between 1 and 4),
  add column moderation_revision integer not null default 0,
  add column moderation_escalated boolean not null default false check (not moderation_escalated or status='reviewing'),
  add column assigned_user uuid references private.profiles,
  add column assigned_by uuid references private.profiles,
  add column assigned_at timestamptz;

create table private.moderator_hostels (
  user_id uuid not null references private.profiles,
  hostel_id text not null references private.hostels,
  primary key (user_id,hostel_id)
);
create table private.moderation_events (
  id bigint generated always as identity primary key,
  report_id text not null references private.reports,
  actor_id uuid not null references private.profiles,
  kind text not null check (kind in ('assign','decision','note','priority','hide')),
  value text,
  reason text,
  response text,
  request_id uuid,
  request_payload jsonb,
  created_at timestamptz not null default clock_timestamp(),
  unique (actor_id,request_id)
);
alter table private.moderator_hostels enable row level security;
alter table private.moderation_events enable row level security;
revoke all on private.moderator_hostels,private.moderation_events from public,anon,authenticated;
revoke all on sequence private.moderation_events_id_seq from public,anon,authenticated;
alter table private.report_events add column moderation_event_id bigint references private.moderation_events;

create index moderation_reports_recent on private.reports(created_at desc,id desc);
create index moderation_reports_hostel on private.reports(analytics_hostel_id,created_at desc,id desc);
create index moderation_events_page on private.moderation_events(report_id,id desc);
create index legacy_moderation_events_page on private.report_events(report_id,id desc);
create index open_reports_listing_lookup on private.reports(reporter_id,listing_id) where not resolved and listing_id is not null;
create index open_reports_review_lookup on private.reports(reporter_id,review_order_id) where not resolved and review_order_id is not null;

-- Shared by grants, report actions and new/reopened report checks.
create function private.lock_moderation() returns void language sql set search_path='' as $$
  select pg_advisory_xact_lock(721344902)
$$;
create function private.prevent_duplicate_open_report() returns trigger
language plpgsql set search_path='' as $$
begin
  if not new.resolved then
    perform private.lock_moderation();
    perform private.assert(not exists(
      select 1 from private.reports r where r.id<>new.id and not r.resolved
        and r.reporter_id=new.reporter_id
        and (r.listing_id=new.listing_id or r.review_order_id=new.review_order_id)
    ), 'You already have an open report for this item.');
  end if;
  return new;
end $$;
create trigger moderation_report_insert before insert on private.reports
for each row execute function private.prevent_duplicate_open_report();
create trigger moderation_report_reopen before update of resolved on private.reports
for each row when (old.resolved and not new.resolved)
execute function private.prevent_duplicate_open_report();

create function private.moderation_admin(who uuid) returns boolean
language sql stable set search_path='' as $$
  select private.is_admin(who) and exists(
    select 1 from private.profiles p where p.id=who and p.deleted_at is null)
$$;
create function private.moderation_scope(who uuid, hid text) returns boolean
language sql stable set search_path='' as $$
  select exists(select 1 from private.profiles p where p.id=who and p.deleted_at is null)
    and (private.is_admin(who) or exists(
      select 1 from private.moderator_hostels g where g.user_id=who and g.hostel_id=hid
    ))
$$;
create function private.moderation_staff(who uuid) returns boolean
language sql stable set search_path='' as $$
  select exists(select 1 from private.profiles p where p.id=who and p.deleted_at is null)
    and (private.is_admin(who) or exists(select 1 from private.moderator_hostels g where g.user_id=who))
$$;
create function private.moderation_status(r private.reports) returns text
language sql immutable set search_path='' as $$
  select case when r.moderation_escalated then 'escalated'
    when r.status='open' then 'pending' when r.status='dismissed' then 'rejected' else r.status end
$$;
create function private.moderation_row(r private.reports) returns jsonb
language sql stable set search_path='' as $$
  select jsonb_build_object('id',r.id,'hostelId',r.analytics_hostel_id,
    'hostelName',(select h.name from private.hostels h where h.id=r.analytics_hostel_id),
    'target',case when r.review_order_id is null then 'listing' else 'review' end,
    'category',r.category,'status',private.moderation_status(r),'priority',r.moderation_priority,
    'createdAt',r.created_at,'revision',r.moderation_revision,'assignedId',r.assigned_user,
    'assignedBy',(select p.name from private.profiles p where p.id=r.assigned_by),
    'assignedName',(select p.name from private.profiles p where p.id=r.assigned_user),
    'assignedAt',r.assigned_at,'reporterResponse',r.resolution)
$$;

create function public.hb_moderation_access_v1() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare who uuid:=auth.uid(); team boolean:=private.moderation_admin(who);
begin
  if not private.moderation_staff(who) then return jsonb_build_object('allowed',false); end if;
  return jsonb_build_object('allowed',true,'admin',team,'userId',who,'hostels',(
    select coalesce(jsonb_agg(jsonb_build_object('id',h.id,'name',h.name) order by h.name,h.id),'[]')
    from private.hostels h where team or private.moderation_scope(who,h.id)
  ));
end $$;

create function public.hb_moderation_queue_v1(filters jsonb default '{}', sort_by text default 'newest',
  after_cursor jsonb default null, page_size integer default 20) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare who uuid:=auth.uid(); team boolean:=private.moderation_admin(who);
  hid text:=filters->>'hostelId'; wanted text:=filters->>'status'; category_name text:=filters->>'category';
  target_type text:=filters->>'target'; urgency smallint;
  assignment text:=filters->>'assignment'; start_day date; end_day date;
  from_time timestamptz; to_time timestamptz; cursor_time timestamptz; cursor_id text; cursor_rank smallint;
begin
  perform private.assert(private.moderation_staff(who),'Moderation access required.');
  perform private.assert(jsonb_typeof(filters)='object' and page_size between 1 and 40
    and sort_by in ('newest','priority'),'Invalid queue options.');
  perform private.assert(filters->>'priority' is null or filters->>'priority' ~ '^[1-4]$','Invalid priority.');
  urgency:=(filters->>'priority')::smallint;
  perform private.assert(not exists(select 1 from jsonb_object_keys(filters) k
    where k not in ('hostelId','status','category','target','priority','assignment','startDay','endDay')),
    'Unknown moderation filter.');
  perform private.assert((wanted is null or wanted in ('pending','reviewing','escalated','resolved','rejected'))
    and (target_type is null or target_type in ('listing','review'))
    and (urgency is null or urgency between 1 and 4)
    and (assignment is null or assignment in ('mine','unassigned'))
    and (category_name is null or category_name in ('Food or packaging','Misleading listing','Abusive content','Other')),
    'Invalid queue filter.');
  perform private.assert(hid is null or (hid='' and team) or (private.moderation_scope(who,hid)
    and exists(select 1 from private.hostels h where h.id=hid)), 'Hostel scope unavailable.');
  perform private.assert((filters->>'startDay' is null or filters->>'startDay' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')
    and (filters->>'endDay' is null or filters->>'endDay' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),'Use YYYY-MM-DD dates.');
  start_day:=(filters->>'startDay')::date; end_day:=(filters->>'endDay')::date;
  perform private.assert(start_day is null or end_day is null or start_day<=end_day,'Invalid date range.');
  from_time:=start_day::timestamp at time zone 'Asia/Kolkata';
  to_time:=(end_day+1)::timestamp at time zone 'Asia/Kolkata';
  if after_cursor is not null then
    perform private.assert(after_cursor->>'sort'=sort_by and after_cursor->'filters'=filters,'Invalid queue cursor.');
    cursor_time:=(after_cursor->>'time')::timestamptz;
    cursor_id:=after_cursor->>'id';
    cursor_rank:=(after_cursor->>'rank')::smallint;
    perform private.assert(cursor_time is not null and isfinite(cursor_time) and length(cursor_id)>0
      and cursor_rank between 0 and 4,'Invalid queue cursor.');
  end if;
  return (
    with candidates as (
      select r as report, r.id, r.created_at, case when sort_by='priority' then r.moderation_priority else 0 end as rank
      from private.reports r
      where (team or exists(select 1 from private.moderator_hostels g where g.user_id=who and g.hostel_id=r.analytics_hostel_id))
        and (hid is null or (hid='' and r.analytics_hostel_id is null) or r.analytics_hostel_id=hid)
        and (wanted is null or private.moderation_status(r)=wanted)
        and (category_name is null or r.category=category_name)
        and (target_type is null or (r.review_order_id is null)=(target_type='listing'))
        and (urgency is null or r.moderation_priority=urgency)
        and (assignment is null or (assignment='mine' and r.assigned_user=who)
          or (assignment='unassigned' and (r.assigned_user is null or not private.moderation_scope(r.assigned_user,r.analytics_hostel_id))))
        and (from_time is null or r.created_at>=from_time) and (to_time is null or r.created_at<to_time)
        and (cursor_id is null or ((case when sort_by='priority' then r.moderation_priority else 0 end),r.created_at,r.id)
           < (cursor_rank,cursor_time,cursor_id))
      order by rank desc,r.created_at desc,r.id desc limit page_size+1
    ), page as (select * from candidates order by rank desc,created_at desc,id desc limit page_size)
    select jsonb_build_object('rows',coalesce((select jsonb_agg(private.moderation_row(p.report)
      order by p.rank desc,p.created_at desc,p.id desc) from page p),'[]'),
      'nextCursor',case when (select count(*) from candidates)>page_size then (
        select jsonb_build_object('filters',filters,'sort',sort_by,'time',p.created_at,'id',p.id,'rank',p.rank)
        from page p order by p.rank,p.created_at,p.id limit 1) end)
  );
end $$;

create function public.hb_moderation_detail_v1(report_id text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare who uuid:=auth.uid(); team boolean:=private.moderation_admin(who); r private.reports; content jsonb;
begin
  select * into r from private.reports q where q.id=report_id;
  perform private.assert(r.id is not null and private.moderation_scope(who,r.analytics_hostel_id),
    'Report unavailable.');
  if r.review_order_id is not null then
    select jsonb_build_object('title','Buyer review','text',v.body,'reply',v.reply,'stars',v.stars,'hidden',v.hidden)
      into content from private.reviews v where v.order_id=r.review_order_id;
  else
    select jsonb_build_object('title',l.name,'text',l.description,'hidden',l.moderated,'published',l.published)
      into content from private.listings l where l.id=r.listing_id and (team or l.hostel_id=r.analytics_hostel_id);
  end if;
  return private.moderation_row(r)||jsonb_build_object('reason',r.reason,'content',content,
    'assigneeEligible',r.assigned_user is not null and private.moderation_scope(r.assigned_user,r.analytics_hostel_id),
    'actions',jsonb_build_object('admin',team,'editDecision',team or (
      r.assigned_user=who and not r.moderation_escalated and not r.resolved),
      'addNote',team or not r.moderation_escalated));
end $$;

create function public.hb_moderation_history_v1(report_id text, section text,
  after_cursor jsonb default null, page_size integer default 20) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare r private.reports; cursor_source integer; cursor_id bigint;
begin
  select * into r from private.reports q where q.id=report_id;
  perform private.assert(r.id is not null and private.moderation_scope(auth.uid(),r.analytics_hostel_id),'Report unavailable.');
  perform private.assert(section in ('activity','notes') and page_size between 1 and 40,'Invalid history options.');
  if after_cursor is not null then
    perform private.assert(after_cursor->>'reportId'=r.id and after_cursor->>'section'=section,'Invalid history cursor.');
    cursor_source:=(after_cursor->>'source')::integer; cursor_id:=(after_cursor->>'id')::bigint;
    perform private.assert(cursor_source in (0,1) and cursor_id>0,'Invalid history cursor.');
  end if;
  return (
    with events as (
      select 1 as source,e.id,e.actor_id,e.kind,e.value,e.reason,e.response,e.created_at
      from private.moderation_events e where e.report_id=r.id and (e.kind='note')=(section='notes')
      union all
      select 0,e.id,e.actor_id,case when section='notes' then 'note' else 'decision' end,
        case when section='notes' then e.note when e.status='dismissed' then 'rejected'
          when e.status='open' then 'pending' else e.status end,null,null,e.created_at
      from private.report_events e where e.report_id=r.id and e.moderation_event_id is null
        and (section='activity' or length(e.note)>0)
    ), candidates as (
      select * from events e where cursor_id is null or (e.source,e.id)<(cursor_source,cursor_id)
      order by e.source desc,e.id desc limit page_size+1
    ), page as (select * from candidates order by source desc,id desc limit page_size)
    select jsonb_build_object('rows',coalesce((select jsonb_agg(jsonb_build_object(
      'id',p.source::text||'-'||p.id,'kind',p.kind,'actor',coalesce(a.name,'Former staff'),
      'value',case when p.kind='assign' and p.value is not null then coalesce(assignee.name,'Former staff') else p.value end,
      'text',case when p.kind='note' then p.value end,'reason',p.reason,'response',p.response,'createdAt',p.created_at
    ) order by p.source desc,p.id desc)
      from page p left join private.profiles a on a.id=p.actor_id
      left join private.profiles assignee on assignee.id=case when p.kind='assign' then p.value::uuid end),'[]'),
    'nextCursor',case when (select count(*) from candidates)>page_size then (
      select jsonb_build_object('section',section,'reportId',r.id,'source',p.source,'id',p.id::text)
      from page p order by p.source,p.id limit 1) end)
  );
end $$;

create function public.hb_moderation_staff_v1(report_id text default null, search_name text default '',
  after_id uuid default null, page_size integer default 15) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare r private.reports;
begin
  perform private.assert(private.moderation_admin(auth.uid()),'Team admin access required.');
  perform private.assert(page_size between 1 and 30 and length(search_name)<=60,'Invalid staff search.');
  if report_id is not null then
    select * into r from private.reports q where q.id=report_id;
    perform private.assert(r.id is not null,'Report unavailable.');
  end if;
  return (
    with candidates as (
      select p.id,p.name from private.profiles p where p.deleted_at is null
        and (after_id is null or p.id>after_id)
        and strpos(lower(p.name),lower(trim(search_name)))>0
        and (report_id is null or private.moderation_scope(p.id,r.analytics_hostel_id))
      order by p.id limit page_size+1
    ), page as (select * from candidates order by id limit page_size)
    select jsonb_build_object('rows',coalesce((select jsonb_agg(jsonb_build_object(
      'id',p.id,'name',p.name,'admin',private.moderation_admin(p.id),
      'hostels',case when report_id is null then (select coalesce(jsonb_agg(g.hostel_id order by g.hostel_id),'[]')
        from private.moderator_hostels g where g.user_id=p.id) end
    ) order by p.id) from page p),'[]'),
      'nextCursor',case when (select count(*) from candidates)>page_size then
        (select p.id from page p order by p.id desc limit 1) end)
  );
end $$;

create function public.hb_moderation_grant_v1(user_id uuid, hostel_id text, enabled boolean) returns void
language plpgsql security definer set search_path='' as $$
declare who uuid:=auth.uid(); target_user uuid:=$1; target_hostel text:=$2;
begin
  perform private.lock_moderation();
  perform private.assert(private.moderation_admin(who),'Team admin access required.');
  perform private.assert(enabled is not null and exists(select 1 from private.hostels h where h.id=target_hostel)
    and exists(select 1 from private.profiles p where p.id=target_user and (not enabled or p.deleted_at is null)),
    'Choose an available account and hostel.');
  if enabled then
    insert into private.moderator_hostels values(target_user,target_hostel) on conflict do nothing;
  else
    delete from private.moderator_hostels g where g.user_id=target_user and g.hostel_id=target_hostel;
  end if;
  if found then
    insert into private.audit_events(actor_id,action,target) values(who,
      case when enabled then 'moderator_grant' else 'moderator_revoke' end, target_user::text||':'||target_hostel);
  end if;
end $$;

create function private.apply_moderation(who uuid, rid text, action text, request_key uuid,
  expected_revision integer, input_value text, input_reason text, public_response text, legacy_note text default null)
returns jsonb language plpgsql set search_path='' as $$
declare r private.reports; team boolean; saved jsonb; payload jsonb; event_id bigint;
  val text:=nullif(trim(input_value),''); why text:=nullif(trim(input_reason),'');
  response text:=nullif(trim(public_response),''); next_status text; current_status text; staff_id uuid;
begin
  -- Content hiding follows the same lock order as existing marketplace commands.
  if action='hide' then perform private.lock_market(); end if;
  perform private.lock_moderation();
  team:=private.moderation_admin(who);
  select * into r from private.reports q where q.id=rid for update;
  perform private.assert(r.id is not null and private.moderation_scope(who,r.analytics_hostel_id),'Report unavailable.');
  perform private.assert(action in ('assign','decision','note','priority','hide'),'Invalid moderation action.');
  perform private.assert(coalesce(length(val),0)<=1000 and coalesce(length(why),0)<=1000
    and coalesce(length(response),0)<=500 and coalesce(length(legacy_note),0)<=1000,'Moderation text is too long.');
  if request_key is not null then
    payload:=jsonb_build_array(rid,action,expected_revision,val,why,response);
    select e.request_payload into saved from private.moderation_events e where e.actor_id=who and e.request_id=request_key;
    if found then
      perform private.assert(saved=payload,'This retry belongs to a different action.');
      return jsonb_build_object('revision',r.moderation_revision);
    end if;
    perform private.assert(expected_revision=r.moderation_revision,'This report changed. Reload it before trying again.');
  end if;
  perform private.assert(team or (not r.moderation_escalated and (
    action='note' or (action='decision' and r.assigned_user=who and not r.resolved)
  )), 'This action requires team admin or the assigned moderator.');
  current_status:=private.moderation_status(r);
  case action
  when 'assign' then
    perform private.assert(not r.resolved,'Reopen this report before assigning it.');
    staff_id:=val::uuid;
    perform private.assert(staff_id is null or private.moderation_scope(staff_id,r.analytics_hostel_id),'Choose eligible staff for this hostel.');
    perform private.assert(r.assigned_user is distinct from staff_id,'This assignment already matches.');
    update private.reports set assigned_user=staff_id,assigned_by=who,assigned_at=clock_timestamp() where id=r.id;
  when 'priority' then
    perform private.assert(val in ('1','2','3','4') and val::smallint<>r.moderation_priority,'Choose a different priority.');
    update private.reports set moderation_priority=val::smallint where id=r.id;
  when 'note' then
    perform private.assert(length(val) between 1 and 1000,'Write an internal note.');
  when 'hide' then
    perform private.assert(length(why) between 3 and 1000,'Explain the content action.');
    if r.review_order_id is not null then
      update private.reviews set hidden=true where order_id=r.review_order_id and not hidden;
      val:='review:'||r.review_order_id;
    else
      update private.listings set moderated=true where id=r.listing_id and not moderated;
      val:='listing:'||r.listing_id;
    end if;
    perform private.assert(found,'The reported content is already hidden or unavailable.');
  when 'decision' then
    perform private.assert(length(why) between 3 and 1000,'Explain the moderation decision.');
    perform private.assert(val in ('pending','reviewing','escalated','resolved','rejected') and val<>current_status,
      'Choose a different valid status.');
    perform private.assert((not r.resolved and val<>'pending')
      or (team and r.resolved and val='pending'),'Choose a valid workflow transition.');
    perform private.assert(val not in ('resolved','rejected') or length(response) between 3 and 500,
      'Explain the outcome to the reporter.');
    next_status:=case val when 'pending' then 'open' when 'escalated' then 'reviewing' when 'rejected' then 'dismissed' else val end;
    update private.reports set status=next_status,resolved=val in ('resolved','rejected'),
      resolution=case when val='pending' then '' when val='escalated' then r.resolution else coalesce(response,'') end,
      moderation_escalated=val='escalated' where id=r.id;
  end case;
  insert into private.moderation_events(report_id,actor_id,kind,value,reason,response,request_id,request_payload)
    values(r.id,who,action,val,why,response,request_key,payload) returning id into event_id;
  if action='decision' then
    insert into private.report_events(report_id,actor_id,status,note,moderation_event_id)
      values(r.id,who,next_status,coalesce(legacy_note,''),event_id);
    if length(trim(legacy_note))>0 then
      insert into private.moderation_events(report_id,actor_id,kind,value) values(r.id,who,'note',trim(legacy_note));
    end if;
    perform private.notify(r.reporter_id,'Report updated','Open My reports for the latest status.','operations','{}');
  end if;
  if action<>'note' then
    insert into private.audit_events(actor_id,action,target)
      values(who,'moderation_'||action,r.id);
  end if;
  update private.reports set moderation_revision=moderation_revision+1 where id=r.id returning * into r;
  return jsonb_build_object('revision',r.moderation_revision);
end $$;

create function public.hb_moderation_action_v1(report_id text, action text, request_id uuid,
  expected_revision integer, value text default null, reason text default null, response text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
  perform private.assert(request_id is not null and expected_revision>=0,'Send a request ID and report revision.');
  return private.apply_moderation(auth.uid(),report_id,action,request_id,expected_revision,value,reason,response);
end $$;

alter function private.apply_command(uuid,jsonb) rename to apply_command_before_moderation;
create function private.apply_command(who uuid,c jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare status_value text; response text:=nullif(trim(c->>'resolution'),'');
begin
  if c->>'type' in ('triageReport','resolve') then
    perform private.assert(private.moderation_admin(who),'Administrator access is required.');
    status_value:=case when c->>'type'='resolve' then 'resolved'
      when c->>'status'='dismissed' then 'rejected' else c->>'status' end;
    perform private.assert(status_value in ('reviewing','resolved','rejected'),'Choose a moderation status.');
    perform private.apply_moderation(who,c->>'reportId','decision',null,null,status_value,
      coalesce(response,c->>'note'),response,c->>'note');
  else
    perform private.apply_command_before_moderation(who,c);
  end if;
end $$;

revoke all on function private.lock_moderation(),private.prevent_duplicate_open_report(),
  private.moderation_admin(uuid),private.moderation_scope(uuid,text),private.moderation_staff(uuid),
  private.moderation_status(private.reports),private.moderation_row(private.reports),
  private.apply_moderation(uuid,text,text,uuid,integer,text,text,text,text),
  private.apply_command_before_moderation(uuid,jsonb),private.apply_command(uuid,jsonb)
from public,anon,authenticated;
revoke all on function public.hb_moderation_access_v1(),public.hb_moderation_queue_v1(jsonb,text,jsonb,integer),
  public.hb_moderation_detail_v1(text),public.hb_moderation_history_v1(text,text,jsonb,integer),
  public.hb_moderation_staff_v1(text,text,uuid,integer),public.hb_moderation_grant_v1(uuid,text,boolean),
  public.hb_moderation_action_v1(text,text,uuid,integer,text,text,text) from public,anon,authenticated;
grant execute on function public.hb_moderation_access_v1(),public.hb_moderation_queue_v1(jsonb,text,jsonb,integer),
  public.hb_moderation_detail_v1(text),public.hb_moderation_history_v1(text,text,jsonb,integer),
  public.hb_moderation_staff_v1(text,text,uuid,integer),public.hb_moderation_grant_v1(uuid,text,boolean),
  public.hb_moderation_action_v1(text,text,uuid,integer,text,text,text) to authenticated;
notify pgrst,'reload schema';
commit;
