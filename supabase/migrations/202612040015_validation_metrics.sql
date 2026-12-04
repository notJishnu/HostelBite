begin;
-- Only the database owner can mark controlled acceptance-test fixtures. Keep
-- their audit history while excluding them from real seller trust/sales claims.
alter table private.orders add column validation_only boolean not null default false;
create or replace function public.hb_seller_trust_v1(seller_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare me private.profiles; seller private.profiles; pickups bigint; ratings bigint; average numeric; begin
  perform private.assert(auth.uid() is not null,'Sign in to continue.');
  select * into me from private.profiles where id=auth.uid() and deleted_at is null;
  select * into seller from private.profiles where id=seller_id and deleted_at is null;
  perform private.assert(me.id is not null and seller.id is not null and me.hostel_id=seller.hostel_id,'Seller not found in your hostel.');
  select count(*) into pickups from private.orders o where o.seller_id=seller.id and o.status='completed' and not o.validation_only;
  select count(*),avg(r.stars) into ratings,average from private.reviews r join private.orders o on o.id=r.order_id where r.seller_id=seller.id and not r.hidden and not o.validation_only;
  return jsonb_build_object('completed',pickups,'reviewCount',ratings,'average',round(average,1),'established',pickups>=10,'wellReviewed',ratings>=5 and average>=4.5);
end $$;
create or replace function public.hb_seller_summary_v1() returns jsonb language plpgsql security definer set search_path='' as $$
begin
  perform private.assert(exists(select 1 from private.profiles where id=auth.uid() and deleted_at is null),'Sign in to continue.');
  return jsonb_build_object('completedPickups',(select count(*) from private.orders where seller_id=auth.uid() and status='completed' and not validation_only),
    'completedSales',(select coalesce(sum(l.price::bigint*l.quantity),0) from private.order_lines l join private.orders o on o.id=l.order_id where o.seller_id=auth.uid() and o.status='completed' and not o.validation_only));
end $$;
notify pgrst,'reload schema';
commit;
