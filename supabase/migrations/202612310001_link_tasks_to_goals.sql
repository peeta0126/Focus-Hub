-- Links tasks to goals as the goal's steps. Only adds an empty column and its constraint:
-- existing rows, policies and older versions of the app are unaffected.
-- The composite key makes sure a task can only point at a goal of the same user.
-- To undo: alter table public.tasks drop column goal_id;
--          alter table public.goals drop constraint goals_id_user_id_key;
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

notify pgrst, 'reload schema';
