begin;
create function public.hb_snapshot_v2() returns jsonb language plpgsql security definer set search_path='' as $$
declare me private.profiles; admin boolean; result jsonb; feed jsonb; history jsonb; begin
  perform private.assert(auth.uid() is not null,'Sign in to continue.');
  select * into me from private.profiles where id=auth.uid() and deleted_at is null;
  perform private.assert(me.id is not null,'Finish signing in first.');
  admin:=private.is_admin(me.id);
  feed:=public.hb_page_v1('listings'); history:=public.hb_page_v1('orders');
  select jsonb_build_object(
    'version',1,'currentUserId',me.id,'onboarded',me.onboarded,'serverNow',private.millis(now()),
    'pageCursors',jsonb_build_object('listings',feed->'nextCursor','orders',history->'nextCursor'),
    'preferences',jsonb_build_object('orderAlerts',me.order_alerts,'chatAlerts',me.chat_alerts,'listingAlerts',me.listing_alerts),
    'hostels',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'active',active) order by name),'[]') from private.hostels where active or admin),
    'people',(select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'hostelId',coalesce(p.hostel_id,''),'room',case when p.id=me.id or admin or p.hostel_id=me.hostel_id then p.room else '' end,'open',p.open,'suspended',p.suspended,'admin',private.is_admin(p.id),'payment',p.payment,'sharePhone',p.share_phone,'phone',case when p.id=me.id or (p.share_phone and p.hostel_id=me.hostel_id) then coalesce(c.phone,'') else '' end)),'[]') from private.profiles p left join private.contacts c on c.user_id=p.id where p.id=me.id or admin or p.hostel_id=me.hostel_id or exists(select 1 from private.orders o where (o.buyer_id=me.id and o.seller_id=p.id) or (o.seller_id=me.id and o.buyer_id=p.id)) or exists(select 1 from private.reviews r join private.profiles s on s.id=r.seller_id where r.buyer_id=p.id and s.hostel_id=me.hostel_id)),
    'listings',(select coalesce(jsonb_agg(jsonb_build_object('id',l.id,'sellerId',l.seller_id,'hostelId',l.hostel_id,'name',l.name,'description',l.description,'category',l.category,'price',l.price,'stock',l.stock,'photo',l.photo,'published',l.published and not l.moderated) order by l.created_at desc),'[]') from private.listings l where l.seller_id=me.id or l.id in (select item->>'id' from jsonb_array_elements(feed->'items') item)),
    'orders',(select coalesce(jsonb_agg(jsonb_build_object('id',o.id,'buyerId',o.buyer_id,'sellerId',o.seller_id,'hostelId',o.hostel_id,'room',o.room,'payment',o.payment,'status',o.status,'createdAt',private.millis(o.created_at),'acceptedAt',private.millis(o.accepted_at),'deadline',private.millis(o.deadline),'reason',o.reason,'lines',(select jsonb_agg(jsonb_build_object('listingId',listing_id,'name',name,'price',price,'quantity',quantity)) from private.order_lines where order_id=o.id)) order by o.created_at desc),'[]') from private.orders o where ((o.buyer_id=me.id or o.seller_id=me.id or admin) and o.status in ('pending','accepted')) or o.id in (select item->>'id' from jsonb_array_elements(history->'items') item)),
    'reviews',(select coalesce(jsonb_agg(jsonb_build_object('orderId',r.order_id,'buyerId',r.buyer_id,'sellerId',r.seller_id,'stars',r.stars,'text',r.body)),'[]') from private.reviews r join private.profiles p on p.id=r.seller_id where not r.hidden and (admin or p.hostel_id=me.hostel_id or r.buyer_id=me.id)),
    'messages',(select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'orderId',m.order_id,'senderId',m.sender_id,'text',m.body,'createdAt',private.millis(m.created_at)) order by m.created_at),'[]') from private.messages m join private.orders o on o.id=m.order_id where o.buyer_id=me.id or o.seller_id=me.id),
    'reports',(select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'reporterId',r.reporter_id,'listingId',r.listing_id,'reason',r.reason,'resolved',r.resolved) order by r.created_at desc),'[]') from private.reports r where r.reporter_id=me.id or admin),
    'follows',(select coalesce(jsonb_agg(buyer_id::text||':'||seller_id::text),'[]') from private.follows where buyer_id=me.id),
    'notifications',(select coalesce(jsonb_agg(jsonb_build_object('id',n.id,'title',n.title,'body',n.body,'data',n.data,'read',n.read,'createdAt',private.millis(n.created_at)) order by n.created_at desc),'[]') from (select * from private.notifications where user_id=me.id order by created_at desc limit 100) n)
  ) into result;
  return result;
end $$;

revoke all on function public.hb_snapshot_v2() from public,anon;
grant execute on function public.hb_snapshot_v2() to authenticated;
commit;

