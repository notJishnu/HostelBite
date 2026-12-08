begin;

alter table private.orders add column completed_at timestamptz;
alter table private.reports add column analytics_hostel_id text references private.hostels,
  add column analytics_validation_only boolean not null default false;

create index analytics_order_requests on private.orders(created_at,hostel_id)
  where not validation_only;
create index analytics_order_acceptances on private.orders(accepted_at,hostel_id)
  where not validation_only and accepted_at is not null;
create index analytics_order_expiries on private.orders(deadline,hostel_id)
  where not validation_only and status='expired';
create index analytics_order_pickups on private.orders(completed_at,hostel_id)
  where not validation_only and status='completed' and completed_at is not null;

create table private.analytics_coverage (
  singleton boolean primary key default true check (singleton),
  pickup_since timestamptz not null
);
alter table private.analytics_coverage enable row level security;
revoke all on private.analytics_coverage from public, anon, authenticated;
insert into private.analytics_coverage(pickup_since) values (clock_timestamp());

create function private.record_pickup_time() returns trigger
language plpgsql set search_path='' as $$
begin
  new.completed_at := clock_timestamp();
  return new;
end $$;
create trigger analytics_record_pickup before update of status on private.orders
for each row when (old.status is distinct from new.status and new.status='completed')
execute function private.record_pickup_time();

-- Legacy review reports have a stable original hostel. Legacy listing reports do not.
update private.reports r set analytics_hostel_id=o.hostel_id
from private.orders o where o.id=r.review_order_id;

create function private.record_report_hostel() returns trigger
language plpgsql set search_path='' as $$
begin
  if new.review_order_id is not null then
    select o.hostel_id into new.analytics_hostel_id from private.orders o where o.id=new.review_order_id;
  else
    select l.hostel_id into new.analytics_hostel_id from private.listings l where l.id=new.listing_id;
  end if;
  return new;
end $$;
create trigger analytics_record_report_hostel before insert on private.reports
for each row execute function private.record_report_hostel();

create function private.analytics_period(preset text, start_day date, end_day date)
returns table(first_day date, last_day date, first_at timestamptz, last_at timestamptz, as_of timestamptz, pickup_since timestamptz)
language plpgsql stable set search_path='' as $$
declare today date;
begin
  perform private.assert(private.is_admin(auth.uid()) and exists(
    select 1 from private.profiles p where p.id=auth.uid() and p.deleted_at is null
  ), 'Admin access required.');
  as_of := statement_timestamp();
  today := (as_of at time zone 'Asia/Kolkata')::date;
  perform private.assert(preset in ('today','7d','30d','90d','custom'), 'Invalid date preset.');
  if preset='custom' then
    perform private.assert(start_day is not null and end_day is not null
      and isfinite(start_day) and isfinite(end_day)
      and start_day >= date '0001-01-01' and end_day <= today and start_day <= end_day,
      'Choose valid start and end dates, ending no later than today.');
    perform private.assert(end_day-start_day < 366, 'Choose a range of at most 366 days.');
    first_day := start_day;
    last_day := end_day;
  else
    perform private.assert(start_day is null and end_day is null, 'Custom dates require the Custom preset.');
    first_day := today - case preset when '7d' then 6 when '30d' then 29 when '90d' then 89 else 0 end;
    last_day := today;
  end if;
  first_at := first_day::timestamp at time zone 'Asia/Kolkata';
  last_at := least((last_day+1)::timestamp at time zone 'Asia/Kolkata', as_of);
  select c.pickup_since into pickup_since from private.analytics_coverage c;
  return next;
end $$;

create function private.analytics_count(value bigint, scoped boolean) returns bigint
language sql immutable set search_path='' as $$
  select case when scoped and value between 1 and 4 then null else value end
$$;

