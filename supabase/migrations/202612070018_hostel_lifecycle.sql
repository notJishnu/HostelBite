begin;

alter table private.hostels
  add column campus_code text check(campus_code collate "C" ~ '^[A-Z0-9][A-Z0-9-]{1,29}$'),
  add column staged boolean not null default false check(not staged or not active);
create unique index hostels_campus_code_unique on private.hostels(campus_code) where campus_code is not null;

create function private.hostel_is_active(hid text) returns boolean
language sql stable set search_path='' as $$
  select exists(select 1 from private.hostels where id=hid and active)
$$;
revoke all on function private.hostel_is_active(text) from public,anon,authenticated;

create function private.hostel_directory(who uuid) returns jsonb
language sql stable set search_path='' as $$
  select coalesce(jsonb_agg(
    jsonb_build_object('id',h.id,'name',h.name,'active',h.active)
    || case when viewer.admin then jsonb_build_object('staged',h.staged,'code',h.campus_code) else '{}' end
    order by h.name,h.id),'[]')
  from private.hostels h
  cross join (select private.is_admin(who) as admin,
    (select p.hostel_id from private.profiles p where p.id=who) as hostel_id) viewer
  where h.active or viewer.admin or h.id=viewer.hostel_id
$$;
revoke all on function private.hostel_directory(uuid) from public,anon,authenticated;

create function private.manage_hostel(who uuid,c jsonb) returns void
language plpgsql set search_path='' as $$
declare
  action text:=c->>'type';
  hid text:=c->>'id';
  official_name text:=trim(c->>'name');
  code text:=upper(trim(c->>'code') collate "C");
  existing private.hostels;
  enabled boolean;
  event text;
begin
  perform private.assert(private.is_admin(who),'Admin access required.');
  perform private.assert(jsonb_typeof(c->'id')='string' and length(hid) between 1 and 128,'Choose a valid hostel.');
  if action in ('hostelCreate','hostelEdit') then
    perform private.assert(jsonb_typeof(c->'name')='string' and length(official_name) between 2 and 60,
      'Enter the official hostel name (2 to 60 characters).');
    perform private.assert(jsonb_typeof(c->'code')='string' and code collate "C" ~ '^[A-Z0-9][A-Z0-9-]{1,29}$',
      'Enter a hostel code (2 to 30 letters, numbers or hyphens).');
  end if;

  if action='hostelCreate' then
    insert into private.hostels(id,name,campus_code,active,staged) values(hid,official_name,code,false,true);
    event:='stage_hostel';
  else
    select * into existing from private.hostels h where h.id=hid for update;
    perform private.assert(found,'Hostel not found.');
    if action='hostelEdit' then
      if existing.name=official_name and existing.campus_code=code then return; end if;
      update private.hostels set name=official_name,campus_code=code where id=hid;
      event:='edit_hostel';
    elsif action='hostelStatus' then
      perform private.assert(jsonb_typeof(c->'active')='boolean','Choose an active or inactive status.');
      enabled:=(c->>'active')::boolean;
      perform private.assert(not enabled or existing.campus_code is not null,'Save the verified hostel code before activation.');
      if existing.active=enabled and not existing.staged then return; end if;
      update private.hostels set active=enabled,staged=false where id=hid;
      event:=case when enabled then 'activate_hostel' else 'deactivate_hostel' end;
    else
      raise exception 'Unsupported hostel operation.';
    end if;
  end if;

  insert into private.audit_events(actor_id,action,target) values(who,event,hid);
end $$;
revoke all on function private.manage_hostel(uuid,jsonb) from public,anon,authenticated;

