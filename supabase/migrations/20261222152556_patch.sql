-- Re-queue playtest apps still typed as games so PICS can correct their type.
insert into public.updater_queue (type, value)
select 'app_update', a.id::text
from public.apps a
where a.title ilike '%playtest%'
  and a.type = 'game'
on conflict do nothing;
