begin;

-- Keyset pages are scoped before LIMIT. Cursors use the complete timestamp/id
-- pair so equal timestamps cannot skip or duplicate records.
create function public.hb_page_v1(
  collection text, page_size integer default 20, cursor_time timestamptz default null,
  cursor_id text default null, search_text text default '', category_filter text default null,
  max_price integer default null, upi_only boolean default false
) returns jsonb language plpgsql security definer set search_path='' as $$
declare me private.profiles; rows jsonb; next_cursor jsonb; begin
  select * into me from private.profiles where id=auth.uid() and deleted_at is null;
  perform private.assert(me.id is not null,'Sign in to continue.');
  perform private.assert(page_size between 1 and 50,'Page size must be between 1 and 50.');
  perform private.assert((cursor_time is null) = (cursor_id is null),'Supply both cursor fields.');
  perform private.assert(length(search_text)<=100,'Search is too long.');
  if collection='listings' then
    with page as (
      select l.* from private.listings l join private.profiles p on p.id=l.seller_id
      where l.hostel_id=me.hostel_id and l.seller_id<>me.id and l.published and not l.moderated
        and l.stock>0 and p.open and not p.suspended and p.deleted_at is null
        and (cursor_time is null or (l.created_at,l.id)<(cursor_time,cursor_id))
        and (category_filter is null or l.category=category_filter)
        and (max_price is null or l.price<=max_price) and (not upi_only or p.payment<>'Cash')
        and (search_text='' or position(lower(trim(search_text)) in lower(l.name||' '||p.name))>0)
      order by l.created_at desc,l.id desc limit page_size+1
    ), visible as (select * from page order by created_at desc,id desc limit page_size)
    select coalesce(jsonb_agg(jsonb_build_object('id',id,'sellerId',seller_id,'hostelId',hostel_id,
      'name',name,'description',description,'category',category,'price',price,'stock',stock,
      'photo',photo,'published',published) order by created_at desc,id desc),'[]'),
      case when (select count(*) from page)>page_size then
        (select jsonb_build_object('time',created_at,'id',id) from visible order by created_at,id limit 1) else null end
    into rows,next_cursor from visible;
  elsif collection='orders' then
    with page as (
      select o.* from private.orders o where (o.buyer_id=me.id or o.seller_id=me.id)
        and (cursor_time is null or (o.created_at,o.id)<(cursor_time,cursor_id))
      order by o.created_at desc,o.id desc limit page_size+1
    ), visible as (select * from page order by created_at desc,id desc limit page_size)
    select coalesce(jsonb_agg(jsonb_build_object('id',o.id,'buyerId',o.buyer_id,'sellerId',o.seller_id,
      'hostelId',o.hostel_id,'room',o.room,'payment',o.payment,'status',o.status,
      'createdAt',private.millis(o.created_at),'acceptedAt',private.millis(o.accepted_at),
      'deadline',private.millis(o.deadline),'reason',o.reason,'lines',
      (select coalesce(jsonb_agg(jsonb_build_object('listingId',listing_id,'name',name,'price',price,'quantity',quantity)),'[]') from private.order_lines where order_id=o.id))
      order by o.created_at desc,o.id desc),'[]'),
      case when (select count(*) from page)>page_size then
        (select jsonb_build_object('time',created_at,'id',id) from visible order by created_at,id limit 1) else null end
    into rows,next_cursor from visible o;
  else raise exception 'Unknown collection.'; end if;
  return jsonb_build_object('items',rows,'nextCursor',next_cursor,'serverNow',private.millis(now()));
end $$;
revoke all on function public.hb_page_v1(text,integer,timestamptz,text,text,text,integer,boolean) from public,anon;
grant execute on function public.hb_page_v1(text,integer,timestamptz,text,text,text,integer,boolean) to authenticated;

create function public.hb_health_v1() returns jsonb language plpgsql security definer set search_path='' as $$
begin
  perform private.assert(private.is_admin(auth.uid()),'Admin access required.');
  return jsonb_build_object('checkedAt',private.millis(now()),
    'overdueOrders',(select count(*) from private.orders where status in ('pending','accepted') and deadline<now()-interval '2 minutes'),
    'pushWaiting',(select count(*) from private.push_queue where sent_at is null and attempts<5),
    'pushExhausted',(select count(*) from private.push_queue where sent_at is null and attempts>=5),
    'pushReceiptErrors',(select count(*) from private.push_queue where sent_at is not null and last_error is not null),
    'oldestWaitingPushAt',(select private.millis(min(available_at)) from private.push_queue where sent_at is null and attempts<5),
    'expiredPushLeases',(select count(*) from private.push_queue where sent_at is null and lease_until<now()));
end $$;
revoke all on function public.hb_health_v1() from public,anon;
grant execute on function public.hb_health_v1() to authenticated;
commit;
