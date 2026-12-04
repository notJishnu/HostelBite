begin;
create table private.favorites (
  user_id uuid not null references private.profiles, listing_id text not null references private.listings,
  created_at timestamptz not null default now(), primary key(user_id,listing_id)
);
create table private.chat_reads (
  user_id uuid not null references private.profiles, order_id text not null references private.orders,
  read_at timestamptz not null, last_message_seq bigint not null, primary key(user_id,order_id)
);
create table private.report_events (
  id bigint generated always as identity primary key, report_id text not null references private.reports,
  actor_id uuid not null, status text not null, note text not null default '', created_at timestamptz not null default now()
);
alter table private.favorites enable row level security;
alter table private.chat_reads enable row level security;
alter table private.report_events enable row level security;
revoke all on private.favorites,private.chat_reads,private.report_events from public,anon,authenticated;
revoke all on sequence private.report_events_id_seq from public,anon,authenticated;
alter table private.reviews add column updated_at timestamptz;
alter table private.messages add column seq bigint generated always as identity;
revoke all on sequence private.messages_seq_seq from public,anon,authenticated;
alter table private.reviews add column reply text not null default '' check(length(reply)<=500);
alter table private.reviews add column replied_at timestamptz;
alter table private.reports alter column listing_id drop not null;
alter table private.reports add column review_order_id text references private.reviews(order_id);
alter table private.reports add column category text not null default 'Other';
alter table private.reports add column status text not null default 'open' check(status in ('open','reviewing','resolved','dismissed'));
alter table private.reports add column resolution text not null default '' check(length(resolution)<=500);
alter table private.reports add constraint report_target check((listing_id is not null)::integer+(review_order_id is not null)::integer=1);
update private.reports set status='resolved' where resolved;
create index reports_queue on private.reports(status,created_at);

