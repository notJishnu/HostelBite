-- Run after configure-push.sql. Results contain no credential or device token.
select jobid, jobname, schedule, active
from cron.job where jobname='hostelbite-push-dispatch';

select jobid, status, return_message, start_time, end_time
from cron.job_run_details
where jobid in (select jobid from cron.job where jobname='hostelbite-push-dispatch')
order by start_time desc limit 5;

-- Manually dispatch once. This reads the secret inside PostgreSQL; it is never
-- printed or inserted into the saved query. A request ID confirms queuing only.
select private.dispatch_push() as test_request_id;

-- After a few seconds, run this separately to check HTTP delivery to the worker.
select id, status_code, timed_out, error_msg
from net._http_response order by created desc limit 5;
