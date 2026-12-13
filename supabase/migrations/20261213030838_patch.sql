-- Tags belong to the apps that are in a collection, so drop them when the app
-- leaves it. Otherwise the rows stay behind invisibly and resurface as soon as
-- the app is added back.
create or replace function public.collection_apps_delete_tags()
returns trigger
set search_path = ''
as $$
begin
  delete from public.collection_tags
  where collection_id = old.collection_id
    and app_id = old.app_id;

  return null;
end;
$$ language plpgsql security definer;

drop trigger if exists collection_apps_after_delete_tags on public.collection_apps;
create trigger collection_apps_after_delete_tags
after delete on public.collection_apps
for each row
execute function public.collection_apps_delete_tags();

-- Clean up the rows left behind before this trigger existed.
delete from public.collection_tags ct
where not exists (
  select 1
  from public.collection_apps ca
  where ca.collection_id = ct.collection_id
    and ca.app_id = ct.app_id
);

-- The 'Count' tag means "unspent copies I own", so every collection in the
-- tradelist hierarchy (master and subcollections alike) has to show the same
-- number. Replaces the master-tradelist-only, delta-based update_vault_count.
create or replace function public.get_tradelist_collection_ids(p_user_id uuid)
returns setof text
set search_path = ''
as $$
with recursive hierarchy as (
  select id
  from public.collections
  where user_id = p_user_id
    and master = true
    and type = 'tradelist'

  union all

  select rel.collection_id
  from public.collection_relations rel
  inner join hierarchy h on rel.parent_id = h.id
)
select id from hierarchy;
$$ language sql stable security invoker;

create or replace function public.sync_vault_count(p_user_id uuid, p_app_id integer)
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

create or replace function public.vault_entries_handle_vault_count()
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

-- An app that joins a tradelist collection immediately takes on the vault count.
create or replace function public.collection_apps_sync_vault_count()
returns trigger
set search_path = ''
as $$
declare
  v_user_id uuid;
begin
  select user_id into v_user_id
  from public.collections
  where id = new.collection_id;

  if v_user_id is not null then
    perform public.sync_vault_count(v_user_id, new.app_id);
  end if;

  return null;
end;
$$ language plpgsql security definer;

drop trigger if exists collection_apps_after_insert_vault_count on public.collection_apps;
create trigger collection_apps_after_insert_vault_count
after insert on public.collection_apps
for each row
execute function public.collection_apps_sync_vault_count();

create or replace function public.sync_vault_counts_on_pref_update()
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

drop function if exists public.update_vault_count(uuid, integer, integer);

-- Vault tracking now maintains the Count tag in every tradelist collection, so the
-- manual decrement must skip all of them instead of only the master tradelist.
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

      -- Vault count tracking already updated the tag in every tradelist collection
      if not (
        not coalesce(v_trade.sender_vaultless, false)
        and coalesce(v_track_copies, false)
        and v_app.collection_id in (select public.get_tradelist_collection_ids(v_user_id))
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