alter function private.apply_command(uuid,jsonb) rename to apply_command_phase1;
create function private.apply_command(who uuid,c jsonb) returns void language plpgsql security definer set search_path='' as $$
declare me private.profiles; l private.listings; r private.reviews; o private.orders; report private.reports; a record; target text; message_seq bigint; begin
  select * into me from private.profiles where id=who and deleted_at is null;
  perform private.assert(me.id is not null,'Finish signing in first.');
  if c->>'type' in ('favorite','editReview','reviewReply','readChat','report','triageReport','resolve') then
    perform private.assert(me.onboarded,'Choose your hostel and room first.');
    case c->>'type'
    when 'favorite' then
      select * into l from private.listings where id=c->>'listingId';
      if coalesce((c->>'saved')::boolean,true) then
        perform private.assert(l.id is not null and l.hostel_id=me.hostel_id and l.seller_id<>who and l.published and not l.moderated and exists(select 1 from private.profiles s where s.id=l.seller_id and not s.suspended and s.deleted_at is null),'Save available food from another seller in your hostel.');
        insert into private.favorites(user_id,listing_id) values(who,l.id) on conflict do nothing;
      else delete from private.favorites where user_id=who and listing_id=l.id; end if;
    when 'editReview' then
      select * into r from private.reviews where order_id=c->>'orderId';
      perform private.assert(r.buyer_id=who and not r.hidden,'Only the buyer can edit this visible review.');
      perform private.assert((c->>'stars')::integer between 1 and 5 and length(coalesce(c->>'text',''))<=500,'Choose 1 to 5 stars and keep the review under 500 characters.');
      update private.reviews set stars=(c->>'stars')::integer,body=trim(coalesce(c->>'text','')),updated_at=now() where order_id=r.order_id;
    when 'reviewReply' then
      select * into r from private.reviews where order_id=c->>'orderId';
      perform private.assert(r.seller_id=who and not r.hidden and not me.suspended,'Only the seller can reply to this visible review.');
      perform private.assert(length(trim(c->>'text')) between 1 and 500,'Write a reply of 1 to 500 characters.');
      update private.reviews set reply=trim(c->>'text'),replied_at=now() where order_id=r.order_id;
    when 'readChat' then
      select * into o from private.orders where id=c->>'orderId';
      perform private.assert(who in (o.buyer_id,o.seller_id),'This chat belongs to the order participants.');
      select seq into message_seq from private.messages where id=c->>'messageId' and order_id=o.id and sender_id<>who;
      perform private.assert(message_seq is not null,'Choose a received message in this conversation.');
      insert into private.chat_reads(user_id,order_id,read_at,last_message_seq) values(who,o.id,clock_timestamp(),message_seq) on conflict(user_id,order_id) do update set read_at=excluded.read_at,last_message_seq=excluded.last_message_seq where private.chat_reads.last_message_seq<excluded.last_message_seq;
    when 'report' then
      perform private.assert(length(trim(c->>'reason')) between 3 and 500,'Describe the issue in 3 to 500 characters.');
      perform private.assert(coalesce(c->>'category','Other') in ('Food or packaging','Misleading listing','Abusive content','Other'),'Choose a report category.');
      perform private.assert((select count(*) from private.reports where reporter_id=who and created_at>now()-interval '1 hour')<10,'Too many reports. Please try again later.');
      if c->>'reviewOrderId' is not null then
        perform private.assert(c->>'listingId' is null,'Choose one report target.');
        select * into r from private.reviews where order_id=c->>'reviewOrderId' and not hidden;
        perform private.assert(r.order_id is not null and (r.buyer_id=who or exists(select 1 from private.profiles where id=r.seller_id and hostel_id=me.hostel_id and deleted_at is null)),'Review not found in your hostel.');
        target:=r.order_id;
      else
        select * into l from private.listings where id=c->>'listingId' and published and not moderated;
        perform private.assert(l.id is not null and l.hostel_id=me.hostel_id,'Listing not found in your hostel.');
      end if;
      perform private.assert(not exists(select 1 from private.reports where reporter_id=who and not resolved and (listing_id=l.id or review_order_id=target)),'You already have an open report for this item.');
      insert into private.reports(id,reporter_id,listing_id,review_order_id,reason,category) values(c->>'id',who,l.id,target,trim(c->>'reason'),coalesce(c->>'category','Other'));
      for a in select user_id from private.admin_members loop
        perform private.notify(a.user_id,'New student report','A report is waiting for review.','operations','{}');
      end loop;
    when 'triageReport','resolve' then
      perform private.assert(private.is_admin(who),'Administrator access is required.');
      select * into report from private.reports where id=c->>'reportId' for update;
      perform private.assert(report.id is not null,'Report not found.');
      target:=case when c->>'type'='resolve' then 'resolved' else c->>'status' end;
      perform private.assert(target in ('reviewing','resolved','dismissed'),'Choose a moderation status.');
      perform private.assert(length(coalesce(c->>'resolution',''))<=500 and length(coalesce(c->>'note',''))<=1000,'Keep the resolution under 500 and internal note under 1,000 characters.');
      perform private.assert(target='reviewing' or length(trim(coalesce(c->>'resolution','Reviewed by the team.')))>=3,'Explain the decision to the reporter.');
      update private.reports set status=target,resolved=target in ('resolved','dismissed'),resolution=trim(coalesce(c->>'resolution','Reviewed by the team.')) where id=report.id;
      insert into private.report_events(report_id,actor_id,status,note) values(report.id,who,target,coalesce(c->>'note',''));
      insert into private.audit_events(actor_id,action,target) values(who,'report_'||target,report.id);
      perform private.notify(report.reporter_id,'Report updated','Your report is now '||target||'. Open your reports for the decision.','operations','{}');
    end case;
  else
    perform private.apply_command_phase1(who,c);
    if c->>'type'='profile' and me.hostel_id is distinct from c->>'hostelId' then delete from private.favorites where user_id=who; end if;
  end if;
end $$;
revoke all on function private.apply_command(uuid,jsonb),private.apply_command_phase1(uuid,jsonb) from public,anon,authenticated;

