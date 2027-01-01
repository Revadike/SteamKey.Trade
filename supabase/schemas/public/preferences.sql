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
  app_columns text[] default array['title', 'type', 'quantity', 'retail_price', 'market_price', 'plus_one', 'cards', 'achievements', 'tradelists', 'wishlists', 'added_at']::text[],
  dark_mode boolean default true,
  dashboard_widgets widget[] default array['welcome', 'users_online', 'stats', 'trade_activity', 'bundles', 'changelog']::widget[],
  enabled_notifications notification[] default array['new_trade', 'accepted_trade', 'new_vault_entry', 'unread_messages', 'disputed_trade', 'resolved_trade']::notification[],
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
  -- or are supported virtual columns computed by the app table.
  if exists (
    select 1
    from unnest(new.app_columns) as col
    where col not in ('added_at', 'quantity', 'expiry', 'priority', 'playtime')
      and not exists (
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
