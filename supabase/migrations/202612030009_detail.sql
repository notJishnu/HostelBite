begin;
create function public.hb_detail_v1(collection text, target_id text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare me private.profiles; result jsonb; begin
  select * into me from private.profiles where id=auth.uid() and deleted_at is null;
  perform private.assert(me.id is not null,'Sign in to continue.');
  if collection='orders' then
    select jsonb_build_object('id',o.id,'buyerId',o.buyer_id,'sellerId',o.seller_id,'hostelId',o.hostel_id,
      'room',o.room,'payment',o.payment,'status',o.status,'createdAt',private.millis(o.created_at),
      'acceptedAt',private.millis(o.accepted_at),'deadline',private.millis(o.deadline),'reason',o.reason,
      'lines',(select coalesce(jsonb_agg(jsonb_build_object('listingId',listing_id,'name',name,'price',price,'quantity',quantity)),'[]') from private.order_lines where order_id=o.id))
    into result from private.orders o where id=target_id and (buyer_id=me.id or seller_id=me.id or private.is_admin(me.id));
  elsif collection='listings' then
    select jsonb_build_object('id',l.id,'sellerId',l.seller_id,'hostelId',l.hostel_id,'name',l.name,
      'description',l.description,'category',l.category,'price',l.price,'stock',l.stock,'photo',l.photo,
      'published',l.published and not l.moderated)
    into result from private.listings l where id=target_id and (seller_id=me.id or
      (hostel_id=me.hostel_id and published and not moderated));
  else raise exception 'Unknown collection.'; end if;
  return result;
end $$;
revoke all on function public.hb_detail_v1(text,text) from public,anon;
grant execute on function public.hb_detail_v1(text,text) to authenticated;
commit;
