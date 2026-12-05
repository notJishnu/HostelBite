begin;
-- Bounded, explainable discovery across the whole eligible inventory, independent of feed pages.
create function public.hb_recommendations_v1() returns jsonb
language plpgsql security definer set search_path='' as $$
declare me private.profiles; result jsonb; begin
  select * into me from private.profiles where id=auth.uid() and deleted_at is null;
  perform private.assert(me.id is not null and me.onboarded,'Finish signing in first.');
  with eligible as (
    select l.*, case
      when exists(select 1 from private.favorites f where f.user_id=me.id and f.listing_id=l.id) then 3
      when exists(select 1 from private.follows f where f.buyer_id=me.id and f.seller_id=l.seller_id) then 2
      when exists(select 1 from private.order_lines ol join private.orders o on o.id=ol.order_id
        where ol.listing_id=l.id and o.buyer_id=me.id and o.status='completed' and not o.validation_only) then 1
      else 0 end as rank
    from private.listings l join private.profiles p on p.id=l.seller_id
    where l.hostel_id=me.hostel_id and l.seller_id<>me.id and l.published and not l.moderated
      and l.stock>0 and p.open and not p.suspended and p.deleted_at is null
      and exists(select 1 from private.hostels h where h.id=l.hostel_id and h.active)
  ), picks as (select * from eligible order by rank desc,lower(name),id limit 4)
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'sellerId',seller_id,'hostelId',hostel_id,
    'name',name,'description',description,'category',category,'price',price,'stock',stock,'photo',photo,'published',published,
    'reason',case rank when 3 then 'Saved by you' when 2 then 'From a seller you follow' when 1 then 'You’ve ordered this before' else 'Available in your hostel' end)
    order by rank desc,lower(name),id),'[]') into result from picks;
  return result;
end $$;
revoke all on function public.hb_recommendations_v1() from public,anon;
grant execute on function public.hb_recommendations_v1() to authenticated;
commit;
