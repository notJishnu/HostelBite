begin;
-- Correct order timing without replacing the Phase 2/4 authorization wrappers.
-- Both command RPC versions still serialize, expire orders, and deduplicate
-- receipts before reaching apply_command_phase1. No rows or API shapes change.
-- now()/statement_timestamp() predate lock waits; capture clock_timestamp()
-- after acquiring the order/inventory locks used by each decision instead.
create or replace function private.apply_command_phase1(who uuid,c jsonb) returns void language plpgsql security definer set search_path='' as $$
declare
  me private.profiles; seller private.profiles; o private.orders; l private.listings;
  item jsonb; value jsonb; sid uuid; oid text; lid text; qty integer; amount integer;
  is_new boolean; admin boolean; follower record; decision_at timestamptz;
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
    decision_at:=clock_timestamp();
    insert into private.orders(id,buyer_id,seller_id,hostel_id,room,payment,status,created_at,deadline) values(oid,who,seller.id,me.hostel_id,seller.room,seller.payment,'pending',decision_at,decision_at+interval '15 minutes');
    insert into private.order_lines(order_id,listing_id,name,price,quantity)
      select oid,product.id,product.name,product.price,(x->>'quantity')::integer from jsonb_array_elements(c->'items') x join private.listings product on product.id=x->>'listingId';
    perform private.notify(seller.id,'New food request',me.name||' requested your food. Respond within 15 minutes.','order',jsonb_build_object('orderId',oid));
  when 'accept','complete','cancel' then
    oid:=c->>'orderId'; select * into o from private.orders where id=oid for update;
    perform private.assert(o.id is not null and (o.buyer_id=who or o.seller_id=who or admin),'Order not found.');
    -- The transaction can predate a marketplace or order-row lock wait.
    decision_at:=clock_timestamp();
    perform private.assert(o.status in ('pending','accepted') and o.deadline>decision_at,'This order is no longer active.');
    if c->>'type'='cancel' then
      perform private.assert(length(trim(c->>'reason')) between 3 and 300,'Give a cancellation reason of 3 to 300 characters.');
      perform private.cancel_order(oid,trim(c->>'reason'));
      if admin and who not in (o.buyer_id,o.seller_id) then insert into private.audit_events(actor_id,action,target) values(who,'cancel_order',oid); end if;
    elsif c->>'type'='accept' then
      perform private.assert(o.seller_id=who and not me.suspended and o.status='pending','Only the active seller can accept a pending order.');
      -- Lock all inventory before the final time check; reservation must not
      -- wait on a listing row and then accept using an earlier timestamp.
      perform li.id from private.listings li join private.order_lines ol on ol.listing_id=li.id
        where ol.order_id=oid order by li.id for update of li;
      decision_at:=clock_timestamp();
      perform private.assert(o.deadline>decision_at,'This order is no longer active.');
      perform private.assert(not exists(select 1 from private.order_lines ol join private.listings li on li.id=ol.listing_id where ol.order_id=oid and (li.stock<ol.quantity or not li.published or li.moderated)),'An item is unavailable. Decline this request so the buyer can reorder.');
      update private.listings li set stock=li.stock-ol.quantity from private.order_lines ol where ol.order_id=oid and ol.listing_id=li.id;
      update private.orders set status='accepted',accepted_at=decision_at,deadline=decision_at+interval '30 minutes' where id=oid;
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

create or replace function private.cancel_order(oid text, why text) returns void language plpgsql security definer set search_path='' as $$
declare o private.orders; begin
  select * into o from private.orders where id=oid for update;
  if o.status not in ('pending','accepted') then return; end if;
  if o.status='accepted' then
    update private.listings l set stock=l.stock+ol.quantity from private.order_lines ol where ol.order_id=oid and ol.listing_id=l.id;
  end if;
  update private.orders set status=case when o.status='pending' and o.deadline<=clock_timestamp() then 'expired' else 'cancelled' end,reason=why where id=oid;
  perform private.notify(o.buyer_id,'Order cancelled',why,'order',jsonb_build_object('orderId',oid));
  perform private.notify(o.seller_id,'Order cancelled',why,'order',jsonb_build_object('orderId',oid));
end $$;
create or replace function public.hb_expire_orders() returns integer language plpgsql security definer set search_path='' as $$
declare o record; count_expired integer:=0; cutoff timestamptz; begin
  perform private.lock_market();
  cutoff:=clock_timestamp();
  for o in select id,status from private.orders where status in ('pending','accepted') and deadline<=cutoff order by deadline,id limit 500 for update loop
    perform private.cancel_order(o.id,case when o.status='pending' then 'Seller did not respond within 15 minutes.' else 'The 30-minute pickup window ended.' end);
    count_expired:=count_expired+1;
  end loop;
  return count_expired;
end $$;

revoke all on function private.apply_command_phase1(uuid,jsonb),private.cancel_order(text,text) from public,anon,authenticated;
revoke all on function public.hb_expire_orders() from public,anon,authenticated;
grant execute on function public.hb_expire_orders() to service_role;
notify pgrst,'reload schema';
commit;
