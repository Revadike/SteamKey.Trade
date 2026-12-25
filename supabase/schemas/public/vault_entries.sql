-- Create vault entry type enum
create type vault_entry_type as enum (
  'key',
  'gift',
  'link',
  'curator'
);

-- Create vault_entries table
create table vault_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  app_id integer not null references apps(id) on delete cascade,
  trade_id uuid default null references trades(id) on delete cascade,
  group_id uuid not null default gen_random_uuid(),
  type vault_entry_type not null,
  revealed_at timestamptz default null,
  updated_at timestamptz default null,
  created_at timestamptz default now()
);

-- Add table comment
comment on table vault_entries is 'Received and own vault entries';

-- A key that activates multiple apps is stored as one vault entry per app,
-- linked by a shared group_id. A lone entry is a group of one.
comment on column vault_entries.group_id is 'Identifies the key; entries created from the same key share a group';

comment on column vault_entries.id is 'Unique identifier of the vault entry';
comment on column vault_entries.user_id is 'Owner of the vault entry';
comment on column vault_entries.app_id is 'App activated by the vault entry';
comment on column vault_entries.trade_id is 'Trade that exchanged or received the entry';
comment on column vault_entries.type is 'Kind of vault entry';
comment on column vault_entries.revealed_at is 'When a received entry was first revealed';
comment on column vault_entries.updated_at is 'When the vault entry was last updated';
comment on column vault_entries.created_at is 'When the vault entry was created';

-- Create trigger function to prevent id, user_id, app_id, trade_id changes
create or replace function vault_entries_prevent_changes()
returns trigger
set search_path = ''
as $$
begin
  if new.id != old.id or new.user_id != old.user_id or new.app_id != old.app_id or new.trade_id != old.trade_id or new.group_id != old.group_id then
    raise exception 'Cannot change id, user_id, app_id, trade_id, or group_id';
  end if;
  return new;
end;
$$ language plpgsql security invoker;

comment on function vault_entries_prevent_changes() is 'Prevent changing protected vault entry fields';

-- Create trigger function to delete a key entirely: removing any entry of a
-- group removes the entries of the other apps it activates.
create or replace function vault_entries_delete_group()
returns trigger
set search_path = ''
as $$
begin
  if pg_trigger_depth() > 1 then
    return null;
  end if;

  delete from public.vault_entries
  where group_id = old.group_id
    and user_id = old.user_id
    and id <> old.id;

  return null;
end;
$$ language plpgsql security invoker;

comment on function vault_entries_delete_group() is 'Delete the other entries of a key group when one entry is removed';

-- Create trigger function to handle notifications when vault entries are created
create or replace function vault_entries_handle_notifications()
returns trigger
set search_path = ''
as $$
begin
  -- Only process if trade_id is set
  if new.trade_id is not null then
    -- Only send notification if the user has enabled 'new_vault_entry' notifications
    if exists (
      select 1 from public.preferences
      where user_id = new.user_id
      and 'new_vault_entry' = ANY(enabled_notifications)
    ) then
      -- Create notification for the user who added the entry
      insert into public.notifications (user_id, type, link)
      values (new.user_id, 'new_vault_entry', '/vault?tab=received&appid=' || new.app_id);
    end if;
  end if;

  return new;
end;
$$ language plpgsql security definer;

comment on function vault_entries_handle_notifications() is 'Notify a user when a received vault entry is created';

-- Create trigger function to sync master tradelist on vault entry delete
create or replace function vault_entries_sync_tradelist_on_delete()
returns trigger
set search_path = ''
as $$
declare
  v_master_tradelist_id text;
  v_count integer;
begin
  -- Check if user has any more available (tradeable) copies of this app
  select count(*) into v_count
  from public.vault_entries
  where user_id = old.user_id
    and app_id = old.app_id
    and trade_id is null;

  if v_count = 0 then
    -- Find the user's master tradelist
    select id into v_master_tradelist_id
    from public.collections
    where user_id = old.user_id and master = true and type = 'tradelist';

    if v_master_tradelist_id is not null then
      -- Remove from master tradelist if collection_apps entry is of type 'sync'
      delete from public.collection_apps
      where collection_id = v_master_tradelist_id
        and app_id = old.app_id
        and source = 'sync';
    end if;
  end if;

  return null;
end;
$$ language plpgsql security invoker;

comment on function vault_entries_sync_tradelist_on_delete() is 'Remove a synced master tradelist entry when its last vault copy is deleted';

-- Function: sync_vault_count(p_user_id uuid, p_app_id integer)
-- Point the 'Count' tag of every tradelist collection holding the app at the
-- number of unspent copies in the user's vault. While vault copies are tracked
-- the tag is database-owned, so this is the only writer.
create or replace function sync_vault_count(p_user_id uuid, p_app_id integer)
returns void
set search_path = ''
as $$
declare
  v_tag_id integer;
  v_count integer;
begin
  if p_user_id is null or p_app_id is null then
    return;
  end if;

  if not exists (
    select 1 from public.preferences
    where user_id = p_user_id and track_vault_copies = true
  ) then
    return;
  end if;

  select id into v_tag_id from public.tags where title = 'Count';
  if v_tag_id is null then
    return;
  end if;

  select count(*) into v_count
  from public.vault_entries
  where user_id = p_user_id
    and app_id = p_app_id
    and trade_id is null;

  if v_count = 0 then
    delete from public.collection_tags
    where tag_id = v_tag_id
      and app_id = p_app_id
      and collection_id in (select public.get_tradelist_collection_ids(p_user_id));
    return;
  end if;

  insert into public.collection_tags (collection_id, app_id, tag_id, body)
  select ca.collection_id, p_app_id, v_tag_id, v_count::text
  from public.collection_apps ca
  where ca.app_id = p_app_id
    and ca.collection_id in (select public.get_tradelist_collection_ids(p_user_id))
  on conflict (collection_id, app_id, tag_id) do update set body = excluded.body;