alter function public.hb_snapshot_v2() rename to hb_snapshot_phase1;
revoke all on function public.hb_snapshot_phase1() from public,anon,authenticated;
create function public.hb_snapshot_v2() returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb; who uuid:=auth.uid(); admin boolean:=private.is_admin(auth.uid()); hid text; begin
  result:=public.hb_snapshot_phase1();
  select hostel_id into hid from private.profiles where id=who;
  return result||jsonb_build_object(
    'favorites',(select coalesce(jsonb_agg(jsonb_build_object('userId',f.user_id,'listingId',f.listing_id)),'[]') from private.favorites f join private.listings l on l.id=f.listing_id where f.user_id=who and l.hostel_id=hid and l.published and not l.moderated),
    'reviews',(select coalesce(jsonb_agg(jsonb_build_object('orderId',r.order_id,'buyerId',r.buyer_id,'sellerId',r.seller_id,'stars',r.stars,'text',r.body,'createdAt',private.millis(r.created_at),'updatedAt',private.millis(r.updated_at),'reply',r.reply,'repliedAt',private.millis(r.replied_at)) order by r.created_at desc),'[]') from private.reviews r join private.profiles s on s.id=r.seller_id where not r.hidden and (admin or s.hostel_id=hid or r.buyer_id=who)),
    'messages',(select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'orderId',m.order_id,'senderId',m.sender_id,'text',m.body,'createdAt',private.millis(m.created_at),'read',exists(select 1 from private.chat_reads cr where cr.order_id=m.order_id and cr.user_id=case when m.sender_id=o.buyer_id then o.seller_id else o.buyer_id end and cr.last_message_seq>=m.seq)) order by m.seq),'[]') from private.messages m join private.orders o on o.id=m.order_id where who in (o.buyer_id,o.seller_id)),
    'reports',(select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'reporterId',r.reporter_id,'listingId',r.listing_id,'reviewOrderId',r.review_order_id,'reason',r.reason,'category',r.category,'resolved',r.resolved,'status',r.status,'resolution',r.resolution,'createdAt',private.millis(r.created_at))||case when admin then jsonb_build_object('events',(select coalesce(jsonb_agg(jsonb_build_object('status',e.status,'note',e.note,'createdAt',private.millis(e.created_at)) order by e.id),'[]') from private.report_events e where e.report_id=r.id)) else '{}' end order by r.created_at desc),'[]') from private.reports r where r.reporter_id=who or admin)
  );
