-- Multi-day events: event_date is the first day, end_date the last day (inclusive).
-- NULL end_date means a single-day event, so every existing row stays valid.
alter table public.events
  add column if not exists end_date date;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'events_end_date_after_start'
      and conrelid = 'public.events'::regclass
  ) then
    alter table public.events
      add constraint events_end_date_after_start
      check (end_date is null or end_date >= event_date);
  end if;
end
$$;

-- Range queries look for events that overlap a visible calendar window.
create index if not exists events_user_date_range_idx
  on public.events (user_id, event_date, end_date);
