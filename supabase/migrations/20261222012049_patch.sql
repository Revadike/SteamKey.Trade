-- Re-queue playtest apps that were incorrectly saved as games so PICS can correct their type.
insert into public.updater_queue (type, value)
select 'app_update', a.id::text
from public.apps a
where a.title ilike '%playtest%'
  and a.type <> 'beta'
on conflict do nothing;
