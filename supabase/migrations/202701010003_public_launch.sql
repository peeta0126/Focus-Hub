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
