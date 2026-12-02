begin;
create extension if not exists pg_cron;
select cron.schedule('hostelbite-expiry','* * * * *','select public.hb_expire_orders()');
-- Retain idempotency receipts long enough for mobile retries, bound metadata growth.
select cron.schedule('hostelbite-maintenance','15 3 * * *',$job$
  delete from private.command_receipts where created_at<now()-interval '30 days';
  delete from private.push_queue q where not exists(select 1 from private.device_tokens d join private.notifications n on n.user_id=d.user_id where n.id=q.notification_id and d.token=q.token);
  delete from private.push_queue where (sent_at<now()-interval '7 days' and receipt_checked) or (attempts>=5 and available_at<now()-interval '7 days');
  delete from private.notifications where created_at<now()-interval '90 days' and id not in(select notification_id from private.push_queue);
$job$);
commit;