-- Separate range scans let each event use its own timestamp and original hostel.
create function private.analytics_order_events(first_at timestamptz, last_at timestamptz, scope_id text)
returns table(event_at timestamptz, kind text, repeated boolean)
language sql stable set search_path='' as $$
  select o.created_at, 'requests', false from private.orders o
  where not o.validation_only and o.created_at>=first_at and o.created_at<last_at
    and (scope_id is null or o.hostel_id=scope_id)
  union all
  select o.accepted_at, 'accepted', false from private.orders o
  where not o.validation_only and o.accepted_at>=first_at and o.accepted_at<last_at
    and (scope_id is null or o.hostel_id=scope_id)
  union all
  select o.deadline, 'expired', false from private.orders o
  where not o.validation_only and o.status='expired' and o.deadline>=first_at and o.deadline<last_at
    and (scope_id is null or o.hostel_id=scope_id)
  union all
  select o.completed_at, 'completed', exists(
    select 1 from private.orders earlier
    where earlier.buyer_id=o.buyer_id and earlier.id<>o.id and not earlier.validation_only
      and earlier.status='completed'
      and (earlier.completed_at<o.completed_at or (earlier.completed_at is null and earlier.deadline<=o.completed_at))
  )
  from private.orders o
  where not o.validation_only and o.status='completed' and o.completed_at>=first_at and o.completed_at<last_at
    and (scope_id is null or o.hostel_id=scope_id)
$$;

create function private.analytics_active_sellers(scope_id text) returns bigint
language sql stable set search_path='' as $$
  select count(*) from private.profiles p join private.hostels h on h.id=p.hostel_id
  where h.active and not h.staged and p.deleted_at is null and p.onboarded
    and p.open and not p.suspended and (scope_id is null or h.id=scope_id)
    and exists(select 1 from private.listings l where l.seller_id=p.id and l.hostel_id=h.id
      and l.published and not l.moderated and l.stock>0)
$$;