end;
$$ language plpgsql security invoker;

comment on function sync_vault_count(uuid, integer) is 'Point Count tags in a user''s tradelist collections at their unspent vault copies';

-- Create trigger function to handle vault count tracking on insert/update/delete
create or replace function vault_entries_handle_vault_count()
returns trigger
set search_path = ''
as $$
begin
  -- Only unspent copies count towards the tag
  if tg_op = 'INSERT' and new.trade_id is null then
    perform public.sync_vault_count(new.user_id, new.app_id);
  elsif tg_op = 'DELETE' and old.trade_id is null then
    perform public.sync_vault_count(old.user_id, old.app_id);
  elsif tg_op = 'UPDATE' and old.trade_id is distinct from new.trade_id then
    perform public.sync_vault_count(new.user_id, new.app_id);
  end if;

  return null;
end;
$$ language plpgsql security invoker;

comment on function vault_entries_handle_vault_count() is 'Update tracked vault counts when vault entries change';

-- Create computed column showing if vault entry is sent by me
create or replace function is_sent(ve vault_entries)
returns boolean
set search_path = ''
as $$
  select
    -- if not traded yet, it's also not sent
    case
      when ve.trade_id is null then false
      -- exists a trade_app row for this trade where an entry of the same key group is assigned
      when exists (
        select 1
          from public.trade_apps ta
          join public.vault_entries assigned on assigned.id = any(ta.vault_entries)
         where ta.trade_id = ve.trade_id
           and ta.user_id = (select auth.uid())
           and assigned.group_id = ve.group_id
      ) then true
      else false
    end
$$ language sql stable security invoker;

comment on function is_sent(public.vault_entries) is 'Return whether the calling user sent the given vault entry in its trade';

-- Create triggers
create trigger vault_entries_ensure_app_exists
before insert on vault_entries
for each row
execute function ensure_app_exists();

create trigger vault_entries_prevent_changes_trigger
before update on vault_entries
for each row
execute function vault_entries_prevent_changes();

create trigger vault_entries_handle_notifications_trigger
after insert on vault_entries
for each row
execute function vault_entries_handle_notifications();

create trigger vault_entries_sync_tradelist_on_delete_trigger
after delete on vault_entries
for each row
execute function vault_entries_sync_tradelist_on_delete();

create trigger vault_entries_handle_vault_count_insert
after insert on vault_entries
for each row
execute function vault_entries_handle_vault_count();

create trigger vault_entries_handle_vault_count_update
after update on vault_entries
for each row
execute function vault_entries_handle_vault_count();

create trigger vault_entries_handle_vault_count_delete
after delete on vault_entries
for each row
execute function vault_entries_handle_vault_count();

create trigger vault_entries_delete_group_trigger
after delete on vault_entries
for each row
execute function vault_entries_delete_group();

-- Add date management triggers
create trigger vault_entries_update_dates
before update on vault_entries
for each row
execute function update_dates();

create trigger vault_entries_insert_dates
before insert on vault_entries
for each row
execute function insert_dates();

-- Enable RLS
alter table vault_entries enable row level security;

-- Allow read access for own vault entries only
create policy vault_entries_select on vault_entries
for select
to authenticated
using ((select auth.uid()) = user_id);

-- Allow creation for own vault entries only
create policy vault_entries_insert on vault_entries
for insert
to authenticated
with check ((select auth.uid()) = user_id);

-- Allow update for my own vault entries only
create policy vault_entries_update on vault_entries
for update
to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

-- Allow deletion for own vault entries only
create policy vault_entries_delete on vault_entries
for delete
to authenticated
using ((select auth.uid()) = user_id);

-- Destroy the current user's vault: reset their public key, remove their
-- stored credentials (encrypted private key), and delete every vault entry
-- they own. This is a destructive operation so it runs with the privileges of
-- the function owner (SECURITY DEFINER) to bypass RLS, and is locked down to
-- the authenticated user's own account via auth.uid().
create or replace function reset_vault()
returns void
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception 'Not authenticated';
  end if;

  -- Destroy the user's stored credentials (encrypted private key).
  delete from public.credentials
  where user_id = v_user_id;

  -- Destroy every vault entry owned by the user. This removes their unsent,
  -- sent and received entries. Values already delivered to other vaults live
  -- on vault entries owned by the receiving users (created when a trade is
  -- completed), so they are left untouched.
  delete from public.vault_entries
  where user_id = v_user_id;

  -- Reset the user's public key so the vault can be set up again from scratch.
  update public.users
  set public_key = null
  where id = v_user_id;
end;
$$ language plpgsql security definer;

comment on function reset_vault() is 'Delete the calling user''s vault entries and credentials and clear their public key';

-- Restrict execution to authenticated users only. Supabase grants EXECUTE to
-- public, anon, authenticated and service_role by default, so revoke the broad
-- grants before re-granting to authenticated.
revoke execute on function public.reset_vault() from public;
revoke execute on function public.reset_vault() from anon;
grant execute on function public.reset_vault() to authenticated;
