-- Re-queue playtest apps typed as unknown so the secret API fallback can correct their type.
insert into public.updater_queue (type, value)
select 'app_update', a.id::text
from public.apps a
where a.title ilike '%playtest%'
  and a.type = 'unknown'
on conflict do nothing;
