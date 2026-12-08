-- Clients cache their master collections, so changes made outside the acting browser
-- (trades, vault deletions, automatic Steam syncs, other tabs) have to reach them: the
-- subscription triggers bump the `updated_at` of every ancestor master, and `collections`
-- is published on realtime for that. Since any collection update bumps `updated_at`, the
-- Steam sync throttle moves to its own `synced_at` column.
alter table public.collections
  add column synced_at timestamptz default null;

comment on column public.collections.synced_at is 'When this collection was last synchronized with an external source (e.g. Steam)';

update public.collections
set synced_at = updated_at
where master = true
  and type in ('library', 'wishlist')
  and updated_at is not null;

alter publication supabase_realtime add table public.collections;

-- Create trigger function to bump the `updated_at` of every master collection that
-- (transitively) contains one of the given collections, notifying subscribed clients.
-- Trigger-only: clients must not call this.
create or replace function public.touch_master_collections(p_collection_ids text[])
returns void
set search_path = ''
as $$
begin
  if p_collection_ids is null or cardinality(p_collection_ids) = 0 then
    return;
  end if;

  with recursive ancestors as (
    select c.id, array[c.id]::text[] as path
    from unnest(p_collection_ids) as ids(id)
    inner join public.collections c on c.id = ids.id
    -- System collections (user_id is null) are never part of a master's tree
    where c.user_id is not null

    union all

    select cr.parent_id, a.path || cr.parent_id
    from public.collection_relations cr
    inner join ancestors a on cr.collection_id = a.id
    where not cr.parent_id = any(a.path)
  )
  update public.collections c
  set updated_at = now()
  from (select distinct id from ancestors) a
  where c.id = a.id
    and c.master = true;
end;
$$ language plpgsql security definer;

revoke execute on function public.touch_master_collections(text[]) from public;
revoke execute on function public.touch_master_collections(text[]) from anon;
revoke execute on function public.touch_master_collections(text[]) from authenticated;

-- Create trigger function to bump the master collections that contain either side of a
-- changed relation
create or replace function public.collection_relations_touch_master_collections()
returns trigger
set search_path = ''
as $$
begin
  perform public.touch_master_collections(array(
    select collection_id from changed_rows
    union
    select parent_id from changed_rows
  ));

  return null;
end;
$$ language plpgsql security definer;

create trigger collection_relations_after_insert_touch_master
after insert on collection_relations
referencing new table as changed_rows
for each statement
execute function public.collection_relations_touch_master_collections();

create trigger collection_relations_after_delete_touch_master
after delete on collection_relations
referencing old table as changed_rows
for each statement
execute function public.collection_relations_touch_master_collections();

-- Create trigger function to bump the master collections that contain the changed apps
create or replace function public.collection_apps_touch_master_collections()
returns trigger
set search_path = ''
as $$
begin
  perform public.touch_master_collections(array(
    select collection_id from changed_rows
  ));

  return null;
end;
$$ language plpgsql security definer;

create trigger collection_apps_after_insert_touch_master
after insert on collection_apps
referencing new table as changed_rows
for each statement
execute function public.collection_apps_touch_master_collections();

create trigger collection_apps_after_delete_touch_master
after delete on collection_apps
referencing old table as changed_rows
for each statement
execute function public.collection_apps_touch_master_collections();
