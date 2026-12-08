begin;
create table private.membership_checks (
  user_id uuid primary key references private.profiles,
  hostel_id text not null references private.hostels,
  status text not null check(status in ('pending','verified','rejected','revoked')),
  reviewed_by uuid references private.profiles,
  reason text not null default '',
  updated_at timestamptz not null default clock_timestamp()
);
alter table private.membership_checks enable row level security;
revoke all on private.membership_checks from public,anon,authenticated;
create function private.invalidate_membership() returns trigger language plpgsql set search_path='' as $$
begin
  if new.hostel_id is distinct from old.hostel_id or new.deleted_at is distinct from old.deleted_at then
    update private.membership_checks set status='revoked',reason='Profile membership changed',updated_at=clock_timestamp() where user_id=new.id;
  end if;
  return new;
end $$;
create trigger membership_profile_change after update on private.profiles for each row execute function private.invalidate_membership();
create function public.hb_membership_v1(action text,payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare who uuid:=auth.uid(); p private.profiles; m private.membership_checks; target uuid; result jsonb;
begin
  perform private.assert(exists(select 1 from private.profiles where id=who and deleted_at is null),'Sign in to continue.');
  if action='queue' then
    perform private.assert(private.moderation_admin(who),'Administrator access is required.');
    select coalesce(jsonb_agg(to_jsonb(q) order by q.user_id),'[]') into result from (
      select m.user_id,p.name,h.name as hostel,m.status,m.updated_at
      from private.membership_checks m join private.profiles p on p.id=m.user_id and p.hostel_id=m.hostel_id
      join private.hostels h on h.id=m.hostel_id where p.deleted_at is null and m.status in ('pending','verified')
        and (payload->>'after' is null or m.user_id>(payload->>'after')::uuid)
      order by m.user_id limit 30
    ) q; return result;
  end if;
  perform private.lock_market();
  target:=case when action='decide' then (payload->>'userId')::uuid else who end;
  select * into p from private.profiles where id=target and deleted_at is null for update;
  perform private.assert(p.id is not null and p.hostel_id is not null,'Choose a hostel first.');
  select * into m from private.membership_checks where user_id=target;
  if action='request' then
    if m.status='verified' and m.hostel_id=p.hostel_id then return jsonb_build_object('status','verified'); end if;
    insert into private.membership_checks(user_id,hostel_id,status) values(who,p.hostel_id,'pending')
      on conflict(user_id) do update set hostel_id=excluded.hostel_id,status='pending',reviewed_by=null,reason='',updated_at=clock_timestamp();
  elsif action='decide' then
    perform private.assert(private.moderation_admin(who) and target<>who,'Another administrator must verify membership.');
    perform private.assert(m.user_id is not null and m.hostel_id=p.hostel_id,'Ask the student to request verification for their current hostel.');
    perform private.assert(payload->>'status' in ('verified','rejected','revoked'),'Choose a verification decision.');
    perform private.assert(length(trim(payload->>'reason')) between 3 and 300,'Record how membership was checked or why it was rejected.');
    update private.membership_checks set status=payload->>'status',reviewed_by=who,reason=trim(payload->>'reason'),updated_at=clock_timestamp() where user_id=target;
    insert into private.audit_events(actor_id,action,target) values(who,'membership_'||(payload->>'status'),target::text);
  else perform private.assert(action='state','Unknown membership action.'); end if;
  select * into m from private.membership_checks where user_id=target and hostel_id=p.hostel_id;
  return jsonb_build_object('status',case when m.status='revoked' then 'unverified' else coalesce(m.status,'unverified') end,'reason',m.reason);
end $$;

alter table private.listings add column pack_quantity numeric(10,2),
  add column pack_unit text check(pack_unit in ('g','ml','units')),
  add column best_before date,
  add constraint listing_food_info_complete check (
    (pack_quantity is null and pack_unit is null and best_before is null) or
    (pack_quantity is not null and pack_quantity>0 and pack_quantity<=100000 and pack_unit is not null and best_before is not null)
  );
create function public.hb_food_info_v1(action text,payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare who uuid:=auth.uid(); l private.listings; today date:=(clock_timestamp() at time zone 'Asia/Kolkata')::date;
begin
  perform private.assert(exists(select 1 from private.profiles where id=who and deleted_at is null),'Sign in to continue.');
  if action='save' then perform private.lock_market(); end if;
  select * into l from private.listings where id=payload->>'id';
  perform private.assert(l.id is not null and (l.seller_id=who or private.moderation_admin(who) or exists(
    select 1 from private.profiles p join private.hostels h on h.id=p.hostel_id and h.active
    where p.id=who and p.hostel_id=l.hostel_id and l.published and not l.moderated
  )),'Food information not found.');
  if action='save' then
    perform private.assert(l.seller_id=who and not l.moderated and exists(select 1 from private.profiles where id=who and not suspended),'Only the active seller can edit food information.');
    perform private.assert((payload->>'quantity')::numeric>0 and (payload->>'quantity')::numeric<=100000
      and payload->>'unit' in ('g','ml','units') and (payload->>'bestBefore')::date>=today,'Enter a positive pack size, unit and current or future best-before date.');
    update private.listings set pack_quantity=(payload->>'quantity')::numeric,pack_unit=payload->>'unit',best_before=(payload->>'bestBefore')::date
      where id=l.id returning * into l;
  else perform private.assert(action='read','Unknown food information action.'); end if;
  return jsonb_build_object('quantity',l.pack_quantity,'unit',l.pack_unit,'bestBefore',l.best_before,
    'membershipVerified',exists(select 1 from private.membership_checks m join private.profiles p on p.id=m.user_id
      where m.user_id=l.seller_id and m.status='verified' and m.hostel_id=l.hostel_id and p.hostel_id=m.hostel_id and p.deleted_at is null));
end $$;

alter function private.apply_command(uuid,jsonb) rename to apply_command_before_food;
create function private.apply_command(who uuid,c jsonb) returns void language plpgsql security definer set search_path='' as $$
begin
  perform private.apply_command_before_food(who,c);
  if c->>'type' in ('request','accept') then
    perform private.assert(not exists(select 1 from private.order_lines ol join private.listings l on l.id=ol.listing_id
      where ol.order_id=case when c->>'type'='request' then c->>'id' else c->>'orderId' end
      and l.best_before<(clock_timestamp() at time zone 'Asia/Kolkata')::date),
      'An item is past its recorded best-before date. Choose another item.');
  end if;
end $$;
revoke all on function private.invalidate_membership(),private.apply_command_before_food(uuid,jsonb),private.apply_command(uuid,jsonb) from public,anon,authenticated;
revoke all on function public.hb_membership_v1(text,jsonb),public.hb_food_info_v1(text,jsonb) from public,anon;
grant execute on function public.hb_membership_v1(text,jsonb),public.hb_food_info_v1(text,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
