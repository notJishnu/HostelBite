begin;
create or replace function public.hb_claim_push(batch_size integer default 50) returns jsonb language plpgsql security definer set search_path='' as $$
declare lease uuid:=gen_random_uuid(); result jsonb; begin
  with picked as (
    select q.id from private.push_queue q join private.notifications n on n.id=q.notification_id join private.device_tokens d on d.token=q.token and d.user_id=n.user_id
    where q.sent_at is null and q.attempts<5 and q.available_at<=now()
      and (q.lease_until is null or q.lease_until<now()) order by q.id limit least(greatest(batch_size,1),100) for update of q skip locked
  ) update private.push_queue q set lease_id=lease,lease_until=now()+interval '3 minutes',attempts=attempts+1 from picked where q.id=picked.id;
  select coalesce(jsonb_agg(jsonb_build_object('id',q.id,'lease',q.lease_id,'token',q.token,'title',n.title,'body',n.body,'data',n.data,'category',n.category,'userId',n.user_id)),'[]') into result
    from private.push_queue q join private.notifications n on n.id=q.notification_id where q.lease_id=lease;
  return result;
end $$;
commit;