-- Both command versions hold the marketplace lock before reaching this boundary.
alter function private.apply_command(uuid,jsonb) rename to apply_command_phase3;
revoke all on function private.apply_command_phase3(uuid,jsonb) from public,anon,authenticated;
create function private.apply_command(who uuid,c jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare action text:=c->>'type'; me private.profiles;
begin
  select * into me from private.profiles where id=who and deleted_at is null;
  perform private.assert(me.id is not null,'Finish signing in first.');
  if action in ('hostelCreate','hostelEdit','hostelStatus') then
    perform private.manage_hostel(who,c);
    return;
  end if;
  -- An older client can still bootstrap the first hostel on an empty installation.
  if action='hostel' then
    perform private.assert(private.is_admin(who),'Admin access required.');
    perform private.assert(not exists(select 1 from private.hostels),'Use the updated hostel directory to stage a new hostel.');
  end if;
  -- Keep profile edits and contact opt-out available to existing members during a pause.
  if action='profile' and me.onboarded and c->>'hostelId'=me.hostel_id
    and not private.hostel_is_active(me.hostel_id) then
    perform private.assert(length(trim(c->>'name')) between 2 and 60,'Enter a name between 2 and 60 characters.');
    perform private.assert(length(trim(c->>'room')) between 1 and 30,'Enter a room number (up to 30 characters).');
    perform private.assert(c->>'payment' in ('Cash','UPI','Cash & UPI'),'Choose a payment method.');
    perform private.assert(length(coalesce(c->>'phone',''))<=16,'Phone number is too long.');
    perform private.assert(not coalesce((c->>'sharePhone')::boolean,false) or c->>'phone' ~ '^\+[1-9][0-9]{9,14}$',
      'Use an international phone number, starting with + and country code.');
    update private.profiles set name=trim(c->>'name'),room=trim(c->>'room'),payment=c->>'payment',
      share_phone=coalesce((c->>'sharePhone')::boolean,false) where id=who;
    insert into private.contacts(user_id,phone) values(who,coalesce(c->>'phone','')) on conflict(user_id) do update set phone=excluded.phone;
    return;
  end if;
  if action in ('request','listing') or (action='availability' and coalesce((c->>'open')::boolean,false))
    or (action='favorite' and coalesce((c->>'saved')::boolean,true)) then
    perform private.assert(private.hostel_is_active(me.hostel_id),'New marketplace activity is paused for your hostel.');
  end if;
  perform private.apply_command_phase3(who,c);
end $$;
revoke all on function private.apply_command(uuid,jsonb) from public,anon,authenticated;

create or replace function public.hb_page_v1(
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
      where private.hostel_is_active(me.hostel_id) and l.hostel_id=me.hostel_id and l.seller_id<>me.id and l.published and not l.moderated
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

create or replace function public.hb_page_v2(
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
      where private.hostel_is_active(me.hostel_id) and l.hostel_id=me.hostel_id and l.seller_id<>me.id and l.published and not l.moderated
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

create or replace function public.hb_detail_v1(collection text, target_id text) returns jsonb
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
      (private.hostel_is_active(me.hostel_id) and hostel_id=me.hostel_id and published and not moderated));
  else raise exception 'Unknown collection.'; end if;
  return result;
end $$;

create or replace function public.hb_retention_food_v1(seller_id uuid default null,saved_only boolean default false,after_id text default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare me private.profiles; rows jsonb; begin
  perform private.assert(auth.uid() is not null,'Sign in to continue.');
  select * into me from private.profiles where id=auth.uid() and deleted_at is null;
  perform private.assert(me.id is not null and (seller_id is not null or saved_only),'Choose a seller or saved food.');
  if seller_id is not null then perform private.assert(exists(select 1 from private.profiles p where p.id=seller_id and p.hostel_id=me.hostel_id and p.deleted_at is null),'Seller not found in your hostel.'); end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',l.id,'sellerId',l.seller_id,'hostelId',l.hostel_id,'name',l.name,'description',l.description,'category',l.category,'price',l.price,'stock',l.stock,'photo',l.photo,'published',l.published) order by l.id),'[]') into rows from (
    select l.* from private.listings l join private.profiles s on s.id=l.seller_id where private.hostel_is_active(me.hostel_id) and l.hostel_id=me.hostel_id and l.published and not l.moderated and not s.suspended and s.deleted_at is null
      and (hb_retention_food_v1.seller_id is null or l.seller_id=hb_retention_food_v1.seller_id) and (after_id is null or l.id>after_id)
      and (not saved_only or exists(select 1 from private.favorites f where f.user_id=me.id and f.listing_id=l.id))
    order by l.id limit 21
  ) l;
  return jsonb_build_object('items',(select coalesce(jsonb_agg(e.value order by e.ordinality),'[]') from jsonb_array_elements(rows) with ordinality e where e.ordinality<=20),'nextId',case when jsonb_array_length(rows)>20 then rows->19->>'id' else null end);
end $$;

create or replace function public.hb_seller_trust_v1(seller_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare me private.profiles; seller private.profiles; pickups bigint; ratings bigint; average numeric; begin
  perform private.assert(auth.uid() is not null,'Sign in to continue.');
  select * into me from private.profiles where id=auth.uid() and deleted_at is null;
  select * into seller from private.profiles where id=seller_id and deleted_at is null;
  perform private.assert(me.id is not null and seller.id is not null and me.hostel_id=seller.hostel_id
    and private.hostel_is_active(me.hostel_id),'Seller not found in your hostel.');
  select count(*) into pickups from private.orders o where o.seller_id=seller.id and o.status='completed' and not o.validation_only;
  select count(*),avg(r.stars) into ratings,average from private.reviews r join private.orders o on o.id=r.order_id where r.seller_id=seller.id and not r.hidden and not o.validation_only;
  return jsonb_build_object('completed',pickups,'reviewCount',ratings,'average',round(average,1),'established',pickups>=10,'wellReviewed',ratings>=5 and average>=4.5);
end $$;

create or replace function public.hb_can_read_photo(object_name text) returns boolean language sql stable security definer set search_path='' as $$
  select auth.uid() is not null and (
    split_part(object_name,'/',1)=auth.uid()::text or private.is_admin(auth.uid()) or exists(
      select 1 from private.listings l join private.profiles p on p.id=auth.uid()
      where l.photo=object_name and l.published and not l.moderated and l.hostel_id=p.hostel_id and p.deleted_at is null and private.hostel_is_active(p.hostel_id)
    ))
$$;

create or replace function public.hb_can_upload_photo(object_name text) returns boolean language sql stable security definer set search_path='' as $$
  select split_part(object_name,'/',1)=auth.uid()::text and exists(select 1 from private.profiles where id=auth.uid() and onboarded and not suspended and deleted_at is null and private.hostel_is_active(hostel_id))
$$;

create or replace function public.hb_snapshot() returns jsonb language plpgsql security definer set search_path='' as $$
declare me private.profiles; admin boolean; result jsonb; begin
  perform private.assert(auth.uid() is not null,'Sign in to continue.');
  select * into me from private.profiles where id=auth.uid() and deleted_at is null;
  perform private.assert(me.id is not null,'Finish signing in first.');
  admin:=private.is_admin(me.id);
  select jsonb_build_object(
    'version',1,'currentUserId',me.id,'onboarded',me.onboarded,'serverNow',private.millis(now()),
    'preferences',jsonb_build_object('orderAlerts',me.order_alerts,'chatAlerts',me.chat_alerts,'listingAlerts',me.listing_alerts),
    'hostels',private.hostel_directory(me.id),
    'people',(select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'hostelId',coalesce(p.hostel_id,''),'room',case when p.id=me.id or admin or p.hostel_id=me.hostel_id then p.room else '' end,'open',p.open,'suspended',p.suspended,'admin',private.is_admin(p.id),'payment',p.payment,'sharePhone',p.share_phone,'phone',case when p.id=me.id or (p.share_phone and p.hostel_id=me.hostel_id) then coalesce(c.phone,'') else '' end)),'[]') from private.profiles p left join private.contacts c on c.user_id=p.id where p.id=me.id or admin or p.hostel_id=me.hostel_id or exists(select 1 from private.orders o where (o.buyer_id=me.id and o.seller_id=p.id) or (o.seller_id=me.id and o.buyer_id=p.id)) or exists(select 1 from private.reviews r join private.profiles s on s.id=r.seller_id where r.buyer_id=p.id and s.hostel_id=me.hostel_id)),
    'listings',(select coalesce(jsonb_agg(jsonb_build_object('id',l.id,'sellerId',l.seller_id,'hostelId',l.hostel_id,'name',l.name,'description',l.description,'category',l.category,'price',l.price,'stock',l.stock,'photo',l.photo,'published',l.published and not l.moderated) order by l.created_at desc),'[]') from private.listings l where admin or l.seller_id=me.id or (private.hostel_is_active(me.hostel_id) and l.hostel_id=me.hostel_id and l.published and not l.moderated)),
    'orders',(select coalesce(jsonb_agg(jsonb_build_object('id',o.id,'buyerId',o.buyer_id,'sellerId',o.seller_id,'hostelId',o.hostel_id,'room',o.room,'payment',o.payment,'status',o.status,'createdAt',private.millis(o.created_at),'acceptedAt',private.millis(o.accepted_at),'deadline',private.millis(o.deadline),'reason',o.reason,'lines',(select jsonb_agg(jsonb_build_object('listingId',listing_id,'name',name,'price',price,'quantity',quantity)) from private.order_lines where order_id=o.id)) order by o.created_at desc),'[]') from private.orders o where o.buyer_id=me.id or o.seller_id=me.id or admin),
    'reviews',(select coalesce(jsonb_agg(jsonb_build_object('orderId',r.order_id,'buyerId',r.buyer_id,'sellerId',r.seller_id,'stars',r.stars,'text',r.body)),'[]') from private.reviews r join private.profiles p on p.id=r.seller_id where not r.hidden and (admin or p.hostel_id=me.hostel_id or r.buyer_id=me.id)),
    'messages',(select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'orderId',m.order_id,'senderId',m.sender_id,'text',m.body,'createdAt',private.millis(m.created_at)) order by m.created_at),'[]') from private.messages m join private.orders o on o.id=m.order_id where o.buyer_id=me.id or o.seller_id=me.id),
    'reports',(select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'reporterId',r.reporter_id,'listingId',r.listing_id,'reason',r.reason,'resolved',r.resolved) order by r.created_at desc),'[]') from private.reports r where r.reporter_id=me.id or admin),
    'follows',(select coalesce(jsonb_agg(buyer_id::text||':'||seller_id::text),'[]') from private.follows where buyer_id=me.id),
    'notifications',(select coalesce(jsonb_agg(jsonb_build_object('id',n.id,'title',n.title,'body',n.body,'data',n.data,'read',n.read,'createdAt',private.millis(n.created_at)) order by n.created_at desc),'[]') from (select * from private.notifications where user_id=me.id order by created_at desc limit 100) n)
  ) into result;
  return result;
end $$;

create or replace function public.hb_snapshot_v2() returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb; hid text; begin
  result:=public.hb_snapshot_phase2();
  select p.hostel_id into hid from private.profiles p where p.id=auth.uid();
  return result||jsonb_build_object('hostels',private.hostel_directory(auth.uid()),
    'favorites',case when private.hostel_is_active(hid) then result->'favorites' else '[]'::jsonb end,
    'reviewedOrderIds',(select coalesce(jsonb_agg(order_id),'[]') from private.reviews where buyer_id=auth.uid()));
end $$;

notify pgrst,'reload schema';
commit;
