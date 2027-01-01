-- Focus Hub schema derived from the current application queries.
-- Run this file once in a NEW Supabase project's SQL Editor.
-- It intentionally excludes unused tables/columns such as profiles,
-- goal_milestones, and events.all_day.

create extension if not exists "pgcrypto";

create or replace function public.set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  description text not null default '',
  thumbnail text,
  status text not null default 'planning'
    check (status in ('planning', 'active', 'paused', 'completed')),
  progress smallint not null default 0
    check (progress between 0 and 100),
  start_date date,
  due_date date,
  github_url text,
  deploy_url text,
  memo text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  description text not null default '',
  status text not null default 'todo'
    check (status in ('todo', 'in_progress', 'done')),
  priority text not null default 'medium'
    check (priority in ('low', 'medium', 'high')),
  category text not null default '개인',
  due_date date not null,
  due_time time,
  project_id uuid references public.projects(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  description text not null default '',
  category text not null default '개인',
  progress smallint not null default 0
    check (progress between 0 and 100),
  target_date date,
  status text not null default 'active'
    check (status in ('active', 'paused', 'completed')),
  icon text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- A task can be a step of one of the same user's goals.
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'goals_id_user_id_key' and conrelid = 'public.goals'::regclass) then
    alter table public.goals add constraint goals_id_user_id_key unique (id, user_id);
  end if;
end $$;

alter table public.tasks add column if not exists goal_id uuid;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'tasks_goal_id_fkey' and conrelid = 'public.tasks'::regclass) then
    alter table public.tasks add constraint tasks_goal_id_fkey
      foreign key (goal_id, user_id) references public.goals (id, user_id) on delete set null (goal_id);
  end if;
end $$;

create index if not exists tasks_goal_id_idx on public.tasks (goal_id) where goal_id is not null;

create table if not exists public.daily_goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  goal_date date not null,
  completed boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.habits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  icon text,
  frequency text not null default 'daily'
    check (frequency in ('daily', 'weekly')),
  target_count integer not null default 1
    check (target_count >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.habit_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  habit_id uuid not null references public.habits(id) on delete cascade,
  date date not null,
  completed boolean not null default true,
  unique (habit_id, date)
);

create table if not exists public.notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  content text not null default '',
  tags text[] not null default '{}',
  category text not null default '메모',
  updated_at timestamptz not null default now()
);

create table if not exists public.journal_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  entry_date date not null,
  mood text,
  events text not null default '',
  wins text not null default '',
  regrets text not null default '',
  tomorrow text not null default '',
  unique (user_id, entry_date)
);

create table if not exists public.cs_study_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  category text not null default '기타',
  study_date date not null,
  key_points text not null default '',
  code text not null default '',
  reflection text not null default '',
  tags text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.resources (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  url text not null,
  description text not null default '',
  category text not null default '기타',
  tags text[] not null default '{}',
  favorite boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  source_task_id uuid unique references public.tasks(id) on delete cascade,
  title text not null,
  description text not null default '',
  event_date date not null,
  end_date date,
  start_time time,
  end_time time,
  category text not null default '일정',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint events_end_date_after_start check (end_date is null or end_date >= event_date)
);

create table if not exists public.settings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  daily_quote text not null default '오늘의 꾸준함이, 내일의 실력이 된다.',
  weather_location text not null default '충주시',
  timezone text not null default 'Asia/Seoul'
);

-- updated_at is required only by tables that the application orders or displays
-- by updated_at. The trigger does not exist on tables that do not have that column.
do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'projects',
    'goals',
    'habits',
    'notes',
    'cs_study_logs',
    'resources',
    'events'
  ]
  loop
    execute format(
      'drop trigger if exists set_%I_updated_at on public.%I',
      table_name,
      table_name
    );
    execute format(
      'create trigger set_%I_updated_at before update on public.%I for each row execute function public.set_updated_at()',
      table_name,
      table_name
    );
  end loop;
end
$$;

-- Indexes mirror the filters and ordering used by the application.
create index if not exists tasks_user_due_idx
  on public.tasks (user_id, due_date, due_time);
create index if not exists tasks_user_project_created_idx
  on public.tasks (user_id, project_id, created_at desc);
create index if not exists projects_user_status_updated_idx
  on public.projects (user_id, status, updated_at desc);
create index if not exists goals_user_status_updated_idx
  on public.goals (user_id, status, updated_at desc);
create index if not exists daily_goals_user_date_created_idx
  on public.daily_goals (user_id, goal_date, created_at);
create index if not exists habits_user_active_created_idx
  on public.habits (user_id, active, created_at);
