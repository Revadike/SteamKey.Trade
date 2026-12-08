-- Collections can now follow completed trades for users that do not track their
-- keys in the vault, so this is a separate opt-in next to the Steam syncs.
alter table public.preferences
  add column automatic_trade_sync boolean default false;
-- Remove an app from the master wishlist once it is added to the master library,
-- so owned apps stop showing up as wished for. Only entries added by a sync are
-- removed; entries the user added by hand are kept.
create or replace function public.collection_apps_sync_wishlist()
returns trigger
set search_path = ''
as $$
declare
  v_user_id uuid;
begin
  select c.user_id into v_user_id
  from public.collections c
  where c.id = new.collection_id
    and c.master = true
    and c.type = 'library';

  if v_user_id is null or not exists (
    select 1 from public.preferences
    where user_id = v_user_id and automatic_trade_sync = true
  ) then
    return null;
  end if;

  delete from public.collection_apps ca
  using public.collections c
  where ca.collection_id = c.id
    and c.user_id = v_user_id
    and c.master = true
    and c.type = 'wishlist'
    and ca.app_id = new.app_id
    and ca.source = 'sync';

  return null;
end;
$$ language plpgsql security definer;

create trigger collection_apps_after_insert_sync_wishlist
after insert on collection_apps
for each row
execute function public.collection_apps_sync_wishlist();

-- Create trigger function to sync both participants' master collections with a completed trade
create or replace function public.trades_sync_collections(p_trade_id uuid)
returns void
set search_path = ''
as $$
declare
  v_trade public.trades%rowtype;
  v_user_id uuid;
  v_partner_id uuid;
  v_update_collections boolean;
  v_track_copies boolean;
  v_master_tradelist_id text;
  v_app_id integer;
  v_app record;
  v_count_tag_id integer;
  v_count integer;
begin
  select * into v_trade from public.trades where id = p_trade_id;

  if v_trade.id is null or v_trade.status != 'completed' then
    return;
  end if;

  for v_user_id, v_partner_id in
    select v_trade.sender_id, v_trade.receiver_id
    union all
    select v_trade.receiver_id, v_trade.sender_id
  loop
    select automatic_trade_sync, track_vault_copies into v_update_collections, v_track_copies
    from public.preferences
    where user_id = v_user_id;

    -- Skip users that did not opt in to automatic collection updates
    if not coalesce(v_update_collections, false) then
      continue;
    end if;

    select id into v_master_tradelist_id
    from public.collections
    where user_id = v_user_id and master = true and type = 'tradelist';

    -- Received apps are owned now: add them to the library and stop wishing for them
    for v_app_id in
      select ta.app_id
      from public.trade_apps ta
      where ta.trade_id = p_trade_id
        and ta.user_id = v_partner_id
        and ta.selected = true
    loop
      insert into public.collection_apps (collection_id, app_id, source)
      select c.id, v_app_id, 'sync'
      from public.collections c
      where c.user_id = v_user_id and c.master = true and c.type = 'library'
      on conflict do nothing;

      delete from public.collection_apps ca
      using public.collections c
      where ca.collection_id = c.id
        and c.user_id = v_user_id
        and c.master = true
        and c.type = 'wishlist'
        and ca.app_id = v_app_id;
    end loop;

    -- Apps handed over leave the tradelist they were offered from
    for v_app in
      select
        ta.app_id,
        coalesce(ta.total, 1) as total,
        case
          when exists (
            select 1 from public.collections c
            where c.id = ta.collection_id and c.user_id = v_user_id
          ) then ta.collection_id
          else v_master_tradelist_id
        end as collection_id
      from public.trade_apps ta
      where ta.trade_id = p_trade_id
        and ta.user_id = v_user_id
        and ta.selected = true
    loop
      if v_app.collection_id is null then
        continue;
      end if;

      -- The 'Count' tag tracks how many copies are still available
      select
        t.id,
        case when trim(ct.body) ~ '^[0-9]+$' then trim(ct.body)::integer end
      into v_count_tag_id, v_count
      from public.tags t
      left join public.collection_tags ct
        on ct.tag_id = t.id
        and ct.collection_id = v_app.collection_id
        and ct.app_id = v_app.app_id
      where t.title = 'Count';

      -- Vault count tracking already decremented the master tradelist count
      if not (
        not coalesce(v_trade.sender_vaultless, false)
        and coalesce(v_track_copies, false)
        and v_app.collection_id = v_master_tradelist_id
      ) and v_count is not null then
        v_count := v_count - v_app.total;

        if v_count > 0 then
          update public.collection_tags
          set body = v_count::text
          where collection_id = v_app.collection_id
            and app_id = v_app.app_id
            and tag_id = v_count_tag_id;
        else
          delete from public.collection_tags
          where collection_id = v_app.collection_id
            and app_id = v_app.app_id
            and tag_id = v_count_tag_id;
        end if;
      end if;

      -- Drop the app once the last copy is gone
      if coalesce(v_count, 0) <= 0 then
        delete from public.collection_apps
        where collection_id = v_app.collection_id
          and app_id = v_app.app_id;
      end if;
    end loop;
  end loop;
