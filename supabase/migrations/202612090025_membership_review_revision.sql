begin;
-- Bind staff verification to the exact hostel/request that was reviewed.
create or replace function public.hb_membership_v1(action text,payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare who uuid:=auth.uid(); p private.profiles; m private.membership_checks; target uuid; result jsonb;
begin
  perform private.assert(exists(select 1 from private.profiles where id=who and deleted_at is null),'Sign in to continue.');
  if action='queue' then
    perform private.assert(private.moderation_admin(who),'Administrator access is required.');
    select coalesce(jsonb_agg(to_jsonb(q) order by q.user_id),'[]') into result from (
      select mc.user_id,mc.hostel_id,prof.name,h.name as hostel,mc.status,mc.updated_at
      from private.membership_checks mc join private.profiles prof on prof.id=mc.user_id and prof.hostel_id=mc.hostel_id
      join private.hostels h on h.id=mc.hostel_id where prof.deleted_at is null and mc.status in ('pending','verified')
        and (payload->>'after' is null or mc.user_id>(payload->>'after')::uuid)
      order by mc.user_id limit 30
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
    perform private.assert(m.hostel_id=payload->>'hostelId' and m.updated_at=(payload->>'expectedUpdatedAt')::timestamptz,'This membership request changed. Refresh before reviewing it.');
    perform private.assert(payload->>'status' in ('verified','rejected','revoked'),'Choose a verification decision.');
    perform private.assert(length(trim(payload->>'reason')) between 3 and 300,'Record how membership was checked or why it was rejected.');
    update private.membership_checks set status=payload->>'status',reviewed_by=who,reason=trim(payload->>'reason'),updated_at=clock_timestamp() where user_id=target;
    insert into private.audit_events(actor_id,action,target) values(who,'membership_'||(payload->>'status'),target::text);
  else perform private.assert(action='state','Unknown membership action.'); end if;
  select * into m from private.membership_checks where user_id=target and hostel_id=p.hostel_id;
  return jsonb_build_object('status',case when m.status='revoked' then 'unverified' else coalesce(m.status,'unverified') end,'reason',m.reason);
end $$;


notify pgrst,'reload schema';
commit;

