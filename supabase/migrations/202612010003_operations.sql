begin;
create function public.hb_claim_push(batch_size integer default 50) returns jsonb language plpgsql security definer set search_path='' as $$
declare lease uuid:=gen_random_uuid(); result jsonb; begin
  with picked as (
    select q.id from private.push_queue q join private.notifications n on n.id=q.notification_id join private.device_tokens d on d.token=q.token and d.user_id=n.user_id
    where q.sent_at is null and q.attempts<5 and q.available_at<=now()
      and (q.lease_until is null or q.lease_until<now()) order by q.id limit least(greatest(batch_size,1),100) for update of q skip locked
  ) update private.push_queue q set lease_id=lease,lease_until=now()+interval '3 minutes',attempts=attempts+1 from picked where q.id=picked.id;
  select coalesce(jsonb_agg(jsonb_build_object('id',q.id,'lease',q.lease_id,'token',q.token,'title',n.title,'body',n.body,'data',n.data)),'[]') into result
    from private.push_queue q join private.notifications n on n.id=q.notification_id where q.lease_id=lease;
  return result;
end $$;
create function public.hb_finish_push(job_id bigint,lease uuid,ticket text default null,failure text default null) returns void language plpgsql security definer set search_path='' as $$
declare q private.push_queue; begin
  select * into q from private.push_queue where id=job_id and lease_id=lease and sent_at is null for update;
  if not found then return; end if;
  if failure='DeviceNotRegistered' then delete from private.device_tokens d where d.token=q.token and d.user_id=(select user_id from private.notifications where id=q.notification_id); end if;
  update private.push_queue set ticket_id=ticket,sent_at=case when ticket is not null or failure='DeviceNotRegistered' then now() else null end,
    last_error=left(failure,200),lease_until=null,available_at=now()+make_interval(secs => 30*power(2,q.attempts)::integer) where id=job_id;
end $$;
create function public.hb_push_receipts() returns jsonb language sql security definer set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'ticket',ticket_id)),'[]') from (
    select id,ticket_id from private.push_queue where ticket_id is not null and not receipt_checked and sent_at<now()-interval '15 minutes' order by id limit 100
  ) q
$$;
create function public.hb_finish_receipt(job_id bigint,failure text default null) returns void language plpgsql security definer set search_path='' as $$
begin
  if failure='DeviceNotRegistered' then delete from private.device_tokens d using private.push_queue q,private.notifications n where q.id=job_id and n.id=q.notification_id and d.token=q.token and d.user_id=n.user_id; end if;
  update private.push_queue set receipt_checked=true,last_error=left(failure,200) where id=job_id;
end $$;
create function public.hb_close_account() returns void language plpgsql security definer set search_path='' as $$
declare who uuid:=auth.uid(); o record; email_address text; begin
  perform private.assert(who is not null,'Sign in to continue.'); perform private.lock_market();
  perform private.assert(not private.is_admin(who) or (select count(*) from private.admin_members)>1,'Add another administrator before deleting the last admin account.');
  for o in select id from private.orders where (buyer_id=who or seller_id=who) and status in ('pending','accepted') loop
    perform private.cancel_order(o.id,'A participant deleted their account.');
  end loop;
  update private.profiles set name='Deleted student',room='',hostel_id=null,open=false,share_phone=false,deleted_at=now() where id=who;
  update private.listings set published=false,description='',photo='' where seller_id=who;
  update private.orders set room='Deleted' where seller_id=who;
  delete from private.contacts where user_id=who;
  delete from private.device_tokens where user_id=who;
  delete from private.push_queue where notification_id in (select id from private.notifications where user_id=who);
  delete from private.notifications where user_id=who;
  delete from private.follows where buyer_id=who or seller_id=who;
  update private.messages set body='Message removed with account' where sender_id=who;
  update private.reviews set body='',hidden=true where buyer_id=who;
  update private.reports set reason='Report removed with account' where reporter_id=who;
  delete from private.command_receipts where actor_id=who;
  select lower(email) into email_address from auth.users where id=who;
  delete from private.admin_invites where email=email_address;
  delete from private.admin_members where user_id=who;
end $$;
revoke all on function public.hb_claim_push(integer),public.hb_finish_push(bigint,uuid,text,text),public.hb_push_receipts(),public.hb_finish_receipt(bigint,text) from public,anon,authenticated;
grant execute on function public.hb_claim_push(integer),public.hb_finish_push(bigint,uuid,text,text),public.hb_push_receipts(),public.hb_finish_receipt(bigint,text) to service_role;
revoke all on function public.hb_close_account() from public,anon;
grant execute on function public.hb_close_account() to authenticated;

-- Private photos: only a seller or students from the listing's hostel may read.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('listing-photos','listing-photos',false,2097152,array['image/jpeg','image/png','image/webp']) on conflict(id) do nothing;
create function public.hb_can_read_photo(object_name text) returns boolean language sql stable security definer set search_path='' as $$
  select auth.uid() is not null and (
    split_part(object_name,'/',1)=auth.uid()::text or private.is_admin(auth.uid()) or exists(
      select 1 from private.listings l join private.profiles p on p.id=auth.uid()
      where l.photo=object_name and l.published and not l.moderated and l.hostel_id=p.hostel_id and p.deleted_at is null
    ))
$$;
create function public.hb_can_upload_photo(object_name text) returns boolean language sql stable security definer set search_path='' as $$
  select split_part(object_name,'/',1)=auth.uid()::text and exists(select 1 from private.profiles where id=auth.uid() and onboarded and not suspended and deleted_at is null)
$$;
revoke all on function public.hb_can_read_photo(text),public.hb_can_upload_photo(text) from public,anon;
grant execute on function public.hb_can_read_photo(text),public.hb_can_upload_photo(text) to authenticated;
create policy hb_photo_read on storage.objects for select to authenticated using(bucket_id='listing-photos' and public.hb_can_read_photo(name));
create policy hb_photo_insert on storage.objects for insert to authenticated with check(bucket_id='listing-photos' and public.hb_can_upload_photo(name));
-- Photo objects are immutable. Only service operations clean up unreferenced/deleted-account photos.
commit;