end;
$$ language plpgsql security definer;

-- Only the trade completion trigger should run this, clients must not call it
revoke execute on function public.trades_sync_collections(uuid) from public;
revoke execute on function public.trades_sync_collections(uuid) from anon;
revoke execute on function public.trades_sync_collections(uuid) from authenticated;

-- Create trigger function to handle if a trade is completed
create or replace function public.trades_handle_completed()
returns trigger
set search_path = ''
as $$
declare
  v_new_vault_entry public.vault_entries%rowtype;
  v_vault_entry public.vault_entries%rowtype;
  v_user_id uuid;
  v_app_id integer;
  v_master_tradelist_id text;
  v_count integer;
  v_selected_apps integer[];
  v_vault_entry_id uuid;
begin
  -- Skip if the trade is not completed, we are done
  if new.status != 'completed' then
    return new;
  end if;
  -- We assume that the trade is valid (checked in the status change trigger)

  -- Vault entries are only exchanged when both sides trade on-platform
  if new.sender_vaultless = false then
    -- Create received vault entries for each selected app and each vault entry in the array
    for v_vault_entry_id in
      select unnest(ta.vault_entries) as vault_entry_id
      from public.trade_apps ta
      where ta.trade_id = new.id
        and ta.selected = true
        and ta.vault_entries is not null
    loop
      select * into v_vault_entry from public.vault_entries where id = v_vault_entry_id;
      -- Create new vault entry
      insert into public.vault_entries (
        user_id,
        type,
        app_id,
        trade_id
      ) values (
        case
        when v_vault_entry.user_id = new.sender_id then new.receiver_id
        else new.sender_id
        end,
        v_vault_entry.type,
        v_vault_entry.app_id,
        new.id
      ) returning * into v_new_vault_entry;

      -- Copy vault value from original entry to the new entry
      insert into public.vault_values (
        vault_entry_id,
        receiver_id,
        value
      )
      select
        v_new_vault_entry.id as vault_entry_id,
        receiver_id,
        value
      from public.vault_values
      where vault_entry_id = v_vault_entry.id
      and receiver_id = v_new_vault_entry.user_id;

      -- Update the original entry with the completed trade ID (marking it as sent)
      update public.vault_entries
      set trade_id = new.id
      where id = v_vault_entry.id;
    end loop;

    -- Sync master tradelists for both users
    for v_user_id in select unnest(array[new.sender_id, new.receiver_id]) loop
      -- Get all apps this user traded away in this trade
      select array_agg(ta.app_id) into v_selected_apps
      from public.trade_apps ta
      join public.vault_entries ve on ve.id = any(ta.vault_entries)
      where ta.trade_id = new.id
        and ta.selected = true
        and ve.user_id = v_user_id;

      if v_selected_apps is not null then
        -- Find the user's master tradelist
        select id into v_master_tradelist_id
        from public.collections
        where user_id = v_user_id and master = true and type = 'tradelist';

        if v_master_tradelist_id is not null then
          -- For each app, check if user has any more available in their vault
          foreach v_app_id in array v_selected_apps loop
            select count(*) into v_count
            from public.vault_entries
            where user_id = v_user_id
              and app_id = v_app_id
              and trade_id is null;

            if v_count = 0 then
              -- Remove from master tradelist if collection_apps entry is of type 'sync'
              delete from public.collection_apps
              where collection_id = v_master_tradelist_id
                and app_id = v_app_id
                and source = 'sync';
            end if;
          end loop;
        end if;
      end if;
    end loop;
  end if;

  perform public.trades_sync_collections(new.id);

  return new;
end;
$$ language plpgsql security definer;
