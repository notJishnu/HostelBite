-- Initial HostelBite schema. Run once on the empty project.
begin;

-- 202612010001_core.sql


create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table private.hostels (
  id text primary key, name text not null check (length(name) between 2 and 60),
  active boolean not null default true
);
create unique index hostels_name_unique on private.hostels(lower(name));
create table private.profiles (
  id uuid primary key, name text not null default '', hostel_id text references private.hostels,
  room text not null default '', open boolean not null default false,
  suspended boolean not null default false, payment text not null default 'Cash & UPI'
    check (payment in ('Cash','UPI','Cash & UPI')),
  share_phone boolean not null default false, onboarded boolean not null default false,
  order_alerts boolean not null default true, chat_alerts boolean not null default true,
  listing_alerts boolean not null default true, deleted_at timestamptz,
  created_at timestamptz not null default now()
);
create table private.contacts (user_id uuid primary key references private.profiles, phone text not null default '');
create table private.admin_members (user_id uuid primary key references private.profiles);
create table private.admin_invites (email text primary key check(email = lower(email)), created_at timestamptz not null default now());
create table private.listings (
  id text primary key, seller_id uuid not null references private.profiles,
  hostel_id text not null references private.hostels,
  name text not null check(length(name) between 2 and 80), description text not null default '' check(length(description)<=300),
  category text not null check(category in ('Snacks','Drinks','Instant food','Sweet treats')),
  price integer not null check(price between 1 and 100000), stock integer not null check(stock >= 0),
  photo text not null, published boolean not null default true, moderated boolean not null default false,
  created_at timestamptz not null default now()
);
create index listings_feed on private.listings(hostel_id,created_at desc) where published;
create table private.orders (
  id text primary key, buyer_id uuid not null references private.profiles, seller_id uuid not null references private.profiles,
  hostel_id text not null references private.hostels, room text not null, payment text not null,
  status text not null check(status in ('pending','accepted','completed','cancelled','expired')),
  created_at timestamptz not null default now(), accepted_at timestamptz, deadline timestamptz not null,
  reason text, check(buyer_id<>seller_id)
);
create index orders_buyer on private.orders(buyer_id,created_at desc);
create index orders_seller on private.orders(seller_id,created_at desc);
create index orders_expiry on private.orders(deadline) where status in ('pending','accepted');
create table private.order_lines (
  order_id text not null references private.orders, listing_id text not null references private.listings,
  name text not null, price integer not null check(price>0), quantity integer not null check(quantity between 1 and 999),
  primary key(order_id,listing_id)
);
create table private.reviews (
  order_id text primary key references private.orders, buyer_id uuid not null references private.profiles,
  seller_id uuid not null references private.profiles, stars integer not null check(stars between 1 and 5),
  body text not null default '' check(length(body)<=500), hidden boolean not null default false,
  created_at timestamptz not null default now()
);
create table private.messages (
  id text primary key, order_id text not null references private.orders, sender_id uuid not null references private.profiles,
  body text not null check(length(body) between 1 and 1000), created_at timestamptz not null default now()
);
create index messages_order on private.messages(order_id,created_at);
create table private.follows (
  buyer_id uuid not null references private.profiles, seller_id uuid not null references private.profiles,
  primary key(buyer_id,seller_id), check(buyer_id<>seller_id)
);
create table private.reports (
  id text primary key, reporter_id uuid not null references private.profiles, listing_id text not null references private.listings,
  reason text not null check(length(reason) between 3 and 500), resolved boolean not null default false,
  created_at timestamptz not null default now()
);
create table private.device_tokens (
  token text primary key, user_id uuid not null references private.profiles, updated_at timestamptz not null default now()
);
create table private.notifications (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references private.profiles,
  title text not null, body text not null, data jsonb not null default '{}', category text not null,
  read boolean not null default false, created_at timestamptz not null default now()
);
create index notifications_user on private.notifications(user_id,created_at desc);
create table private.push_queue (
  id bigint generated always as identity primary key, notification_id uuid not null references private.notifications,
  token text not null, attempts integer not null default 0, available_at timestamptz not null default now(),
  lease_id uuid, lease_until timestamptz, ticket_id text, receipt_checked boolean not null default false,
  sent_at timestamptz, last_error text, unique(notification_id,token)
);
create table private.audit_events (
  id bigint generated always as identity primary key, actor_id uuid, action text not null,
  target text, created_at timestamptz not null default now()
);
create table private.command_receipts (
  actor_id uuid not null, id uuid not null, command jsonb not null, created_at timestamptz not null default now(),
  primary key(actor_id,id)
);
create index command_rate on private.command_receipts(actor_id,created_at);