create index if not exists habit_records_user_date_idx
  on public.habit_records (user_id, date);
create index if not exists notes_user_updated_idx
  on public.notes (user_id, updated_at desc);
create index if not exists events_user_date_idx
  on public.events (user_id, event_date);
create index if not exists cs_study_logs_user_updated_idx
  on public.cs_study_logs (user_id, updated_at desc);
create index if not exists resources_user_updated_idx
  on public.resources (user_id, updated_at desc);

-- The browser and server clients both use the authenticated role.
grant usage on schema public to authenticated;

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'projects',
    'tasks',
    'goals',
    'daily_goals',
    'habits',
    'habit_records',
    'notes',
    'journal_entries',
    'cs_study_logs',
    'resources',
    'events',
    'settings'
  ]
  loop
    execute format('revoke all on table public.%I from anon', table_name);
    execute format(
      'grant select, insert, update, delete on table public.%I to authenticated',
      table_name
    );
    execute format('alter table public.%I enable row level security', table_name);
    execute format('drop policy if exists owner_all on public.%I', table_name);
  end loop;
end
$$;

-- Standard owner-only policies.
do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'projects',
    'goals',
    'daily_goals',
    'habits',
    'notes',
    'journal_entries',
    'cs_study_logs',
    'resources',
    'events',
    'settings'
  ]
  loop
    execute format('drop policy if exists owner_select on public.%I', table_name);
    execute format('drop policy if exists owner_insert on public.%I', table_name);
    execute format('drop policy if exists owner_update on public.%I', table_name);
    execute format('drop policy if exists owner_delete on public.%I', table_name);

    execute format(
      'create policy owner_select on public.%I for select to authenticated using ((select auth.uid()) = user_id)',
      table_name
    );
    execute format(
      'create policy owner_insert on public.%I for insert to authenticated with check ((select auth.uid()) = user_id)',
      table_name
    );
    execute format(
      'create policy owner_update on public.%I for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)',
      table_name
    );
    execute format(
      'create policy owner_delete on public.%I for delete to authenticated using ((select auth.uid()) = user_id)',
      table_name
    );
  end loop;
end
$$;

-- Tasks must belong to the current user. If linked to a project, that project
-- must also belong to the current user.
drop policy if exists owner_select on public.tasks;
drop policy if exists owner_insert on public.tasks;
drop policy if exists owner_update on public.tasks;
drop policy if exists owner_delete on public.tasks;

create policy owner_select
on public.tasks for select to authenticated
using ((select auth.uid()) = user_id);

create policy owner_insert
on public.tasks for insert to authenticated
with check (
  (select auth.uid()) = user_id
  and (
    project_id is null
    or exists (
      select 1
      from public.projects
      where projects.id = tasks.project_id
        and projects.user_id = (select auth.uid())
    )
  )
);

create policy owner_update
on public.tasks for update to authenticated
using ((select auth.uid()) = user_id)
with check (
  (select auth.uid()) = user_id
  and (
    project_id is null
    or exists (
      select 1
      from public.projects
      where projects.id = tasks.project_id
        and projects.user_id = (select auth.uid())
    )
  )
);

create policy owner_delete
on public.tasks for delete to authenticated
using ((select auth.uid()) = user_id);

-- Events must belong to the current user. Task-backed events may only
-- reference one of that user's tasks.
drop policy if exists owner_select on public.events;
drop policy if exists owner_insert on public.events;
drop policy if exists owner_update on public.events;
drop policy if exists owner_delete on public.events;

create policy owner_select
on public.events for select to authenticated
using (
  (select auth.uid()) = user_id
  and (
    source_task_id is null
    or exists (
      select 1 from public.tasks
      where tasks.id = events.source_task_id
        and tasks.user_id = (select auth.uid())
    )
  )
);

create policy owner_insert
on public.events for insert to authenticated
with check (
  (select auth.uid()) = user_id
  and (
    source_task_id is null
    or exists (
      select 1 from public.tasks
      where tasks.id = events.source_task_id
        and tasks.user_id = (select auth.uid())
    )
  )
);

create policy owner_update
on public.events for update to authenticated
using (
  (select auth.uid()) = user_id
  and (
    source_task_id is null
    or exists (
      select 1 from public.tasks
      where tasks.id = events.source_task_id
        and tasks.user_id = (select auth.uid())
    )
  )
)
with check (
  (select auth.uid()) = user_id
  and (
    source_task_id is null
    or exists (
      select 1 from public.tasks
      where tasks.id = events.source_task_id
        and tasks.user_id = (select auth.uid())
    )
  )
);

