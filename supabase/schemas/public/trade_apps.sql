-- Create trade_apps table
create table trade_apps (
  trade_id uuid not null references trades(id) on delete cascade,
  app_id integer not null references apps(id) on delete cascade,
  collection_id text references collections(id) on delete set null default null,
  vault_entries uuid[] default null,
  user_id uuid not null references users(id) on delete cascade,
  mandatory boolean default false,
  selected boolean default false,
  total integer not null default 1,
  snapshot jsonb default null,
  updated_at timestamptz default null,
  created_at timestamptz default now(),
  primary key (trade_id, user_id, app_id)
);

-- Add table comment
comment on table trade_apps is 'Apps included in trades';

comment on column trade_apps.trade_id is 'Trade containing the app';
comment on column trade_apps.app_id is 'App included in the trade';
comment on column trade_apps.collection_id is 'Collection the app was selected from';
comment on column trade_apps.vault_entries is 'Vault entries assigned to fulfill the trade app';
comment on column trade_apps.user_id is 'Participant who owns the trade app';
comment on column trade_apps.mandatory is 'Whether the app must be included in the trade';
comment on column trade_apps.selected is 'Whether the app is selected for the trade';
comment on column trade_apps.total is 'Number of copies of the app included in the trade';
comment on column trade_apps.snapshot is 'App and collection tag snapshot captured when added';
comment on column trade_apps.updated_at is 'When the trade app was last updated';
comment on column trade_apps.created_at is 'When the trade app was created';

-- Create trigger function to handle mandatory selection
create or replace function trade_apps_handle_mandatory()
returns trigger
set search_path = ''
as $$
begin
  if new.mandatory = true then
    new.selected = true;
  end if;
  return new;
end;
$$ language plpgsql security invoker;

comment on function trade_apps_handle_mandatory() is 'Force mandatory trade apps to be selected';

-- Create trigger function to store app snapshot
create or replace function trade_apps_store_snapshot()
returns trigger
set search_path = ''
as $$
declare
  app_data jsonb;
  tag_data jsonb;
  filtered_app jsonb;
begin
  -- Initialize the snapshot JSON if null
  if new.snapshot is null then
    new.snapshot := jsonb_build_object();
  end if;

  -- Get the complete app data
  select row_to_json(a)::jsonb into app_data
  from public.apps a
  where a.id = new.app_id;

  -- Filter app data to only include relevant fields
  filtered_app := jsonb_build_object(
    'free', app_data->'free',
    'plus_one', app_data->'plus_one',
    'exfgls', app_data->'exfgls',
    'steamdeck', app_data->'steamdeck',
    'positive_reviews', app_data->'positive_reviews',
    'negative_reviews', app_data->'negative_reviews',
    'cards', app_data->'cards',
    'achievements', app_data->'achievements',
    'bundles', app_data->'bundles',
    'giveaways', app_data->'giveaways',
    'libraries', app_data->'libraries',
    'wishlists', app_data->'wishlists',
    'tradelists', app_data->'tradelists',
    'blacklists', app_data->'blacklists',
    'steam_packages', app_data->'steam_packages',
    'steam_bundles', app_data->'steam_bundles',
    'retail_price', app_data->'retail_price',
    'discounted_price', app_data->'discounted_price',
    'market_price', app_data->'market_price',
    'historical_low', app_data->'historical_low',
    'removed_as', app_data->'removed_as',
    'removed_at', app_data->'removed_at',
    'updated_at', app_data->'updated_at'
  );

  -- Store all public resolved stock and collection tags as typed objects
  select coalesce(jsonb_agg(jsonb_build_object(
    'tag_id', x.tag_id,
    'slug', x.slug,
    'scope', x.scope,
    'origin', x.origin,
    'value_number', x.value_number,
    'value_date', x.value_date,
    'value_text', x.value_text,
    'value_texts', x.value_texts
  )), '[]'::jsonb) into tag_data
  from (
    select
      st.tag_id,
      t.slug,
      t.scope::text as scope,
      st.source::text as origin,
      st.value_number,
      st.value_date,
      st.value_text,
      st.value_texts
    from public.stock_tags st
    join public.tags t on t.id = st.tag_id
    where st.user_id = new.user_id
      and st.app_id = new.app_id
      and not st.private

    union all

    select
      ct.tag_id,
      t.slug,
      t.scope::text as scope,
      'collection'::text as origin,
      ct.value_number,
      ct.value_date,
      ct.value_text,
      ct.value_texts
    from public.collection_tags ct
    join public.tags t on t.id = ct.tag_id
    where ct.collection_id = new.collection_id
      and ct.app_id = new.app_id
      and not ct.private
  ) x;

  -- Build the complete snapshot
  new.snapshot := jsonb_build_object(
    'app', filtered_app,
    'tags', tag_data
  );

  return new;
end;
$$ language plpgsql security invoker;

comment on function trade_apps_store_snapshot() is 'Store an app and resolved public tag snapshot when a trade app is added';

