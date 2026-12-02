begin;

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
commit;