-- Deliberately no direct student table grants. All reads/writes cross audited RPCs.
do $$ declare t record; begin
  for t in select tablename from pg_tables where schemaname='private' loop
    execute format('alter table private.%I enable row level security',t.tablename);
  end loop;
end $$;
revoke all on all tables in schema private from public, anon, authenticated;
revoke all on all sequences in schema private from public, anon, authenticated;

create function private.is_admin(who uuid) returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from private.admin_members where user_id=who)
$$;
create function private.assert(ok boolean, message text) returns void language plpgsql set search_path='' as $$
begin if ok is not true then raise exception using message=message,errcode='P0001'; end if; end $$;
create function private.lock_market() returns void language sql set search_path='' as $$
  select pg_advisory_xact_lock(721344901)
$$;
create function private.millis(value timestamptz) returns bigint language sql immutable set search_path='' as $$
  select (extract(epoch from value)*1000)::bigint
$$;
create function private.notify(who uuid, heading text, message text, kind text, payload jsonb default '{}')
returns void language plpgsql security definer set search_path='' as $$
declare nid uuid; allowed boolean; begin
  select case kind when 'order' then order_alerts when 'chat' then chat_alerts else listing_alerts end
    into allowed from private.profiles where id=who and deleted_at is null;
  if allowed is null then return; end if;
  insert into private.notifications(user_id,title,body,category,data) values(who,heading,message,kind,payload) returning id into nid;
  if allowed then
    insert into private.push_queue(notification_id,token) select nid,token from private.device_tokens where user_id=who;
  end if;
end $$;
create function private.cancel_order(oid text, why text) returns void language plpgsql security definer set search_path='' as $$
declare o private.orders; begin
  select * into o from private.orders where id=oid for update;
  if o.status not in ('pending','accepted') then return; end if;
  if o.status='accepted' then
    update private.listings l set stock=l.stock+ol.quantity from private.order_lines ol where ol.order_id=oid and ol.listing_id=l.id;
  end if;
  update private.orders set status=case when o.status='pending' and o.deadline<=now() then 'expired' else 'cancelled' end,reason=why where id=oid;
  perform private.notify(o.buyer_id,'Order cancelled',why,'order',jsonb_build_object('orderId',oid));
  perform private.notify(o.seller_id,'Order cancelled',why,'order',jsonb_build_object('orderId',oid));
end $$;
create function public.hb_expire_orders() returns integer language plpgsql security definer set search_path='' as $$
declare o record; count_expired integer:=0; begin
  perform private.lock_market();
  for o in select id,status from private.orders where status in ('pending','accepted') and deadline<=now() order by deadline limit 500 loop
    perform private.cancel_order(o.id,case when o.status='pending' then 'Seller did not respond within 15 minutes.' else 'The 30-minute pickup window ended.' end);
    count_expired:=count_expired+1;
  end loop;
  return count_expired;
end $$;

create function public.hb_bootstrap() returns void language plpgsql security definer set search_path='' as $$
declare who uuid:=auth.uid(); email_address text; display_name text; begin
  perform private.assert(who is not null,'Sign in to continue.');
  perform private.assert(exists(select 1 from auth.identities where user_id=who and provider='google'),'Sign in with Google to use HostelBite.');
  perform private.lock_market();
  select lower(email),left(coalesce(raw_user_meta_data->>'full_name','Student'),60) into email_address,display_name from auth.users where id=who and email_confirmed_at is not null;
  perform private.assert(email_address is not null,'A verified Google email is required.');
  insert into private.profiles(id,name) values(who,display_name) on conflict(id) do nothing;
  perform private.assert(not exists(select 1 from private.profiles where id=who and deleted_at is not null),'This account is being deleted.');
  insert into private.contacts(user_id) values(who) on conflict do nothing;
  if exists(select 1 from private.admin_invites where email=email_address) then
    insert into private.admin_members(user_id) values(who) on conflict do nothing;
  end if;
