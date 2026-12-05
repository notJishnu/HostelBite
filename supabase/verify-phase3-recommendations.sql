-- Hosted acceptance probe. All synthetic rows are rolled back inside a subtransaction.
-- No live profile, listing, order, permission, or audit record is edited.
do $qa$
declare
  buyer uuid; hostel text; fixture_seller uuid := gen_random_uuid();
  fixture_listing text := 'phase3-rollback-' || gen_random_uuid()::text;
  picks jsonb;
begin
  select p.id,p.hostel_id into buyer,hostel from private.profiles p
    join auth.users u on u.id=p.id
    where u.email='jishnuguha121@gmail.com' and p.deleted_at is null and p.onboarded;
  if buyer is null or hostel is null then raise exception 'Existing acceptance account unavailable.'; end if;
  begin
    insert into private.profiles(id,name,hostel_id,room,open,onboarded)
      values(fixture_seller,'TEST ONLY — rollback probe',hostel,'TEST-ONLY',true,true);
    insert into private.listings(id,seller_id,hostel_id,name,description,category,price,stock,photo)
      values(fixture_listing,fixture_seller,hostel,'TEST ONLY — rollback probe',
        'Synthetic database probe. Never committed or offered for sale.','Snacks',100,1,'test-only');
    insert into private.favorites(user_id,listing_id) values(buyer,fixture_listing);
    perform set_config('request.jwt.claim.sub',buyer::text,true);
    execute 'set local role authenticated';
    if current_user <> 'authenticated' then raise exception 'Authenticated role was not applied.'; end if;
    picks := public.hb_recommendations_v1();
    if jsonb_array_length(picks)>4 then raise exception 'Recommendations exceeded their bound.'; end if;
    if not exists(select 1 from jsonb_array_elements(picks) p
      where p->>'id'=fixture_listing and p->>'reason'='Saved by you') then
      raise exception 'Saved-food recommendation was not returned.';
    end if;
    if exists(select 1 from jsonb_array_elements(picks) p
      where p->>'hostelId'<>hostel or p->>'sellerId'=buyer::text or (p->>'stock')::integer<1) then
      raise exception 'Recommendation eligibility failed.';
    end if;
    -- The caught exception reverts fixtures, queue invalidations and local role/claim changes.
    raise exception using errcode='ZHB03',message='Revert successful acceptance probe';
  exception when sqlstate 'ZHB03' then null;
  end;
  if exists(select 1 from private.profiles where id=fixture_seller)
    or exists(select 1 from private.listings where id=fixture_listing) then
    raise exception 'Synthetic acceptance rows were not rolled back.';
  end if;
  raise notice 'PASS: authenticated hosted recommendations returned the saved-food reason; bounds and hostel scope passed; synthetic rows rolled back.';
end $qa$;
