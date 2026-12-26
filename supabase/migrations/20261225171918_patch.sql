alter table public.preferences
add column if not exists tutorial_step integer default null;

comment on column public.preferences.tutorial_step is 'Guided first-time tour progress: null/0 not started, positive step index, -1 completed, -2 skipped';

notify pgrst, 'reload schema';
