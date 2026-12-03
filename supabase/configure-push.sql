-- Run after HB_WORKER_SECRET is saved in Edge Function secrets and the same
-- value is saved in Vault with name hostelbite_push_worker_secret.
-- No credential belongs in this source file or a saved SQL query.
begin;
create extension if not exists pg_net with schema extensions;
create function private.dispatch_push() returns bigint language plpgsql security definer set search_path='' as $$
declare secret text; request_id bigint; begin
  select decrypted_secret into secret from vault.decrypted_secrets where name='hostelbite_push_worker_secret';
  perform private.assert(secret is not null and length(secret)>=32,'Configure the push worker secret in Vault first.');
  select net.http_post(
    url:='https://emjhjgcxdtrhiyoarmon.supabase.co/functions/v1/push-dispatch',
    headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||secret),
    body:='{}'::jsonb, timeout_milliseconds:=55000
  ) into request_id;
  return request_id;
end $$;
revoke all on function private.dispatch_push() from public,anon,authenticated;
select cron.schedule('hostelbite-push-dispatch','* * * * *','select private.dispatch_push()');
commit;
