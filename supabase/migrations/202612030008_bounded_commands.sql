begin;
create function public.hb_command_v2(command jsonb,request_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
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
revoke all on function public.hb_command_v2(jsonb,uuid) from public,anon;
grant execute on function public.hb_command_v2(jsonb,uuid) to authenticated;
commit;

