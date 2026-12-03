begin;
select cron.schedule('hostelbite-health-monitor','*/5 * * * *','select private.scan_health()');
select private.scan_health();
commit;