end $$;
revoke all on function public.hb_snapshot_v2() from public,anon;
grant execute on function public.hb_snapshot_v2() to authenticated;
-- Recompile the command entry point against the replacement snapshot function.
create or replace function public.hb_command_v2(command jsonb,request_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare who uuid:=auth.uid(); saved jsonb; begin
  perform private.assert(who is not null,'Sign in to continue.');
  perform private.assert(request_id is not null and octet_length(command::text)<=20000,'Invalid request.');
  perform private.lock_market();
  perform public.hb_expire_orders();
  begin
    select r.command into saved from private.command_receipts r where r.actor_id=who and r.id=request_id;
    if found then
      perform private.assert(saved=command,'The retry identifier belongs to a different request.');
      return jsonb_build_object('ok',true,'state',public.hb_snapshot_v2());
    end if;
    perform private.assert((select count(*) from private.command_receipts where actor_id=who and created_at>now()-interval '1 minute')<60,'Too many actions. Please wait a minute and try again.');
    perform private.apply_command(who,command);
    insert into private.command_receipts(actor_id,id,command) values(who,request_id,command);
    return jsonb_build_object('ok',true,'state',public.hb_snapshot_v2());
  exception when others then
    return jsonb_build_object('ok',false,'error',case when sqlstate='P0001' then sqlerrm when sqlstate='23505' then 'That record already exists. Refresh and try again.' else 'Invalid request. Check the fields and try again.' end);
  end;
end $$;

create function public.hb_seller_trust_v1(seller_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare me private.profiles; seller private.profiles; pickups bigint; ratings bigint; average numeric; begin
  perform private.assert(auth.uid() is not null,'Sign in to continue.');
  select * into me from private.profiles where id=auth.uid() and deleted_at is null;
  select * into seller from private.profiles where id=seller_id and deleted_at is null;
  perform private.assert(me.id is not null and seller.id is not null and me.hostel_id=seller.hostel_id,'Seller not found in your hostel.');
  select count(*) into pickups from private.orders where private.orders.seller_id=seller.id and status='completed';
  select count(*),avg(stars) into ratings,average from private.reviews where private.reviews.seller_id=seller.id and not hidden;
  return jsonb_build_object('completed',pickups,'reviewCount',ratings,'average',round(average,1),'established',pickups>=10,'wellReviewed',ratings>=5 and average>=4.5);
end $$;
revoke all on function public.hb_seller_trust_v1(uuid) from public,anon;
grant execute on function public.hb_seller_trust_v1(uuid) to authenticated;
create function public.hb_retention_food_v1(seller_id uuid default null,saved_only boolean default false,after_id text default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare me private.profiles; rows jsonb; begin
  perform private.assert(auth.uid() is not null,'Sign in to continue.');
  select * into me from private.profiles where id=auth.uid() and deleted_at is null;
  perform private.assert(me.id is not null and (seller_id is not null or saved_only),'Choose a seller or saved food.');
  if seller_id is not null then perform private.assert(exists(select 1 from private.profiles p where p.id=seller_id and p.hostel_id=me.hostel_id and p.deleted_at is null),'Seller not found in your hostel.'); end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',l.id,'sellerId',l.seller_id,'hostelId',l.hostel_id,'name',l.name,'description',l.description,'category',l.category,'price',l.price,'stock',l.stock,'photo',l.photo,'published',l.published) order by l.id),'[]') into rows from (
    select l.* from private.listings l join private.profiles s on s.id=l.seller_id where l.hostel_id=me.hostel_id and l.published and not l.moderated and not s.suspended and s.deleted_at is null
      and (hb_retention_food_v1.seller_id is null or l.seller_id=hb_retention_food_v1.seller_id) and (after_id is null or l.id>after_id)
      and (not saved_only or exists(select 1 from private.favorites f where f.user_id=me.id and f.listing_id=l.id))
    order by l.id limit 21
  ) l;
  return jsonb_build_object('items',(select coalesce(jsonb_agg(e.value order by e.ordinality),'[]') from jsonb_array_elements(rows) with ordinality e where e.ordinality<=20),'nextId',case when jsonb_array_length(rows)>20 then rows->19->>'id' else null end);
end $$;
revoke all on function public.hb_retention_food_v1(uuid,boolean,text) from public,anon;
grant execute on function public.hb_retention_food_v1(uuid,boolean,text) to authenticated;
create function public.hb_report_detail_v1(report_id text) returns jsonb language plpgsql security definer set search_path='' as $$
declare r private.reports; result jsonb; begin
  perform private.assert(auth.uid() is not null and private.is_admin(auth.uid()),'Administrator access is required.');
  select * into r from private.reports where id=report_id;
  perform private.assert(r.id is not null,'Report not found.');
  if r.review_order_id is not null then
    select jsonb_build_object('title','Buyer review','author',p.name,'text',v.body,'reply',v.reply,'hidden',v.hidden,'stars',v.stars) into result from private.reviews v join private.profiles p on p.id=v.buyer_id where v.order_id=r.review_order_id;
  else
    select jsonb_build_object('title',l.name,'author',p.name,'text',l.description,'hidden',l.moderated,'published',l.published,'price',l.price,'stock',l.stock) into result from private.listings l join private.profiles p on p.id=l.seller_id where l.id=r.listing_id;
  end if;
  return result;
end $$;
revoke all on function public.hb_report_detail_v1(text) from public,anon;
grant execute on function public.hb_report_detail_v1(text) to authenticated;
create function private.signal_chat_read() returns trigger language plpgsql security definer set search_path='' as $$
declare hid text; begin
  select hostel_id into hid from private.orders where id=new.order_id;
  if hid is not null then insert into public.hb_changes(hostel_id,revision) values(hid,1) on conflict(hostel_id) do update set revision=public.hb_changes.revision+1; end if;
  return new;
end $$;
revoke all on function private.signal_chat_read() from public,anon,authenticated;
create trigger hb_chat_read_change after insert or update on private.chat_reads for each row execute function private.signal_chat_read();
alter function public.hb_close_account() rename to hb_close_account_phase1;
revoke all on function public.hb_close_account_phase1() from public,anon,authenticated;
create function public.hb_close_account() returns void language plpgsql security definer set search_path='' as $$
begin
  perform public.hb_close_account_phase1();
  delete from private.favorites where user_id=auth.uid() or listing_id in (select id from private.listings where seller_id=auth.uid());
  delete from private.chat_reads where user_id=auth.uid();
  update private.reviews set reply='',replied_at=null where seller_id=auth.uid();
end $$;
revoke all on function public.hb_close_account() from public,anon;
grant execute on function public.hb_close_account() to authenticated;
notify pgrst,'reload schema';
commit;