end $$;

-- A purpose-built snapshot: private contact numbers, other users' messages and orders never leak.
create function public.hb_snapshot() returns jsonb language plpgsql security definer set search_path='' as $$
declare me private.profiles; admin boolean; result jsonb; begin
  perform private.assert(auth.uid() is not null,'Sign in to continue.');
  select * into me from private.profiles where id=auth.uid() and deleted_at is null;
  perform private.assert(me.id is not null,'Finish signing in first.');
  admin:=private.is_admin(me.id);
  select jsonb_build_object(
    'version',1,'currentUserId',me.id,'onboarded',me.onboarded,'serverNow',private.millis(now()),
    'preferences',jsonb_build_object('orderAlerts',me.order_alerts,'chatAlerts',me.chat_alerts,'listingAlerts',me.listing_alerts),
    'hostels',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'active',active) order by name),'[]') from private.hostels where active or admin),
    'people',(select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'hostelId',coalesce(p.hostel_id,''),'room',case when p.id=me.id or admin or p.hostel_id=me.hostel_id then p.room else '' end,'open',p.open,'suspended',p.suspended,'admin',private.is_admin(p.id),'payment',p.payment,'sharePhone',p.share_phone,'phone',case when p.id=me.id or (p.share_phone and p.hostel_id=me.hostel_id) then coalesce(c.phone,'') else '' end)),'[]') from private.profiles p left join private.contacts c on c.user_id=p.id where p.id=me.id or admin or p.hostel_id=me.hostel_id or exists(select 1 from private.orders o where (o.buyer_id=me.id and o.seller_id=p.id) or (o.seller_id=me.id and o.buyer_id=p.id)) or exists(select 1 from private.reviews r join private.profiles s on s.id=r.seller_id where r.buyer_id=p.id and s.hostel_id=me.hostel_id)),
    'listings',(select coalesce(jsonb_agg(jsonb_build_object('id',l.id,'sellerId',l.seller_id,'hostelId',l.hostel_id,'name',l.name,'description',l.description,'category',l.category,'price',l.price,'stock',l.stock,'photo',l.photo,'published',l.published and not l.moderated) order by l.created_at desc),'[]') from private.listings l where admin or l.seller_id=me.id or (l.hostel_id=me.hostel_id and l.published and not l.moderated)),
    'orders',(select coalesce(jsonb_agg(jsonb_build_object('id',o.id,'buyerId',o.buyer_id,'sellerId',o.seller_id,'hostelId',o.hostel_id,'room',o.room,'payment',o.payment,'status',o.status,'createdAt',private.millis(o.created_at),'acceptedAt',private.millis(o.accepted_at),'deadline',private.millis(o.deadline),'reason',o.reason,'lines',(select jsonb_agg(jsonb_build_object('listingId',listing_id,'name',name,'price',price,'quantity',quantity)) from private.order_lines where order_id=o.id)) order by o.created_at desc),'[]') from private.orders o where o.buyer_id=me.id or o.seller_id=me.id or admin),
    'reviews',(select coalesce(jsonb_agg(jsonb_build_object('orderId',r.order_id,'buyerId',r.buyer_id,'sellerId',r.seller_id,'stars',r.stars,'text',r.body)),'[]') from private.reviews r join private.profiles p on p.id=r.seller_id where not r.hidden and (admin or p.hostel_id=me.hostel_id or r.buyer_id=me.id)),
    'messages',(select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'orderId',m.order_id,'senderId',m.sender_id,'text',m.body,'createdAt',private.millis(m.created_at)) order by m.created_at),'[]') from private.messages m join private.orders o on o.id=m.order_id where o.buyer_id=me.id or o.seller_id=me.id),
    'reports',(select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'reporterId',r.reporter_id,'listingId',r.listing_id,'reason',r.reason,'resolved',r.resolved) order by r.created_at desc),'[]') from private.reports r where r.reporter_id=me.id or admin),
    'follows',(select coalesce(jsonb_agg(buyer_id::text||':'||seller_id::text),'[]') from private.follows where buyer_id=me.id),
    'notifications',(select coalesce(jsonb_agg(jsonb_build_object('id',n.id,'title',n.title,'body',n.body,'data',n.data,'read',n.read,'createdAt',private.millis(n.created_at)) order by n.created_at desc),'[]') from (select * from private.notifications where user_id=me.id order by created_at desc limit 100) n)
  ) into result;
  return result;
