-- Calls the reminders function every five minutes. Run once, after the migration and after deploying
-- supabase/functions/reminders (with JWT verification off). Replace <project-ref> with the project's id.
-- To stop: select cron.unschedule('send-reminders');
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule('send-reminders', '*/5 * * * *', $$
  select net.http_post(
    url := 'https://<project-ref>.supabase.co/functions/v1/reminders',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-reminder-secret', (select cron_secret from public.reminder_config)),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000 -- The first call after a quiet spell takes longer than the default 5 seconds.
  )
$$);
