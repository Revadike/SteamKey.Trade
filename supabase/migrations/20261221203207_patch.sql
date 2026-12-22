-- Trade app snapshots store collection tags as an array so the trade view can
-- render them. Existing snapshots stored a single tag object (or null); backfill
-- them from the current collection tags and allow the owner to update the tags
-- part of the snapshot when editing tags from the trade view.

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

  -- Store all collection tags as an array
  select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) into tag_data
  from public.collection_tags t
  where t.collection_id = new.collection_id
  and t.app_id = new.app_id;

  -- Build the complete snapshot
  new.snapshot := jsonb_build_object(
    'app', filtered_app,
    'tags', tag_data
  );

  return new;
end;
$$ language plpgsql security invoker;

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

alter table public.trade_apps disable trigger trade_apps_validate_updates_trigger;

-- Replace legacy single-object/null tags with the current collection tags array
update public.trade_apps ta
set snapshot = jsonb_set(
  ta.snapshot,
  '{tags}',
  coalesce((
    select jsonb_agg(to_jsonb(t))
    from public.collection_tags t
    where t.collection_id = ta.collection_id
    and t.app_id = ta.app_id
  ), '[]'::jsonb)
)
where ta.snapshot is not null
and (ta.snapshot->'tags' is null or jsonb_typeof(ta.snapshot->'tags') <> 'array');

alter table public.trade_apps enable trigger trade_apps_validate_updates_trigger;
