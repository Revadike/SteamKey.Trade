-- Create collection type enum
create type collection_type as enum (
  'app',
  'blacklist',
  'bundle',
  'custom',
  'giveaway',
  'library',
  'steambundle',
  'steampackage',
  'tradelist',
  'wishlist'
);

-- Create collections table
create table collections (
  id text primary key default gen_random_uuid(),
  private boolean default false,
  user_id uuid references users(id) on delete cascade,
  type collection_type not null default 'custom',
  master boolean default false check (
    not master or (
      type in ('tradelist', 'library', 'wishlist', 'blacklist')
      and not private
    )
  ),
  title text not null,
  description text default null,
  links jsonb default null,
  starts_at timestamptz default null,
  ends_at timestamptz default null,
  updated_at timestamptz default null,
  created_at timestamptz default now(),
  synced_at timestamptz default null
);

-- Add table comment
comment on table collections is 'User collections for organizing apps and items';

comment on column collections.synced_at is 'When this collection was last synchronized with an external source (e.g. Steam)';

comment on column collections.id is 'Unique identifier of the collection';
comment on column collections.private is 'Whether the collection is visible only to its owner';
comment on column collections.user_id is 'Owner of the collection, or null for system collections';
comment on column collections.type is 'Type of collection';
comment on column collections.master is 'Whether this is the owner''s master collection of its type';
comment on column collections.title is 'Title of the collection';
comment on column collections.description is 'Description of the collection';
comment on column collections.links is 'Additional related links for the collection';
comment on column collections.starts_at is 'When the collection begins, such as for giveaways or bundles';
comment on column collections.ends_at is 'When the collection ends, such as for giveaways or bundles';
comment on column collections.updated_at is 'When the collection was last updated';
comment on column collections.created_at is 'When the collection was created';

-- Enable realtime for this table
alter publication supabase_realtime add table collections;

-- Add indexes
create index collections_private_idx on public.collections using btree (private);
create index collections_title_idx on public.collections using btree (title);

-- Create trigger function to handle master collection inserts
create or replace function collections_handle_master_insert()
returns trigger
set search_path = ''
as $$
begin
  -- If master is being set to true, set all other collections of same type to false
  if new.master = true then
    update public.collections
    set master = false
    where user_id = new.user_id
    and type = new.type
    and id != new.id;
  end if;
  return new;
end;
$$ language plpgsql security invoker;

comment on function collections_handle_master_insert() is 'Clear the master flag from other collections of the same type before a master insert';

-- Create trigger
create trigger collections_handle_master_insert_trigger
before insert on collections
for each row
when (new.master = true)
execute function collections_handle_master_insert();

-- Create trigger function to handle master flag changes
create or replace function collections_handle_master_change()
returns trigger
set search_path = ''
as $$
begin
  -- If master is being set to true, set all other collections of same type to false and remove parents
  if new.master = true and old.master = false then
    -- First unset master for other collections of same type
    update public.collections
    set master = false
    where user_id = new.user_id
      and type = new.type
      and id != new.id;

    -- Then remove any parent relationships for this collection
    delete from public.collection_relations
    where collection_id = new.id;
  end if;
  return new;
end;
$$ language plpgsql security invoker;

comment on function collections_handle_master_change() is 'Clear competing master flags and parent relations when a collection becomes master';

-- Create trigger
create trigger collections_master_change_trigger
after update of master on collections
for each row
when (new.master = true and old.master = false)
execute function collections_handle_master_change();

-- Create trigger function to bump the `updated_at` of every master collection that
-- (transitively) contains one of the given collections, notifying subscribed clients.
-- Trigger-only: clients must not call this.
create or replace function touch_master_collections(p_collection_ids text[])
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

comment on function touch_master_collections(text[]) is 'Bump updated_at on master collections that transitively contain the given collections';

revoke execute on function public.touch_master_collections(text[]) from public;
revoke execute on function public.touch_master_collections(text[]) from anon;
revoke execute on function public.touch_master_collections(text[]) from authenticated;

-- Create trigger function to prevent changing certain fields
create or replace function collections_prevent_key_changes()
returns trigger
set search_path = ''
as $$
begin
  -- Prevent changing id or user_id
  if new.id != old.id or new.user_id != old.user_id then
    raise exception 'Cannot change id or user_id';
  end if;
  return new;
end;
$$ language plpgsql security invoker;

comment on function collections_prevent_key_changes() is 'Prevent changes to collection id and owner';

-- Create trigger
create trigger collections_prevent_key_changes_trigger
before update on collections
for each row
execute function collections_prevent_key_changes();

-- Add date management triggers
create trigger collections_update_dates
before update on collections
for each row
execute function update_dates();

create trigger collections_insert_dates
before insert on collections
for each row
execute function insert_dates();

-- Enable RLS
alter table collections enable row level security;

-- Allow read for public collections and own collections
create policy collections_select on collections
for select
to authenticated, anon
using (
  not private
  or user_id = (select auth.uid())
);

-- Allow creation for own collections only
create policy collections_insert on collections
for insert
to authenticated
with check ((select auth.uid()) = user_id);

-- Allow update for own collections only
create policy collections_update on collections
for update
to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

-- Allow deletion for own collections only
create policy collections_delete on collections
for delete
to authenticated
using ((select auth.uid()) = user_id);