create function public.hb_admin_analytics_v1(preset text, start_day date default null,
  end_day date default null, hostel_id text default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare p record; scope_id text := $4; scoped boolean := scope_id is not null; scope_name text;
begin
  select * into p from private.analytics_period(preset,start_day,end_day);
  if scoped then
    select h.name into scope_name from private.hostels h where h.id=scope_id;
    perform private.assert(found, 'Unknown hostel.');
  end if;
  return (
    with daily as (
      select (e.event_at at time zone 'Asia/Kolkata')::date as day,
        count(*) filter (where e.kind='requests') as requests,
        count(*) filter (where e.kind='accepted') as accepted,
        count(*) filter (where e.kind='expired') as expired,
        count(*) filter (where e.kind='completed') as completed,
        count(*) filter (where e.repeated) as repeated
      from private.analytics_order_events(p.first_at,p.last_at,scope_id) e
      group by 1
    ), reports as (
      select count(*) as total, count(*) filter (where r.analytics_hostel_id is null) as unassigned
      from private.reports r left join private.orders o on o.id=r.review_order_id
      where r.created_at>=p.first_at and r.created_at<p.last_at and not r.analytics_validation_only
        and not coalesce(o.validation_only,false) and (not scoped or r.analytics_hostel_id=scope_id)
    )
    select jsonb_build_object(
      'zone','Asia/Kolkata','startDay',p.first_day,'endDay',p.last_day,'asOf',p.as_of,
      'pickupSince',p.pickup_since,'hostelName',scope_name,'minimumHostelCount',5,
      'totals',(select jsonb_build_object(
        'requests',private.analytics_count(coalesce(sum(d.requests),0)::bigint,scoped),
        'accepted',private.analytics_count(coalesce(sum(d.accepted),0)::bigint,scoped),
        'expired',private.analytics_count(coalesce(sum(d.expired),0)::bigint,scoped),
        'completed',case when p.last_at>p.pickup_since then private.analytics_count(coalesce(sum(d.completed),0)::bigint,scoped) end,
        'repeated',case when p.last_at>p.pickup_since then private.analytics_count(coalesce(sum(d.repeated),0)::bigint,scoped) end,
        'reports',private.analytics_count(r.total,scoped),
        'unassignedReports',case when not scoped then r.unassigned end,
        'support',null,
        'activeHostels',(select count(*) from private.hostels h where h.active and not h.staged and (not scoped or h.id=scope_id)),
        'registered',private.analytics_count((select count(*) from private.profiles pr
          where pr.deleted_at is null and (not scoped or pr.hostel_id=scope_id)),scoped),
        'activeSellers',private.analytics_count(private.analytics_active_sellers(scope_id),scoped)
      ) from daily d),
      'trends',(select jsonb_agg(jsonb_build_object('day',p.first_day+i,
        'requests',private.analytics_count(coalesce(d.requests,0),scoped),
        'accepted',private.analytics_count(coalesce(d.accepted,0),scoped),
        'expired',private.analytics_count(coalesce(d.expired,0),scoped),
        'completed',case when least((p.first_day+i+1)::timestamp at time zone 'Asia/Kolkata',p.last_at)>p.pickup_since
          then private.analytics_count(coalesce(d.completed,0),scoped) end,
        'repeated',case when least((p.first_day+i+1)::timestamp at time zone 'Asia/Kolkata',p.last_at)>p.pickup_since
          then private.analytics_count(coalesce(d.repeated,0),scoped) end
      ) order by i) from generate_series(0,p.last_day-p.first_day) as days(i)
      left join daily d on d.day=p.first_day+i)
    ) from reports r
  );
end $$;

create function public.hb_admin_analytics_hostels_v1(preset text, start_day date default null,
  end_day date default null, after_id text default null, page_size integer default 10) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare p record;
begin
  select * into p from private.analytics_period(preset,start_day,end_day);
  perform private.assert(page_size between 1 and 20, 'Invalid page size.');
  perform private.assert(after_id is null or exists(select 1 from private.hostels h where h.id=after_id), 'Invalid hostel cursor.');
  return (
    with candidates as (
      select h.id,h.name,h.active,h.staged from private.hostels h
      where after_id is null or h.id>after_id order by h.id limit page_size+1
    ), page as (
      select * from candidates order by id limit page_size
    ), events as (
      select o.hostel_id, 'requests' as kind from private.orders o
      where not o.validation_only and o.created_at>=p.first_at and o.created_at<p.last_at
        and o.hostel_id in (select h.id from page h)
      union all
      select o.hostel_id, 'completed' from private.orders o
      where not o.validation_only and o.status='completed' and o.completed_at>=p.first_at and o.completed_at<p.last_at
        and o.hostel_id in (select h.id from page h)
      union all
      select o.hostel_id, 'expired' from private.orders o
      where not o.validation_only and o.status='expired' and o.deadline>=p.first_at and o.deadline<p.last_at
        and o.hostel_id in (select h.id from page h)
    ), counts as (
      select e.hostel_id, count(*) filter (where e.kind='requests') as requests,
        count(*) filter (where e.kind='completed') as completed,
        count(*) filter (where e.kind='expired') as expired
      from events e group by e.hostel_id
    )
    select jsonb_build_object('rows',coalesce(jsonb_agg(jsonb_build_object(
      'id',h.id,'name',h.name,'active',h.active,'staged',h.staged,
      'requests',private.analytics_count(coalesce(v.requests,0),true),
      'completed',case when p.last_at>p.pickup_since then private.analytics_count(coalesce(v.completed,0),true) end,
      'expired',private.analytics_count(coalesce(v.expired,0),true),
      'activeSellers',private.analytics_count(private.analytics_active_sellers(h.id),true)
    ) order by h.id),'[]'::jsonb),
    'nextCursor',case when (select count(*) from candidates)>page_size then max(h.id) end)
    from page h left join counts v on v.hostel_id=h.id
  );
end $$;

revoke all on function public.hb_admin_analytics_v1(text,date,date,text),
  public.hb_admin_analytics_hostels_v1(text,date,date,text,integer) from public, anon, authenticated;
grant execute on function public.hb_admin_analytics_v1(text,date,date,text),
  public.hb_admin_analytics_hostels_v1(text,date,date,text,integer) to authenticated;

commit;
