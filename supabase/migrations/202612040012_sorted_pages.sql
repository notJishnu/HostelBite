begin;
create function public.hb_page_v2(
  collection text, page_size integer default 20, cursor_time timestamptz default null,
  cursor_id text default null, search_text text default '', category_filter text default null,
  max_price integer default null, upi_only boolean default false, sort_by text default 'name',
  cursor_value text default null, order_role text default 'all'
) returns jsonb language plpgsql security definer set search_path='' as $$
declare me private.profiles; rows jsonb; next_cursor jsonb; begin
  select * into me from private.profiles where id=auth.uid() and deleted_at is null;
  perform private.assert(me.id is not null,'Sign in to continue.');
  perform private.assert(page_size between 1 and 50 and length(search_text)<=100,'Invalid page request.');
  perform private.assert((cursor_time is null)=(cursor_id is null),'Supply both cursor fields.');
  perform private.assert(sort_by in ('name','price_asc','price_desc') and order_role in ('all','buying','selling'),'Invalid sorting or role.');
  if collection='listings' then
    perform private.assert((cursor_value is null)=(cursor_id is null),'Supply a complete feed cursor.');
    with eligible as (
      select l.*,case when sort_by='name' then lower(l.name) else lpad(l.price::text,10,'0') end as sort_key
      from private.listings l join private.profiles p on p.id=l.seller_id
      where l.hostel_id=me.hostel_id and l.seller_id<>me.id and l.published and not l.moderated
        and l.stock>0 and p.open and not p.suspended and p.deleted_at is null
        and (category_filter is null or l.category=category_filter) and (max_price is null or l.price<=max_price)
        and (not upi_only or p.payment<>'Cash')
        and (search_text='' or position(lower(trim(search_text)) in lower(l.name||' '||p.name))>0)
    ), page as (
      select * from eligible where cursor_id is null or
        (sort_by='price_desc' and (sort_key<cursor_value or (sort_key=cursor_value and id>cursor_id))) or
        (sort_by<>'price_desc' and (sort_key,id)>(cursor_value,cursor_id))
      order by case when sort_by='price_desc' then sort_key end desc,
        case when sort_by<>'price_desc' then sort_key end asc,id asc limit page_size+1
    ), numbered as (
      select *,row_number() over(order by case when sort_by='price_desc' then sort_key end desc,
        case when sort_by<>'price_desc' then sort_key end asc,id asc) as rn from page
    )
    select coalesce(jsonb_agg(jsonb_build_object('id',id,'sellerId',seller_id,'hostelId',hostel_id,
      'name',name,'description',description,'category',category,'price',price,'stock',stock,'photo',photo,'published',published) order by rn) filter(where rn<=page_size),'[]'),
      case when count(*)>page_size then (jsonb_agg(jsonb_build_object('time',created_at,'id',id,'value',sort_key) order by rn)->(page_size-1)) else null end
    into rows,next_cursor from numbered;
  elsif collection='orders' then
    with page as (
      select o.* from private.orders o where
        ((order_role in ('all','buying') and o.buyer_id=me.id) or (order_role in ('all','selling') and o.seller_id=me.id))
        and (cursor_time is null or (o.created_at,o.id)<(cursor_time,cursor_id))
      order by o.created_at desc,o.id desc limit page_size+1
    ), visible as (select * from page order by created_at desc,id desc limit page_size)
    select coalesce(jsonb_agg(jsonb_build_object('id',o.id,'buyerId',o.buyer_id,'sellerId',o.seller_id,'hostelId',o.hostel_id,
      'room',o.room,'payment',o.payment,'status',o.status,'createdAt',private.millis(o.created_at),'acceptedAt',private.millis(o.accepted_at),
      'deadline',private.millis(o.deadline),'reason',o.reason,'lines',(select coalesce(jsonb_agg(jsonb_build_object('listingId',listing_id,'name',name,'price',price,'quantity',quantity)),'[]') from private.order_lines where order_id=o.id)) order by o.created_at desc,o.id desc),'[]'),
      case when (select count(*) from page)>page_size then (select jsonb_build_object('time',created_at,'id',id) from visible order by created_at,id limit 1) else null end
    into rows,next_cursor from visible o;
  else raise exception 'Unknown collection.'; end if;
  return jsonb_build_object('items',rows,'nextCursor',next_cursor);
end $$;
revoke all on function public.hb_page_v2(text,integer,timestamptz,text,text,text,integer,boolean,text,text,text) from public,anon;
grant execute on function public.hb_page_v2(text,integer,timestamptz,text,text,text,integer,boolean,text,text,text) to authenticated;

create function public.hb_seller_summary_v1() returns jsonb language plpgsql security definer set search_path='' as $$
begin
  perform private.assert(exists(select 1 from private.profiles where id=auth.uid() and deleted_at is null),'Sign in to continue.');
  return jsonb_build_object('completedPickups',(select count(*) from private.orders where seller_id=auth.uid() and status='completed'),
    'completedSales',(select coalesce(sum(l.price::bigint*l.quantity),0) from private.order_lines l join private.orders o on o.id=l.order_id where o.seller_id=auth.uid() and o.status='completed'));
end $$;
revoke all on function public.hb_seller_summary_v1() from public,anon;
grant execute on function public.hb_seller_summary_v1() to authenticated;
commit;
