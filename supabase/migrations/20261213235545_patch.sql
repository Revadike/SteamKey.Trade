-- Tags describe a collection membership, so tie them to collection_apps. The
-- composite key removes them together with the app (no ghost tags reappearing
-- when the app is added back) and guarantees a tag can never describe an app
-- that is not in the collection. The delete trigger from 20261213030838 becomes
-- redundant, as do the two single-column foreign keys.
--
-- Besides the invariant this also fixes a rendering bug: collection_tags was
-- embedded per collection, and `api.max_rows` (1000) silently truncates such an
-- embed, so in a collection with more than 1000 tag rows every app past the
-- limit rendered without any tags (its tags exist, they just never arrive).
-- Embedded per membership the result stays small.
delete from public.collection_tags ct
where not exists (
  select 1
  from public.collection_apps ca
  where ca.collection_id = ct.collection_id
    and ca.app_id = ct.app_id
);

alter table public.collection_tags
  drop constraint if exists collection_tags_app_id_fkey,
  drop constraint if exists collection_tags_collection_id_fkey;

alter table public.collection_tags
  add constraint collection_tags_collection_app_fkey
  foreign key (collection_id, app_id)
  references public.collection_apps (collection_id, app_id)
  on delete cascade;

drop trigger if exists collection_apps_after_delete_tags on public.collection_apps;
drop function if exists public.collection_apps_delete_tags();