-- Create trigger function to validate field updates
create or replace function trade_apps_validate_updates()
returns trigger
set search_path = ''
as $$
begin
  -- Prevent updating certain fields. The owner may update the tags part of the
  -- snapshot (used when editing tags from the trade view).
  if new.trade_id != old.trade_id or 
    new.user_id != old.user_id or 
    new.app_id != old.app_id or 
    new.collection_id != old.collection_id or 
    (new.snapshot != old.snapshot and not (
      new.user_id = (select auth.uid())
      and new.snapshot is not null
      and new.snapshot ? 'tags'
      and (new.snapshot - 'tags') = (old.snapshot - 'tags')
    )) then
    raise exception 'Cannot update trade_id, user_id, app_id, collection_id, or snapshot';
  end if;

  -- Validate mandatory updates
  if new.mandatory != old.mandatory and (
    not exists (
      select 1 from public.trades
      where id = new.trade_id
      and status = 'pending'
      and sender_id = (select auth.uid())
    )
  ) then
    raise exception 'Only sender can update mandatory on pending trades';
  end if;

  -- Validate selected updates
  if new.selected != old.selected and (
    not exists (
      select 1 from public.trades
      where id = new.trade_id
      and status = 'pending'
      and receiver_id = (select auth.uid())
    )
  ) then
      raise exception 'Only receiver can update selected on pending trades';
  end if;

  -- Validate vault_entries updates
  if new.vault_entries is distinct from old.vault_entries then
    -- Only allow setting vault entries that are not yet traded
    if exists (
      select 1 from public.vault_entries ve
      where ve.id = any(new.vault_entries)
        and ve.trade_id is not null
    ) or (
    -- Only allow update if the trade is not completed
      exists (
        select 1 from public.trades
        where id = new.trade_id
        and status = 'completed'
      ) or
      new.user_id != (select auth.uid())
    ) then
      raise exception 'Invalid vault_entries update';
    end if;
  end if;

  return new;
end;
$$ language plpgsql;

comment on function trade_apps_validate_updates() is 'Validate immutable trade app fields and participant updates';

-- Prevent adding an app that the other trade participant has blacklisted.
-- AFTER insert avoids revalidating existing rows when an upsert updates selection.
create or replace function trade_apps_validate_blacklist()
returns trigger
set search_path = ''
as $$
begin
  if exists (
    with recursive partner_apps as (
      select
        case
          when t.sender_id = nr.user_id then t.receiver_id
          when t.receiver_id = nr.user_id then t.sender_id
        end as partner_id,
        nr.app_id
      from new_rows nr
      inner join public.trades t on t.id = nr.trade_id
      where (
        case
          when t.sender_id = nr.user_id then t.receiver_id
          when t.receiver_id = nr.user_id then t.sender_id
        end
      ) is not null
    ),
    blacklist_hierarchy as (
      select c.id as collection_id, c.user_id
      from public.collections c
      where c.user_id in (select distinct partner_id from partner_apps)
        and c.master = true
        and c.type = 'blacklist'
      union
      select cr.collection_id, bh.user_id
      from blacklist_hierarchy bh
      inner join public.collection_relations cr on cr.parent_id = bh.collection_id
    )
    select 1
    from partner_apps pa
    inner join blacklist_hierarchy bh on bh.user_id = pa.partner_id
    inner join public.collection_apps ca on ca.collection_id = bh.collection_id and ca.app_id = pa.app_id
  ) then
    raise exception 'One or more offered apps are blacklisted by the other trade participant';
  end if;

  return null;
end;
$$ language plpgsql security definer;

comment on function trade_apps_validate_blacklist() is 'Reject trade apps blacklisted by the other trade participant';

revoke execute on function public.trade_apps_validate_blacklist() from public, anon, authenticated;

-- Create triggers
create trigger trade_apps_validate_blacklist_trigger
after insert on trade_apps
referencing new table as new_rows
for each statement
execute function trade_apps_validate_blacklist();

create trigger trade_apps_ensure_app_exists
before insert on trade_apps
for each row
execute function ensure_app_exists();

create trigger trade_apps_handle_mandatory_trigger
before insert or update of mandatory on trade_apps
for each row
execute function trade_apps_handle_mandatory();

create trigger trade_apps_store_snapshot_trigger
before insert on trade_apps
for each row
execute function trade_apps_store_snapshot();

create trigger trade_apps_validate_updates_trigger
before update on trade_apps
for each row
execute function trade_apps_validate_updates();

-- Add date management triggers
create trigger trade_apps_update_dates
before update on trade_apps
for each row
execute function update_dates();

create trigger trade_apps_insert_dates
before insert on trade_apps
for each row
execute function insert_dates();

-- Create policies
alter table trade_apps enable row level security;

-- Allow read for all users
create policy trade_apps_select on trade_apps
for select
to authenticated, anon
using (true);

-- Allow creation with multiple conditions
create policy trade_apps_insert on trade_apps
for insert
to authenticated
with check (
  exists (
    select 1 from trades
    where
      id = trade_id
      and sender_id = (select auth.uid())
      and status = 'pending'
  )
  -- Require collection_id and ensure it belongs to the same user_id
  and collection_id is not null
  and exists (
    select 1 from collections
    where
      id = collection_id
      and user_id = user_id
  )
);

-- Allow update for your own trades
create policy trade_apps_update on trade_apps
for update
to authenticated
using (
  exists (
    select 1 from trades
    where
      id = trade_id
      and sender_id = (select auth.uid())
       or receiver_id = (select auth.uid())
  )
)
with check (
  exists (
    select 1 from trades
    where
      id = trade_id
      and sender_id = (select auth.uid())
       or receiver_id = (select auth.uid())
  )
);

-- Allow deletion with multiple conditions
create policy trade_apps_delete on trade_apps
for delete
to authenticated
using (
  exists (
    select 1 from trades
    where
      id = trade_id
      and sender_id = (select auth.uid())
      and status = 'pending'
  )
);