end $$;

revoke all on all functions in schema private from public,anon,authenticated;
revoke all on function public.hb_expire_orders() from public,anon,authenticated;
revoke all on function public.hb_bootstrap(),public.hb_snapshot() from public,anon;
grant execute on function public.hb_bootstrap(),public.hb_snapshot() to authenticated;
grant execute on function public.hb_expire_orders() to service_role;


-- 202612010002_commands.sql

create function private.apply_command(who uuid,c jsonb) returns void language plpgsql security definer set search_path='' as $$
declare
  me private.profiles; seller private.profiles; o private.orders; l private.listings;
  item jsonb; value jsonb; sid uuid; oid text; lid text; qty integer; amount integer;
  is_new boolean; admin boolean; follower record;
begin
  select * into me from private.profiles where id=who and deleted_at is null;
  perform private.assert(me.id is not null,'Finish signing in first.');
  admin:=private.is_admin(who);
  perform private.assert(me.onboarded or c->>'type' in ('profile','hostel','adminInvite','preferences','device','readNotifications'),'Choose your hostel and room first.');
  case c->>'type'
  when 'profile' then
    perform private.assert(length(trim(c->>'name')) between 2 and 60,'Enter a name between 2 and 60 characters.');
    perform private.assert(length(trim(c->>'room')) between 1 and 30,'Enter a room number (up to 30 characters).');
    perform private.assert(exists(select 1 from private.hostels where id=c->>'hostelId' and active),'Choose an available hostel.');
    perform private.assert(c->>'payment' in ('Cash','UPI','Cash & UPI'),'Choose a payment method.');
    perform private.assert(length(coalesce(c->>'phone',''))<=16,'Phone number is too long.');
    perform private.assert(not coalesce((c->>'sharePhone')::boolean,false) or c->>'phone' ~ '^\+[1-9][0-9]{9,14}$','Use an international phone number, starting with + and country code.');
    if me.hostel_id is distinct from c->>'hostelId' then
      perform private.assert(not exists(select 1 from private.orders where (buyer_id=who or seller_id=who) and status in ('pending','accepted')),'Complete or cancel active orders before changing hostels.');
      update private.listings set published=false where seller_id=who;
      update private.profiles set open=false where id=who;
      delete from private.follows where buyer_id=who or seller_id=who;
    end if;
    update private.profiles set name=trim(c->>'name'),room=trim(c->>'room'),hostel_id=c->>'hostelId',payment=c->>'payment',share_phone=coalesce((c->>'sharePhone')::boolean,false),onboarded=true where id=who;
    insert into private.contacts(user_id,phone) values(who,coalesce(c->>'phone','')) on conflict(user_id) do update set phone=excluded.phone;
  when 'availability' then
    perform private.assert(not me.suspended or not (c->>'open')::boolean,'Your selling privileges are suspended.');
    update private.profiles set open=(c->>'open')::boolean where id=who;
  when 'listing' then
    perform private.assert(not me.suspended,'Your selling privileges are suspended.');
    value:=c->'listing'; lid:=value->>'id';
    perform private.assert(length(lid) between 8 and 80,'Invalid listing identifier.');
    perform private.assert((value->>'sellerId')::uuid=who and value->>'hostelId'=me.hostel_id,'You can only list food in your own hostel.');
    select * into l from private.listings where id=lid for update; is_new:=not found;
    perform private.assert(is_new or (l.seller_id=who and not l.moderated),'This listing cannot be edited. Contact an admin if it was removed.');
    perform private.assert(length(trim(value->>'name')) between 2 and 80,'Enter a product name between 2 and 80 characters.');
    perform private.assert((value->>'stock')::integer between 0 and 999,'Stock must be a whole number between 0 and 999.');
    perform private.assert((value->>'price')::integer between 1 and 100000,'Price must be between ₹0.01 and ₹1,000.');
    perform private.assert(value->>'category' in ('Snacks','Drinks','Instant food','Sweet treats'),'Choose a food category.');
    perform private.assert(length(coalesce(value->>'description',''))<=300,'Keep descriptions under 300 characters.');
    perform private.assert(value->>'photo' like who::text||'/%','Upload a product photo from your account.');
    perform private.assert(exists(select 1 from storage.objects where bucket_id='listing-photos' and name=value->>'photo'),'Upload your photo before publishing.');
    if is_new then
      perform private.assert((select count(*) from private.listings where seller_id=who and published)<100,'You can publish up to 100 products.');
      insert into private.listings(id,seller_id,hostel_id,name,description,category,price,stock,photo)
      values(lid,who,me.hostel_id,trim(value->>'name'),coalesce(value->>'description',''),value->>'category',(value->>'price')::integer,(value->>'stock')::integer,value->>'photo');
      for follower in select f.buyer_id from private.follows f join private.profiles p on p.id=f.buyer_id where f.seller_id=who and p.hostel_id=me.hostel_id and p.deleted_at is null loop
        perform private.notify(follower.buyer_id,me.name||' added food',value->>'name','listing',jsonb_build_object('listingId',lid));
      end loop;
    else
      update private.listings set hostel_id=me.hostel_id,name=trim(value->>'name'),description=coalesce(value->>'description',''),category=value->>'category',price=(value->>'price')::integer,stock=(value->>'stock')::integer,photo=value->>'photo',published=coalesce((value->>'published')::boolean,true) where id=lid;
    end if;
  when 'stock' then
    perform private.assert(not me.suspended,'Your selling privileges are suspended.');
    perform private.assert((c->>'stock')::integer between 0 and 999,'Stock must be between 0 and 999.');
    update private.listings set stock=(c->>'stock')::integer where id=c->>'listingId' and seller_id=who and not moderated;
    perform private.assert(found,'You can only update your own available listing.');
  when 'request' then
    oid:=c->>'id';
    perform private.assert(length(oid) between 8 and 80,'Invalid order identifier.');
    perform private.assert(jsonb_typeof(c->'items')='array' and jsonb_array_length(c->'items') between 1 and 50,'An order must contain 1 to 50 products.');
    perform private.assert((select count(*)=count(distinct x->>'listingId') from jsonb_array_elements(c->'items') x),'Duplicate products are not allowed.');
    perform private.assert(not exists(select 1 from private.orders where id=oid),'That order already exists.');
    perform private.assert((select count(*) from private.orders where buyer_id=who and status in ('pending','accepted'))<10,'You can have up to 10 active orders.');
    select * into l from private.listings where id=c->'items'->0->>'listingId';
    select * into seller from private.profiles where id=l.seller_id;
    perform private.assert(seller.id is not null and seller.id<>who,'Choose food from another seller.');
    perform private.assert(seller.hostel_id=me.hostel_id,'You can only buy in your hostel.');
    perform private.assert(seller.open and not seller.suspended and seller.deleted_at is null,'This seller is not accepting requests.');
    for item in select * from jsonb_array_elements(c->'items') loop
      select * into l from private.listings where id=item->>'listingId' for update;
      qty:=(item->>'quantity')::integer;
      perform private.assert(l.id is not null and l.seller_id=seller.id and l.hostel_id=me.hostel_id and l.published and not l.moderated,'Every item must be available from the same seller in your hostel.');
      perform private.assert(qty between 1 and 999 and qty<=l.stock,'The requested stock is no longer available.');
      perform private.assert((item->>'expectedPrice')::integer=l.price,'A price has changed. Refresh your bag before ordering.');
    end loop;
    insert into private.orders(id,buyer_id,seller_id,hostel_id,room,payment,status,deadline) values(oid,who,seller.id,me.hostel_id,seller.room,seller.payment,'pending',now()+interval '15 minutes');
    insert into private.order_lines(order_id,listing_id,name,price,quantity)
      select oid,product.id,product.name,product.price,(x->>'quantity')::integer from jsonb_array_elements(c->'items') x join private.listings product on product.id=x->>'listingId';
    perform private.notify(seller.id,'New food request',me.name||' requested your food. Respond within 15 minutes.','order',jsonb_build_object('orderId',oid));
  when 'accept','complete','cancel' then
    oid:=c->>'orderId'; select * into o from private.orders where id=oid for update;
    perform private.assert(o.id is not null and (o.buyer_id=who or o.seller_id=who or admin),'Order not found.');
    perform private.assert(o.status in ('pending','accepted') and o.deadline>now(),'This order is no longer active.');
    if c->>'type'='cancel' then
      perform private.assert(length(trim(c->>'reason')) between 3 and 300,'Give a cancellation reason of 3 to 300 characters.');
      perform private.cancel_order(oid,trim(c->>'reason'));
      if admin and who not in (o.buyer_id,o.seller_id) then insert into private.audit_events(actor_id,action,target) values(who,'cancel_order',oid); end if;
    elsif c->>'type'='accept' then
      perform private.assert(o.seller_id=who and not me.suspended and o.status='pending','Only the active seller can accept a pending order.');
      perform private.assert(not exists(select 1 from private.order_lines ol join private.listings li on li.id=ol.listing_id where ol.order_id=oid and (li.stock<ol.quantity or not li.published or li.moderated)),'An item is unavailable. Decline this request so the buyer can reorder.');
      update private.listings li set stock=li.stock-ol.quantity from private.order_lines ol where ol.order_id=oid and ol.listing_id=li.id;
      update private.orders set status='accepted',accepted_at=now(),deadline=now()+interval '30 minutes' where id=oid;
      perform private.notify(o.buyer_id,'Your order is accepted','Collect from Room '||o.room||' within 30 minutes.','order',jsonb_build_object('orderId',oid));
    else
      perform private.assert(o.seller_id=who and o.status='accepted','Only the seller can record pickup for an accepted order.');
      update private.orders set status='completed' where id=oid;
      perform private.notify(o.buyer_id,'Pickup complete','Thanks for buying nearby. You can now rate your seller.','order',jsonb_build_object('orderId',oid));
    end if;
  when 'follow' then
    sid:=(c->>'sellerId')::uuid;
    perform private.assert(sid<>who and exists(select 1 from private.profiles where id=sid and hostel_id=me.hostel_id and deleted_at is null),'Follow a seller in your hostel.');
    delete from private.follows where buyer_id=who and seller_id=sid;
    if not found then insert into private.follows values(who,sid); end if;
  when 'review' then
    select * into o from private.orders where id=c->>'orderId';
    perform private.assert(o.buyer_id=who and o.status='completed','Only the buyer can review a completed pickup.');
    perform private.assert(not exists(select 1 from private.reviews where order_id=o.id),'You already reviewed this order.');
    perform private.assert((c->>'stars')::integer between 1 and 5 and length(coalesce(c->>'text',''))<=500,'Choose 1 to 5 stars and keep the review under 500 characters.');
    insert into private.reviews(order_id,buyer_id,seller_id,stars,body) values(o.id,who,o.seller_id,(c->>'stars')::integer,trim(coalesce(c->>'text','')));
  when 'message' then
    select * into o from private.orders where id=c->>'orderId';
    perform private.assert(who in (o.buyer_id,o.seller_id),'This conversation belongs to the order participants.');
    perform private.assert(length(trim(c->>'text')) between 1 and 1000,'Write a message of 1 to 1,000 characters.');
    insert into private.messages(id,order_id,sender_id,body) values(c->>'id',o.id,who,trim(c->>'text'));
    perform private.notify(case when o.buyer_id=who then o.seller_id else o.buyer_id end,'New order message',me.name||' sent you a message.','chat',jsonb_build_object('orderId',o.id));
  when 'report' then
    perform private.assert(exists(select 1 from private.listings where id=c->>'listingId' and hostel_id=me.hostel_id),'Listing not found in your hostel.');
    perform private.assert(length(trim(c->>'reason')) between 3 and 500,'Describe the issue in 3 to 500 characters.');
    insert into private.reports(id,reporter_id,listing_id,reason) values(c->>'id',who,c->>'listingId',trim(c->>'reason'));
  when 'hostel' then
    perform private.assert(admin,'Administrator access is required.');
    perform private.assert(length(trim(c->>'name')) between 2 and 60,'Enter a hostel name between 2 and 60 characters.');
    insert into private.hostels(id,name) values(c->>'id',trim(c->>'name'));
    insert into private.audit_events(actor_id,action,target) values(who,'add_hostel',c->>'id');
  when 'suspend' then
    perform private.assert(admin,'Administrator access is required.'); sid:=(c->>'sellerId')::uuid;
    perform private.assert(exists(select 1 from private.profiles where id=sid and deleted_at is null),'Seller not found.');
    update private.profiles set suspended=(c->>'suspended')::boolean,open=case when (c->>'suspended')::boolean then false else open end where id=sid;
    if (c->>'suspended')::boolean then
      for o in select * from private.orders where seller_id=sid and status='pending' loop perform private.cancel_order(o.id,'Seller is no longer accepting requests.'); end loop;
    end if;
    insert into private.audit_events(actor_id,action,target) values(who,case when (c->>'suspended')::boolean then 'suspend_seller' else 'restore_seller' end,sid::text);
  when 'resolve' then
    perform private.assert(admin,'Administrator access is required.');
    update private.reports set resolved=true where id=c->>'reportId';
    perform private.assert(found,'Report not found.');
    insert into private.audit_events(actor_id,action,target) values(who,'resolve_report',c->>'reportId');
  when 'moderateListing' then
    perform private.assert(admin,'Administrator access is required.');
    update private.listings set moderated=(c->>'hidden')::boolean where id=c->>'listingId';
    perform private.assert(found,'Listing not found.');
    insert into private.audit_events(actor_id,action,target) values(who,'moderate_listing',c->>'listingId');
  when 'moderateReview' then
    perform private.assert(admin,'Administrator access is required.');
    update private.reviews set hidden=true where order_id=c->>'orderId';
    perform private.assert(found,'Review not found.');
    insert into private.audit_events(actor_id,action,target) values(who,'hide_review',c->>'orderId');
  when 'adminInvite' then
    perform private.assert(admin,'Administrator access is required.');
    perform private.assert(length(c->>'email')<=254 and c->>'email' ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$','Enter a valid Google email.');
    insert into private.admin_invites(email) values(lower(trim(c->>'email'))) on conflict do nothing;
    insert into private.audit_events(actor_id,action,target) values(who,'invite_admin',lower(trim(c->>'email')));
  when 'preferences' then
    update private.profiles set order_alerts=(c->>'orderAlerts')::boolean,chat_alerts=(c->>'chatAlerts')::boolean,listing_alerts=(c->>'listingAlerts')::boolean where id=who;
  when 'device' then
    perform private.assert(c->>'token' ~ '^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_-]+\]$','Invalid notification token.');
    if coalesce((c->>'remove')::boolean,false) then delete from private.device_tokens where token=c->>'token' and user_id=who;
    else insert into private.device_tokens(token,user_id) values(c->>'token',who) on conflict(token) do update set user_id=who,updated_at=now(); end if;
  when 'readNotifications' then update private.notifications set read=true where user_id=who;
  else raise exception 'Unsupported operation.';
  end case;
end $$;

create function public.hb_command(command jsonb,request_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare who uuid:=auth.uid(); saved jsonb; begin
  perform private.assert(who is not null,'Sign in to continue.');
  perform private.assert(request_id is not null and octet_length(command::text)<=20000,'Invalid request.');
  perform private.lock_market();
  perform public.hb_expire_orders();
  begin
    select r.command into saved from private.command_receipts r where r.actor_id=who and r.id=request_id;
    if found then
      perform private.assert(saved=command,'The retry identifier belongs to a different request.');
      return jsonb_build_object('ok',true,'state',public.hb_snapshot());
    end if;
    perform private.assert((select count(*) from private.command_receipts where actor_id=who and created_at>now()-interval '1 minute')<60,'Too many actions. Please wait a minute and try again.');
    perform private.apply_command(who,command);
    insert into private.command_receipts(actor_id,id,command) values(who,request_id,command);
    return jsonb_build_object('ok',true,'state',public.hb_snapshot());
  exception when others then
    return jsonb_build_object('ok',false,'error',case when sqlstate='P0001' then sqlerrm when sqlstate='23505' then 'That record already exists. Refresh and try again.' else 'Invalid request. Check the fields and try again.' end);
  end;
end $$;

revoke all on function private.apply_command(uuid,jsonb) from public,anon,authenticated;
revoke all on function public.hb_command(jsonb,uuid) from public,anon;
grant execute on function public.hb_command(jsonb,uuid) to authenticated;


-- 202612010003_operations.sql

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


-- 202612010004_schedule.sql

create extension if not exists pg_cron;
select cron.schedule('hostelbite-expiry','* * * * *','select public.hb_expire_orders()');
-- Retain idempotency receipts long enough for mobile retries, bound metadata growth.
select cron.schedule('hostelbite-maintenance','15 3 * * *',$job$
  delete from private.command_receipts where created_at<now()-interval '30 days';
  delete from private.push_queue q where not exists(select 1 from private.device_tokens d join private.notifications n on n.user_id=d.user_id where n.id=q.notification_id and d.token=q.token);
  delete from private.push_queue where (sent_at<now()-interval '7 days' and receipt_checked) or (attempts>=5 and available_at<now()-interval '7 days');
  delete from private.notifications where created_at<now()-interval '90 days' and id not in(select notification_id from private.push_queue);
$job$);


-- 202612010005_realtime.sql

create table public.hb_changes(hostel_id text primary key references private.hostels,revision bigint not null default 0);
alter table public.hb_changes enable row level security;
revoke all on public.hb_changes from public,anon,authenticated;
grant select on public.hb_changes to authenticated;
create function public.hb_can_watch_hostel(hid text) returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from private.profiles where id=auth.uid() and hostel_id=hid and deleted_at is null)
$$;
revoke all on function public.hb_can_watch_hostel(text) from public,anon;
grant execute on function public.hb_can_watch_hostel(text) to authenticated;
create policy hb_changes_read on public.hb_changes for select to authenticated using(public.hb_can_watch_hostel(hostel_id));
create function private.signal_change() returns trigger language plpgsql security definer set search_path='' as $$
declare hid text; target_user uuid; begin
  if tg_table_name in ('orders','listings','profiles') then hid:=coalesce(new.hostel_id,old.hostel_id);
  elsif tg_table_name='hostels' then hid:=new.id;
  elsif tg_table_name='messages' then select hostel_id into hid from private.orders where id=new.order_id;
  elsif tg_table_name='notifications' then select hostel_id into hid from private.profiles where id=new.user_id;
  elsif tg_table_name='reviews' then select hostel_id into hid from private.profiles where id=new.seller_id;
  end if;
  if hid is not null then insert into public.hb_changes(hostel_id,revision) values(hid,1) on conflict(hostel_id) do update set revision=public.hb_changes.revision+1; end if;
  if tg_table_name='profiles' then
    if old.hostel_id is distinct from new.hostel_id and old.hostel_id is not null then
      insert into public.hb_changes(hostel_id,revision) values(old.hostel_id,1) on conflict(hostel_id) do update set revision=public.hb_changes.revision+1;
    end if;
  end if;
  return new;
end $$;
revoke all on function private.signal_change() from public,anon,authenticated;
create trigger hb_hostel_change after insert or update on private.hostels for each row execute function private.signal_change();
create trigger hb_profile_change after insert or update on private.profiles for each row execute function private.signal_change();
create trigger hb_listing_change after insert or update on private.listings for each row execute function private.signal_change();
create trigger hb_order_change after insert or update on private.orders for each row execute function private.signal_change();
create trigger hb_message_change after insert on private.messages for each row execute function private.signal_change();
create trigger hb_notification_change after insert on private.notifications for each row execute function private.signal_change();
create trigger hb_review_change after insert or update on private.reviews for each row execute function private.signal_change();
alter publication supabase_realtime add table public.hb_changes;


commit;
