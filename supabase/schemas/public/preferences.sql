-- Create widget type enum
create type widget as enum (
  'welcome', 'stats', 'trade_activity', 'users_online', 'bundles', 'changelog'
);

-- Create preferences table
create table preferences (
  user_id uuid primary key references users(id) on delete cascade,
  app_links jsonb default '[
    {"title":"Homepage","url":"{website}"},
    {"title":"Steam Store","url":"https://store.steampowered.com/app/{appid}"},
    {"title":"Steam Community","url":"https://steamcommunity.com/app/{appid}"},
    {"title":"SteamDB","url":"https://steamdb.info/app/{appid}/"},
    {"title":"GG.deals","url":"https://gg.deals/steam/app/{appid}/"}
  ]'::jsonb,
  app_columns text[] default array['title', 'type', 'retail_price', 'market_price', 'plus_one', 'cards', 'achievements', 'tradelists', 'wishlists']::text[],
  dark_mode boolean default true,
  dashboard_widgets widget[] default array['welcome', 'users_online', 'stats', 'trade_activity', 'bundles', 'changelog']::widget[],
  enabled_notifications notification[] default array['new_trade', 'accepted_trade', 'new_vault_entry', 'unread_messages', 'disputed_trade', 'resolved_trade']::notification[],
  track_vault_copies boolean default false,
  automatic_library_sync boolean default true,
  automatic_wishlist_sync boolean default true,
  automatic_trade_sync boolean default false,
  incoming_criteria jsonb default '{
    "collections": {"only":[],"except":[]},
    "tags": {"only":[],"except":[]},
    "apps": {"only":[],"except":[]}
  }'::jsonb,
  export_formats jsonb default '[]'::jsonb,
  tutorial_step integer default null,
  updated_at timestamptz default null,
  created_at timestamptz default now()
);

-- Add table comment
comment on table preferences is 'User preferences and settings';

comment on column preferences.user_id is 'User owning these preferences';
comment on column preferences.app_links is 'App link templates shown in app tables';
comment on column preferences.app_columns is 'App columns shown in app tables';
comment on column preferences.dark_mode is 'Whether the user prefers dark mode';
comment on column preferences.dashboard_widgets is 'Dashboard widgets displayed on the homepage';
comment on column preferences.enabled_notifications is 'Notification types the user wants to receive';
comment on column preferences.track_vault_copies is 'Whether the database manages Count tags from unspent vault copies';
comment on column preferences.automatic_library_sync is 'Whether the user''s Steam library syncs automatically';
comment on column preferences.automatic_wishlist_sync is 'Whether the user''s Steam wishlist syncs automatically';
comment on column preferences.automatic_trade_sync is 'Whether collections update automatically after trades';
comment on column preferences.incoming_criteria is 'Saved criteria for filtering incoming trade offers';
comment on column preferences.export_formats is 'Saved collection export format presets';
comment on column preferences.tutorial_step is 'Guided first-time tour progress: null/0 not started, positive step index, -1 completed, -2 skipped';
comment on column preferences.updated_at is 'When the preferences were last updated';
comment on column preferences.created_at is 'When the preferences were created';

-- Validate export formats
alter table preferences
add constraint preferences_export_formats_array_check
check (export_formats is null or jsonb_typeof(export_formats) = 'array');

-- Create trigger function to validate app_columns columns
create or replace function preferences_validate_app_columns()
returns trigger
set search_path = ''
as $$
begin
  -- Check if all values in app_columns exist as column names in the apps table
  if exists (
    select 1
    from unnest(new.app_columns) as col
    where not exists (
      select 1
      from information_schema.columns
      where table_schema = 'public'
      and table_name = 'apps'
      and column_name = col
    )
  ) then
    raise exception 'app_columns array contains invalid column names';
  end if;

  return new;
end;
$$ language plpgsql security definer;

comment on function preferences_validate_app_columns() is 'Validate that preferred app columns exist on the apps table';

-- Create trigger
create trigger preferences_validate_app_columns_trigger
before insert or update on preferences
for each row
execute function preferences_validate_app_columns();

-- Add date management triggers
create trigger preferences_update_dates
before update on preferences
for each row
execute function update_dates();

create trigger preferences_insert_dates
before insert on preferences
for each row
execute function insert_dates();

-- Function to sync vault counts when track_vault_copies is enabled/disabled
create or replace function sync_vault_counts_on_pref_update()
returns trigger
set search_path = ''
as $$
declare
  v_user_id uuid := new.user_id;
  v_tag_id integer;
  v_app_id integer;
begin
  -- Find tag id for 'Count' tag, offered in tradelists
  select id into v_tag_id from public.tags where title = 'Count';
  if v_tag_id is null then
    return null;
  else
    -- Make sure tradelists offer the tag
    update public.tags set types = types || 'tradelist'::public.tag_type where id = v_tag_id and not ('tradelist' = any(types));
  end if;

  if new.track_vault_copies and not old.track_vault_copies then
    -- Enabled: the database takes over the tag
    for v_app_id in select distinct app_id from public.vault_entries where user_id = v_user_id and trade_id is null loop
      perform public.sync_vault_count(v_user_id, v_app_id);
    end loop;
  elsif not new.track_vault_copies and old.track_vault_copies then
    -- Disabled: the user owns the tag again, so drop what the database tracked
    for v_app_id in select distinct app_id from public.vault_entries where user_id = v_user_id loop
      delete from public.collection_tags
      where tag_id = v_tag_id
        and app_id = v_app_id
        and collection_id in (select public.get_tradelist_collection_ids(v_user_id));
    end loop;
  end if;
  return null;
end;
$$ language plpgsql security definer;

comment on function sync_vault_counts_on_pref_update() is 'Initialize or clear database-managed Count tags when vault copy tracking changes';

create trigger sync_vault_counts_on_pref_update_trigger
after update of track_vault_copies on preferences
for each row
when (old.track_vault_copies is distinct from new.track_vault_copies)
execute function sync_vault_counts_on_pref_update();

-- Enable RLS
alter table preferences enable row level security;

-- Allow read access for all
create policy preferences_select
on preferences
for select
to authenticated, anon
using (true);

-- Allow creation for yourself only
create policy preferences_insert
on preferences
for insert
to authenticated
with check ((select auth.uid()) = user_id);

-- Allow update for yourself only
create policy preferences_update
on preferences
for update
to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

-- Disallow deletion for all users
