-- Repeating items, Google Calendar import and reminders. Only adds columns, tables and functions:
-- existing rows, policies and older versions of the app are unaffected.
-- To undo: drop function public.claim_due_reminders(timestamptz); drop function public.reminder_public_key();
--          drop table public.reminder_log, public.push_subscriptions, public.reminder_config;
--          alter table public.events drop column series_id, drop column external_id;
--          alter table public.tasks drop column series_id;

-- Each repetition is a row of its own; the rows of one series share this id.
alter table public.events add column if not exists series_id uuid;
alter table public.tasks add column if not exists series_id uuid;
create index if not exists events_series_idx on public.events (user_id, series_id, event_date) where series_id is not null;
create index if not exists tasks_series_idx on public.tasks (user_id, series_id, due_date) where series_id is not null;

-- Id of an imported event in its own calendar, so importing again updates it.
alter table public.events add column if not exists external_id text;
create unique index if not exists events_user_external_id_key on public.events (user_id, external_id);

-- One row per browser that asked for reminders. The address is called by the server, so only the
-- push services of Google, Mozilla, Apple and Microsoft are accepted.
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  endpoint text not null unique check (
    length(endpoint) < 1000
    and endpoint ~ '^https://(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*notify\.windows\.com)/'
  ),
  p256dh text not null check (p256dh ~ '^[A-Za-z0-9_-]{80,100}$'),
  auth text not null check (auth ~ '^[A-Za-z0-9_-]{16,40}$'),
  -- Minutes before an event with a start time; null turns these off.
  event_minutes integer default 30 check (event_minutes between 0 and 1440),
  -- At 20:00, what is planned for the next day.
  evening_summary boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;
drop policy if exists owner_select on public.push_subscriptions;
drop policy if exists owner_insert on public.push_subscriptions;
drop policy if exists owner_update on public.push_subscriptions;
drop policy if exists owner_delete on public.push_subscriptions;
create policy owner_select on public.push_subscriptions for select to authenticated using ((select auth.uid()) = user_id);
create policy owner_insert on public.push_subscriptions for insert to authenticated with check ((select auth.uid()) = user_id);
create policy owner_update on public.push_subscriptions for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy owner_delete on public.push_subscriptions for delete to authenticated using ((select auth.uid()) = user_id);
revoke all on public.push_subscriptions from anon;
grant select, insert, update, delete on public.push_subscriptions to authenticated, service_role;

-- What was already sent. Row-level security without policies: only the sender (service role) gets in.
create table if not exists public.reminder_log (
  subscription_id uuid not null references public.push_subscriptions (id) on delete cascade,
  key text not null,
  sent_at timestamptz not null default now(),
  primary key (subscription_id, key)
);
alter table public.reminder_log enable row level security;
revoke all on public.reminder_log from anon, authenticated;
grant select, insert, delete on public.reminder_log to service_role;

-- The sender's keys. It makes its own signing keys on the first run, so nobody has to copy them around.
create table if not exists public.reminder_config (
  only_row boolean primary key default true check (only_row),
  cron_secret text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  public_key text,
  private_key text
);
alter table public.reminder_config enable row level security;
revoke all on public.reminder_config from anon, authenticated;
grant select, update on public.reminder_config to service_role;
insert into public.reminder_config default values on conflict do nothing;

-- Browsers need the public half to subscribe. Null until the sender has run once.
create or replace function public.reminder_public_key() returns text
language sql stable security definer set search_path = ''
as $$ select public_key from public.reminder_config $$;
revoke all on function public.reminder_public_key() from public, anon;
grant execute on function public.reminder_public_key() to authenticated;

-- Finds what is due now, marks it as sent and returns it, so two runs never send the same reminder.
create or replace function public.claim_due_reminders(at timestamptz default now())
returns table (subscription_id uuid, key text, endpoint text, p256dh text, auth text, title text, body text, url text)
language sql volatile set search_path = ''
as $$
  with people as (
    select s.*, coalesce(z.name, 'Asia/Seoul') as zone
    from public.push_subscriptions s
    left join public.settings p on p.user_id = s.user_id
    left join pg_catalog.pg_timezone_names z on z.name = p.timezone
  ),
  upcoming as (
    select p.id, 'event:' || e.id || ':' || e.event_date || ':' || e.start_time as key,
      e.title, to_char(e.start_time, 'HH24:MI') || '에 시작해요' as body, '/planner' as url
    from people p
    join public.events e on e.user_id = p.user_id
      and e.event_date between (at at time zone p.zone)::date and (at at time zone p.zone)::date + 1
    left join public.tasks t on t.id = e.source_task_id
    where p.event_minutes is not null and e.start_time is not null and t.status is distinct from 'done'
      and (e.event_date + e.start_time) at time zone p.zone > at
      and (e.event_date + e.start_time) at time zone p.zone <= at + make_interval(mins => p.event_minutes)
  ),
  evenings as (
    select p.id, p.user_id, (at at time zone p.zone)::date + 1 as day
    from people p
    where p.evening_summary and (at at time zone p.zone)::time >= '20:00' and (at at time zone p.zone)::time < '22:00'
  ),
  summaries as (
    select v.id, 'evening:' || v.day as key,
      '내일 ' || concat_ws(', ', case when count(*) filter (where not i.task) > 0 then '일정 ' || count(*) filter (where not i.task) || '개' end,
        case when count(*) filter (where i.task) > 0 then '할 일 ' || count(*) filter (where i.task) || '개' end) as title,
      left(string_agg(i.title, ', ' order by i.task, i.at_time nulls last, i.title), 120) as body, '/' as url
    from evenings v
    join lateral (
      select e.title, false as task, e.start_time as at_time from public.events e
        where e.user_id = v.user_id and e.source_task_id is null and e.event_date <= v.day and coalesce(e.end_date, e.event_date) >= v.day
      union all
      select t.title, true, t.due_time from public.tasks t
        where t.user_id = v.user_id and t.due_date = v.day and t.status <> 'done'
    ) i on true
    group by v.id, v.day
  ),
  due as (select * from upcoming union all select * from summaries),
  claimed as (
    insert into public.reminder_log as l (subscription_id, key)
    select due.id, due.key from due
    on conflict do nothing
    returning l.subscription_id, l.key
  ),
  cleaned as (delete from public.reminder_log l where l.sent_at < at - interval '7 days')
  select c.subscription_id, c.key, s.endpoint, s.p256dh, s.auth, due.title, due.body, due.url
  from claimed c
  join due on due.id = c.subscription_id and due.key = c.key
  join public.push_subscriptions s on s.id = c.subscription_id
$$;
revoke all on function public.claim_due_reminders(timestamptz) from public, anon, authenticated;
grant execute on function public.claim_due_reminders(timestamptz) to service_role;
-- It runs as the sender (service role, server only), which has to read what is due.
grant select on public.events, public.tasks, public.settings to service_role;

notify pgrst, 'reload schema';