create policy owner_delete
on public.events for delete to authenticated
using (
  (select auth.uid()) = user_id
  and (
    source_task_id is null
    or exists (
      select 1 from public.tasks
      where tasks.id = events.source_task_id
        and tasks.user_id = (select auth.uid())
    )
  )
);

-- Habit records must belong to the current user and may only reference one of
-- that user's habits.
drop policy if exists owner_select on public.habit_records;
drop policy if exists owner_insert on public.habit_records;
drop policy if exists owner_update on public.habit_records;
drop policy if exists owner_delete on public.habit_records;

create policy owner_select
on public.habit_records for select to authenticated
using ((select auth.uid()) = user_id);

create policy owner_insert
on public.habit_records for insert to authenticated
with check (
  (select auth.uid()) = user_id
  and exists (
    select 1
    from public.habits
    where habits.id = habit_records.habit_id
      and habits.user_id = (select auth.uid())
  )
);

create policy owner_update
on public.habit_records for update to authenticated
using ((select auth.uid()) = user_id)
with check (
  (select auth.uid()) = user_id
  and exists (
    select 1
    from public.habits
    where habits.id = habit_records.habit_id
      and habits.user_id = (select auth.uid())
  )
);

create policy owner_delete
on public.habit_records for delete to authenticated
using ((select auth.uid()) = user_id);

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

-- Daily AI limits and account deletion. Only adds tables and functions: existing rows are unaffected.
-- To undo: drop function public.claim_ai_use(text); drop function public.delete_own_account();
--          drop table public.ai_usage, public.ai_limits;

-- How often each person used the paid AI on a day (Korean time). People can read their own rows; only
-- claim_ai_use() writes them, so nobody can reset a count through the public API.
create table if not exists public.ai_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  kind text not null check (kind in ('organize', 'search')),
  used integer not null default 0,
  primary key (user_id, day, kind)
);
alter table public.ai_usage enable row level security;
drop policy if exists owner_select on public.ai_usage;
create policy owner_select on public.ai_usage for select to authenticated using ((select auth.uid()) = user_id);
revoke all on public.ai_usage from anon, authenticated;
grant select on public.ai_usage to authenticated;

-- Different daily limits for one person, such as the operator. Edited in the SQL Editor only.
create table if not exists public.ai_limits (
  user_id uuid primary key references auth.users (id) on delete cascade,
  organize integer not null check (organize >= 0),
  search integer not null check (search >= 0)
);
alter table public.ai_limits enable row level security;
revoke all on public.ai_limits from anon, authenticated;

-- Counts one use for the signed-in person. Returns how many are left today, or -1 when the limit was
-- already reached (nothing is counted then). One statement, so parallel requests cannot pass the limit.
create or replace function public.claim_ai_use(use_kind text) returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  person uuid := auth.uid();
  allowed integer;
  total integer;
begin
  if person is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if use_kind is null or use_kind not in ('organize', 'search') then raise exception 'unknown kind' using errcode = '22023'; end if;
  select case use_kind when 'organize' then l.organize else l.search end into allowed
    from public.ai_limits l where l.user_id = person;
  allowed := coalesce(allowed, case use_kind when 'organize' then 10 else 1 end);
  if allowed < 1 then return -1; end if;
  insert into public.ai_usage as u (user_id, day, kind, used)
    values (person, (now() at time zone 'Asia/Seoul')::date, use_kind, 1)
    on conflict (user_id, day, kind) do update set used = u.used + 1 where u.used < allowed
    returning u.used into total;
  return case when total is null then -1 else allowed - total end;
end $$;
revoke all on function public.claim_ai_use(text) from public, anon;
grant execute on function public.claim_ai_use(text) to authenticated;

-- Deletes the signed-in person and, through "on delete cascade", everything they saved. The password must
-- have been entered in the last five minutes, so an unlocked device or a stolen session is not enough.
create or replace function public.delete_own_account() returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  person uuid := auth.uid();
begin
  if person is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if not exists (
    select 1 from jsonb_array_elements(coalesce(auth.jwt() -> 'amr', '[]'::jsonb)) method
    where method ->> 'method' = 'password'
      and to_timestamp((method ->> 'timestamp')::double precision) > now() - interval '5 minutes'
  ) then raise exception 'recent password sign-in required' using errcode = '42501'; end if;
  delete from auth.users where id = person;
end $$;
revoke all on function public.delete_own_account() from public, anon;
grant execute on function public.delete_own_account() to authenticated;

-- Supabase's own helper that turns on row-level security for new tables; nobody needs to call it directly.
do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke all on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end $$;

notify pgrst, 'reload schema';
