-- Scale collection filtering, matching, and blacklist checks for huge collections.
-- Uses PK probes on collection_apps (collection_id, app_id), POST-body app ID
-- filters in get_collection_filtered_apps, and statement-level triggers instead of
-- per-row work or full-collection JSON round-trips.

drop function if exists public.get_master_collections_apps(uuid, public.collection_apps_source, public.collection_type[]);
drop function if exists public.get_collection_filtered_apps(text[], text[], boolean, integer[]);

-- Create function to get all apps in a user's master collections
create or replace function get_master_collections_apps(
  p_user_id uuid,
  p_source collection_apps_source default null,
  p_types collection_type[] default null,
  p_app_ids integer[] default null
)
returns table (
  tradelist json,
  wishlist json,
  library json,
  blacklist json
)
set search_path = ''
as $$
begin
  if p_app_ids is not null and cardinality(p_app_ids) = 0 then
    return query select null::json, null::json, null::json, null::json;
    return;
  end if;

  if p_app_ids is null then
    return query
    with recursive collection_hierarchy as (
      -- Find the user's master collections for the specified types
      select id, type
      from public.collections
      where user_id = p_user_id
        and master = true
        and type in ('tradelist', 'wishlist', 'library', 'blacklist')
        and (p_types is null or type = any(p_types))

      union

      -- Recursively find all child collections through collection_relations
      select cr.collection_id, ch.type
      from public.collection_relations cr
      inner join collection_hierarchy ch on cr.parent_id = ch.id
    )
    select
      -- Aggregate app_ids for each type into a JSON array, filtered by source if provided
      (select json_agg(distinct app_id) from public.collection_apps
       where collection_id in (select id from collection_hierarchy where type = 'tradelist')
         and (p_source is null or source = p_source)) as tradelist,
      (select json_agg(distinct app_id) from public.collection_apps
       where collection_id in (select id from collection_hierarchy where type = 'wishlist')
         and (p_source is null or source = p_source)) as wishlist,
      (select json_agg(distinct app_id) from public.collection_apps
       where collection_id in (select id from collection_hierarchy where type = 'library')
         and (p_source is null or source = p_source)) as library,
      (select json_agg(distinct app_id) from public.collection_apps
       where collection_id in (select id from collection_hierarchy where type = 'blacklist')
         and (p_source is null or source = p_source)) as blacklist;
  else
    -- Branch on non-null p_app_ids so PostgreSQL uses the (collection_id, app_id) PK index
    return query
    with recursive collection_hierarchy as (
      select id, type
      from public.collections
      where user_id = p_user_id
        and master = true
        and type in ('tradelist', 'wishlist', 'library', 'blacklist')
        and (p_types is null or type = any(p_types))

      union

      select cr.collection_id, ch.type
      from public.collection_relations cr
      inner join collection_hierarchy ch on cr.parent_id = ch.id
    )
    select
      (select json_agg(distinct app_id) from public.collection_apps
       where collection_id in (select id from collection_hierarchy where type = 'tradelist')
         and app_id = any(p_app_ids)
         and (p_source is null or source = p_source)) as tradelist,
      (select json_agg(distinct app_id) from public.collection_apps
       where collection_id in (select id from collection_hierarchy where type = 'wishlist')
         and app_id = any(p_app_ids)
         and (p_source is null or source = p_source)) as wishlist,
      (select json_agg(distinct app_id) from public.collection_apps
       where collection_id in (select id from collection_hierarchy where type = 'library')
         and app_id = any(p_app_ids)
         and (p_source is null or source = p_source)) as library,
      (select json_agg(distinct app_id) from public.collection_apps
       where collection_id in (select id from collection_hierarchy where type = 'blacklist')
         and app_id = any(p_app_ids)
         and (p_source is null or source = p_source)) as blacklist;
  end if;
end;
$$ language plpgsql stable security invoker;

comment on function get_master_collections_apps(uuid, public.collection_apps_source, public.collection_type[], integer[]) is 'Return app IDs grouped by a user''s master tradelist, wishlist, library, and blacklist, optionally limited to p_types and p_app_ids';

-- Get apps filtered by collection inclusion/exclusion rules.
-- Runs with caller privileges so RLS controls collection and collection_apps visibility.
create or replace function get_collection_filtered_apps(
  p_only_collection_ids text[] default null,
  p_exclude_collection_ids text[] default null,
  p_any_collections boolean default false,
  p_include_app_ids integer[] default null,
  p_exclude_app_ids integer[] default null,
  p_only_app_ids integer[] default null,
  p_base_collection_ids text[] default null
)
returns setof public.apps
set search_path = ''
as $$
declare
  v_only_scope text[];
  v_exclude_scope text[];
  v_base_scope text[];
  v_include_ids integer[];
  v_exclude_ids integer[];
  v_only_app_ids integer[];
  v_only_count integer;
  v_exclude_count integer;
  v_base_count integer;
  v_include_count integer;
  v_exclude_app_count integer;
  v_only_app_count integer;
  v_any boolean := coalesce(p_any_collections, false);
  v_where text := '';
  v_from text;
  v_exists_chain text := '';
  v_sql text;
begin
  select coalesce(array_agg(distinct id order by id), array[]::integer[])
  into v_exclude_ids
  from unnest(coalesce(p_exclude_app_ids, array[]::integer[])) as ex(id)
  where id is not null;

  select coalesce(array_agg(distinct id order by id), array[]::integer[])
  into v_only_app_ids
  from unnest(coalesce(p_only_app_ids, array[]::integer[])) as oa(id)
  where id is not null;

  if p_only_app_ids is not null and cardinality(v_only_app_ids) = 0 then
    return;
  end if;

  select coalesce(array_agg(distinct c.id order by c.id), array[]::text[])
  into v_base_scope
  from unnest(coalesce(p_base_collection_ids, array[]::text[])) as base(id)
  inner join public.collections c on c.id = base.id;

  select coalesce(array_agg(distinct id order by id), array[]::integer[])
  into v_include_ids
  from unnest(coalesce(p_include_app_ids, array[]::integer[])) as inc(id)
  where id is not null;

  if p_base_collection_ids is not null
    and cardinality(p_base_collection_ids) > 0
    and cardinality(v_base_scope) = 0
    and cardinality(v_include_ids) = 0
  then
    return;
  end if;

  with recursive only_scope(collection_id) as (
    select c.id
    from unnest(coalesce(p_only_collection_ids, array[]::text[])) as root(id)
    inner join public.collections c on c.id = root.id

    union

    select child.id
    from only_scope os
    inner join public.collection_relations rel on rel.parent_id = os.collection_id
    inner join public.collections child on child.id = rel.collection_id
  )
  select coalesce(array_agg(collection_id order by collection_id), array[]::text[])
  into v_only_scope
  from only_scope;

  with recursive exclude_scope(collection_id) as (
    select c.id
    from unnest(coalesce(p_exclude_collection_ids, array[]::text[])) as root(id)
    inner join public.collections c on c.id = root.id

    union

    select child.id
    from exclude_scope es
    inner join public.collection_relations rel on rel.parent_id = es.collection_id
    inner join public.collections child on child.id = rel.collection_id
  )
  select coalesce(array_agg(collection_id order by collection_id), array[]::text[])
  into v_exclude_scope
  from exclude_scope;

  v_only_count := coalesce(cardinality(v_only_scope), 0);
  v_exclude_count := coalesce(cardinality(v_exclude_scope), 0);
  v_base_count := coalesce(cardinality(v_base_scope), 0);
  v_include_count := coalesce(cardinality(v_include_ids), 0);
  v_exclude_app_count := coalesce(cardinality(v_exclude_ids), 0);
  v_only_app_count := coalesce(cardinality(v_only_app_ids), 0);

  -- Parameters passed via USING:
  -- $1 = v_only_scope, $2 = v_exclude_scope, $3 = v_include_ids,
  -- $4 = v_exclude_ids, $5 = v_only_app_ids, $6 = v_base_scope

  if v_exclude_count > 0 then
    v_where := 'not exists (select 1 from public.collection_apps ex where ex.collection_id = any($2) and ex.app_id = a.id)';
  end if;

  if v_exclude_app_count > 0 then
    v_where := case when v_where = '' then '' else v_where || ' and ' end
      || 'not exists (select 1 from unnest($4) as exa(app_id) where exa.app_id = a.id)';
  end if;

  -- Build the driving candidate set without interpolating large arrays as SQL text.
  if v_base_count > 0 then
    -- Base collection context (direct members plus staged include IDs), intersected with optional filter collections.
    v_from := 'with candidate as ('
      || 'select distinct ca.app_id from public.collection_apps ca where ca.collection_id = any($6)'
      || case when v_include_count > 0 then ' union select inc.app_id from unnest($3) as inc(app_id)' else '' end
      || ') select a.* from candidate c join public.apps a on a.id = c.app_id'
      || case when v_only_app_count > 0 then ' inner join unnest($5) as oa(app_id) on oa.app_id = a.id' else '' end;

    if v_only_count > 0 then
      if v_any or v_only_count = 1 then
        v_where := 'exists (select 1 from public.collection_apps fo where fo.collection_id = any($1) and fo.app_id = a.id)'
          || case when v_where <> '' then ' and ' || v_where else '' end;
      elsif v_only_count <= 20 then
        for i in 1..v_only_count loop
          if i > 1 then
            v_exists_chain := v_exists_chain || ' and ';
          end if;
          v_exists_chain := v_exists_chain || format(
            'exists (select 1 from public.collection_apps fo%s where fo%s.collection_id = $1[%s] and fo%s.app_id = a.id)',
            i, i, i, i
          );
        end loop;
        v_where := '(' || v_exists_chain || ')'
          || case when v_where <> '' then ' and ' || v_where else '' end;
      else
        v_where := format(
          '(select count(distinct fo.collection_id) from public.collection_apps fo where fo.collection_id = any($1) and fo.app_id = a.id) = %s',
          v_only_count
        ) || case when v_where <> '' then ' and ' || v_where else '' end;
      end if;
    end if;

    v_sql := v_from || case when v_where <> '' then ' where ' || v_where else '' end;

  elsif v_only_count = 0 and v_only_app_count > 0 then
    -- Specific app IDs with no limiting collections: drive directly from the app ID list.
    v_sql := 'select a.* from unnest($5) as oa(app_id) inner join public.apps a on a.id = oa.app_id'
      || case when v_where <> '' then ' where ' || v_where else '' end;

  elsif v_only_count = 0 then
    -- No visible limiting collections means every app is a candidate.
    v_sql := 'select a.* from public.apps a'
      || case when v_where <> '' then ' where ' || v_where else '' end;

  elsif v_any or v_only_count = 1 then
    -- Union/any matches: scan the scoped collection_apps rows with the index.
    v_sql := 'with candidate as ('
      || 'select distinct ca.app_id from public.collection_apps ca where ca.collection_id = any($1)'
      || case when v_include_count > 0 then ' union select inc.app_id from unnest($3) as inc(app_id)' else '' end
      || ') select a.* from candidate c join public.apps a on a.id = c.app_id'
      || case when v_only_app_count > 0 then ' inner join unnest($5) as oa(app_id) on oa.app_id = a.id' else '' end
      || case when v_where <> '' then ' where ' || v_where else '' end;

  elsif v_only_count <= 20 then
    -- Small intersections: an EXISTS chain lets the planner probe each
    -- collection through the (collection_id, app_id) primary key.
    for i in 1..v_only_count loop
      if i > 1 then
        v_exists_chain := v_exists_chain || ' and ';
      end if;
      v_exists_chain := v_exists_chain || format(
        'exists (select 1 from public.collection_apps ca%s where ca%s.collection_id = $1[%s] and ca%s.app_id = a.id)',
        i, i, i, i
      );
    end loop;

    v_exists_chain := '(' || v_exists_chain || ')';
    if v_include_count > 0 then
      v_exists_chain := '(' || v_exists_chain || ' or a.id = any($3))';
    end if;

    v_sql := 'select a.* from public.apps a'
      || case when v_only_app_count > 0 then ' inner join unnest($5) as oa(app_id) on oa.app_id = a.id' else '' end
      || ' where ' || v_exists_chain
      || case when v_where <> '' then ' and ' || v_where else '' end;

  else
    -- Large intersections: group collection_apps once instead of probing per app.
    v_sql := format(
      'with matching as (
        select ca.app_id
        from public.collection_apps ca
        where ca.collection_id = any($1)
        group by ca.app_id
        having count(distinct ca.collection_id) = %s%s
      )
      select a.*
      from matching m
      join public.apps a on a.id = m.app_id%s%s',
      v_only_count,
      case when v_include_count > 0 then ' union select inc.app_id from unnest($3) as inc(app_id)' else '' end,
      case when v_only_app_count > 0 then ' inner join unnest($5) as oa(app_id) on oa.app_id = a.id' else '' end,
      case when v_where <> '' then ' where ' || v_where else '' end
    );
  end if;

  return query execute v_sql
    using v_only_scope, v_exclude_scope, v_include_ids, v_exclude_ids, v_only_app_ids, v_base_scope;
end;
$$ language plpgsql stable security invoker;

comment on function get_collection_filtered_apps(text[], text[], boolean, integer[], integer[], integer[], text[]) is 'Return apps filtered by base, included, and excluded collection hierarchies, with optional app ID filters';

revoke execute on function public.get_collection_filtered_apps(text[], text[], boolean, integer[], integer[], integer[], text[]) from public, anon, authenticated;
grant execute on function public.get_collection_filtered_apps(text[], text[], boolean, integer[], integer[], integer[], text[]) to anon, authenticated, service_role;

-- Statement-level trigger function to update app statistics on collection changes
create or replace function collection_apps_update_app_stats()
returns trigger
set search_path = ''
as $$
declare
  v_sign integer := case when tg_op = 'INSERT' then 1 else -1 end;
begin
  -- Update user/steam counters separately from bundles/giveaways so user collection
  -- writes never trigger apps_manage_collections_trigger (UPDATE OF ..., bundles, giveaways).
  with deltas as (
    select
      cr.app_id,
      count(*) filter (where c.type = 'library') * v_sign      as d_libraries,
      count(*) filter (where c.type = 'wishlist') * v_sign     as d_wishlists,
      count(*) filter (where c.type = 'tradelist') * v_sign    as d_tradelists,
      count(*) filter (where c.type = 'blacklist') * v_sign    as d_blacklists,
      count(*) filter (where c.type = 'steampackage') * v_sign as d_steam_packages,
      count(*) filter (where c.type = 'steambundle') * v_sign  as d_steam_bundles
    from changed_rows cr
    inner join public.collections c on c.id = cr.collection_id
    where (c.type in ('library', 'wishlist', 'tradelist', 'blacklist') and c.master = true)
       or (c.type in ('steampackage', 'steambundle') and c.user_id is null)
    group by cr.app_id
  )
  update public.apps a
  set
    libraries      = case when d.d_libraries <> 0 then greatest(0, coalesce(a.libraries, 0) + d.d_libraries) else a.libraries end,
    wishlists      = case when d.d_wishlists <> 0 then greatest(0, coalesce(a.wishlists, 0) + d.d_wishlists) else a.wishlists end,
    tradelists     = case when d.d_tradelists <> 0 then greatest(0, coalesce(a.tradelists, 0) + d.d_tradelists) else a.tradelists end,
    blacklists     = case when d.d_blacklists <> 0 then greatest(0, coalesce(a.blacklists, 0) + d.d_blacklists) else a.blacklists end,
    steam_packages = case when d.d_steam_packages <> 0 then greatest(0, coalesce(a.steam_packages, 0) + d.d_steam_packages) else a.steam_packages end,
    steam_bundles  = case when d.d_steam_bundles <> 0 then greatest(0, coalesce(a.steam_bundles, 0) + d.d_steam_bundles) else a.steam_bundles end
  from deltas d
  where a.id = d.app_id;

  with bundle_deltas as (
    select
      cr.app_id,
      count(*) filter (where c.type = 'bundle') * v_sign   as d_bundles,
      count(*) filter (where c.type = 'giveaway') * v_sign as d_giveaways
    from changed_rows cr
    inner join public.collections c on c.id = cr.collection_id
    where c.type in ('bundle', 'giveaway')
      and c.user_id is null
    group by cr.app_id
  )
  update public.apps a
  set
    bundles   = case when d.d_bundles <> 0 then greatest(0, coalesce(a.bundles, 0) + d.d_bundles) else a.bundles end,
    giveaways = case when d.d_giveaways <> 0 then greatest(0, coalesce(a.giveaways, 0) + d.d_giveaways) else a.giveaways end
  from bundle_deltas d
  where a.id = d.app_id;

  return null; -- This is an AFTER trigger, so the return value is ignored
end;
$$ language plpgsql security definer;

comment on function collection_apps_update_app_stats() is 'Adjust app collection counters when a collection membership changes';

drop trigger if exists collection_apps_after_insert on public.collection_apps;
drop trigger if exists collection_apps_after_delete on public.collection_apps;
drop trigger if exists collection_apps_after_insert_sync_wishlist on public.collection_apps;

create trigger collection_apps_after_insert
after insert on collection_apps
referencing new table as changed_rows
for each statement
execute function collection_apps_update_app_stats();

create trigger collection_apps_after_delete
after delete on collection_apps
referencing old table as changed_rows
for each statement
execute function collection_apps_update_app_stats();

-- Remove an app from the master wishlist once it is added to the master library,
-- so owned apps stop showing up as wished for. Only entries added by a sync are
-- removed; entries the user added by hand are kept.
create or replace function collection_apps_sync_wishlist()
returns trigger
set search_path = ''
as $$
begin
  with library_inserts as (
    select cr.app_id, lib.user_id
    from changed_rows cr
    inner join public.collections lib
      on lib.id = cr.collection_id
      and lib.master = true
      and lib.type = 'library'
    inner join public.preferences p
      on p.user_id = lib.user_id
      and p.automatic_trade_sync = true
  )
  delete from public.collection_apps ca
  using public.collections wl, library_inserts li
  where ca.collection_id = wl.id
    and wl.user_id = li.user_id
    and wl.master = true
    and wl.type = 'wishlist'
    and ca.app_id = li.app_id
    and ca.source = 'sync';

  return null;
end;
$$ language plpgsql security definer;

comment on function collection_apps_sync_wishlist() is 'Remove a synced wishlist entry after the app is added to the master library';

create trigger collection_apps_after_insert_sync_wishlist
after insert on collection_apps
referencing new table as changed_rows
for each statement
execute function collection_apps_sync_wishlist();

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

drop trigger if exists trade_apps_validate_blacklist_trigger on public.trade_apps;
create trigger trade_apps_validate_blacklist_trigger
after insert on trade_apps
referencing new table as new_rows
for each statement
execute function public.trade_apps_validate_blacklist();

-- Recompute a single user's flattened public tradelist or wishlist array.
-- Trigger-only helper: clients must not call this directly.
create or replace function refresh_user_matches(
  p_user_id uuid,
  p_type public.collection_type
)
returns void
set search_path = ''
as $$
declare
  v_apps integer[];
  v_blacklist_collection_ids text[];
begin
  if p_user_id is null or p_type not in ('tradelist', 'wishlist', 'blacklist') then
    return;
  end if;

  if not exists (select 1 from public.users u where u.id = p_user_id) then
    return;
  end if;

  if p_type = 'blacklist' then
    perform public.refresh_user_matches(p_user_id, 'tradelist');
    perform public.refresh_user_matches(p_user_id, 'wishlist');
    return;
  end if;

  with recursive bl_hierarchy(id) as (
    select c.id
    from public.collections c
    where c.user_id = p_user_id
      and c.master = true
      and c.type = 'blacklist'

    union

    select cr.collection_id
    from public.collection_relations cr
    inner join bl_hierarchy bh on cr.parent_id = bh.id
  )
  select coalesce(array_agg(id), array[]::text[])
  into v_blacklist_collection_ids
  from bl_hierarchy;

  with recursive hierarchy as (
    select c.id, array[c.id]::text[] as path
    from public.collections c
    where c.user_id = p_user_id
      and c.master = true
      and not c.private
      and c.type = p_type

    union all

    select child.id, h.path || child.id
    from public.collection_relations cr
    inner join hierarchy h on cr.parent_id = h.id
    inner join public.collections child on child.id = cr.collection_id
    where not child.private
      and not child.id = any(h.path)
  ),
  distinct_collections as (
    select distinct id from hierarchy
  )
  select coalesce(
    extensions.uniq(extensions.sort(array_agg(ca.app_id))),
    array[]::integer[]
  )
  into v_apps
  from distinct_collections dc
  inner join public.collection_apps ca on ca.collection_id = dc.id
  where (
    cardinality(v_blacklist_collection_ids) = 0
    or not exists (
      select 1
      from public.collection_apps ba
      where ba.collection_id = any(v_blacklist_collection_ids)
        and ba.app_id = ca.app_id
    )
  );

  if p_type = 'tradelist' then
    insert into public.matches (user_id, tradelist, updated_at)
    values (p_user_id, v_apps, now())
    on conflict (user_id) do update
      set tradelist = excluded.tradelist,
          updated_at = now()
      where public.matches.tradelist is distinct from excluded.tradelist;
  elsif p_type = 'wishlist' then
    insert into public.matches (user_id, wishlist, updated_at)
    values (p_user_id, v_apps, now())
    on conflict (user_id) do update
      set wishlist = excluded.wishlist,
          updated_at = now()
      where public.matches.wishlist is distinct from excluded.wishlist;
  end if;
end;
$$ language plpgsql security definer;

comment on function refresh_user_matches(uuid, public.collection_type) is 'Recompute a user''s flattened public tradelist or wishlist matches excluding blacklist';

revoke execute on function public.refresh_user_matches(uuid, public.collection_type) from public, anon, authenticated;

-- Apply an incremental intarray union or difference to a user's flattened matches row.
-- Trigger-only helper: clients must not call this directly.
create or replace function apply_matches_delta(
  p_user_id uuid,
  p_type public.collection_type,
  p_app_ids integer[],
  p_is_insert boolean
)
returns void
set search_path = ''
as $$
declare
  v_blacklist_collection_ids text[];
begin
  if p_type = 'blacklist' then
    if p_is_insert and cardinality(p_app_ids) > 0 then
      update public.matches m
      set tradelist = m.tradelist operator(extensions.-) p_app_ids,
          wishlist = m.wishlist operator(extensions.-) p_app_ids,
          updated_at = now()
      where m.user_id = p_user_id
        and (
          m.tradelist is distinct from (m.tradelist operator(extensions.-) p_app_ids)
          or m.wishlist is distinct from (m.wishlist operator(extensions.-) p_app_ids)
        );
    end if;
    return;
  end if;

  if p_is_insert then
    with recursive bl_hierarchy(id) as (
      select c.id
      from public.collections c
      where c.user_id = p_user_id
        and c.master = true
        and c.type = 'blacklist'

      union

      select cr.collection_id
      from public.collection_relations cr
      inner join bl_hierarchy bh on cr.parent_id = bh.id
    )
    select coalesce(array_agg(id), array[]::text[])
    into v_blacklist_collection_ids
    from bl_hierarchy;

    if cardinality(v_blacklist_collection_ids) > 0 and cardinality(p_app_ids) > 0 then
      select coalesce(array_agg(a.app_id order by a.app_id), array[]::integer[])
      into p_app_ids
      from unnest(p_app_ids) as a(app_id)
      where not exists (
        select 1
        from public.collection_apps ba
        where ba.collection_id = any(v_blacklist_collection_ids)
          and ba.app_id = a.app_id
      );
    end if;
    if cardinality(p_app_ids) = 0 then
      return;
    end if;
  end if;

  if p_type = 'tradelist' then
    if p_is_insert then
      update public.matches m
      set tradelist = m.tradelist operator(extensions.|) p_app_ids,
          updated_at = now()
      where m.user_id = p_user_id
        and m.tradelist is distinct from (m.tradelist operator(extensions.|) p_app_ids);
    else
      update public.matches m
      set tradelist = m.tradelist operator(extensions.-) p_app_ids,
          updated_at = now()
      where m.user_id = p_user_id
        and m.tradelist is distinct from (m.tradelist operator(extensions.-) p_app_ids);
    end if;
  else
    if p_is_insert then
      update public.matches m
      set wishlist = m.wishlist operator(extensions.|) p_app_ids,
          updated_at = now()
      where m.user_id = p_user_id
        and m.wishlist is distinct from (m.wishlist operator(extensions.|) p_app_ids);
    else
      update public.matches m
      set wishlist = m.wishlist operator(extensions.-) p_app_ids,
          updated_at = now()
      where m.user_id = p_user_id
        and m.wishlist is distinct from (m.wishlist operator(extensions.-) p_app_ids);
    end if;
  end if;
end;
$$ language plpgsql security definer;

comment on function apply_matches_delta(uuid, public.collection_type, integer[], boolean) is 'Incrementally add or remove app IDs from a user''s flattened matches row';

revoke execute on function public.apply_matches_delta(uuid, public.collection_type, integer[], boolean) from public, anon, authenticated;

-- Statement-level triggers on collection_apps with incremental intarray updates for direct master writes
create or replace function collection_apps_insert_refresh_matches()
returns trigger
set search_path = ''
as $$
declare
  v_rec record;
  v_non_master_ids text[] := array[]::text[];
begin
  for v_rec in
    select
      b.collection_id,
      b.batch_apps,
      c.user_id,
      c.type,
      (
        c.master = true
        and not c.private
        and c.user_id is not null
        and c.type in ('tradelist', 'wishlist', 'blacklist')
      ) as is_public_master
    from (
      select
        cr.collection_id,
        extensions.uniq(extensions.sort(array_agg(cr.app_id))) as batch_apps
      from changed_rows cr
      group by cr.collection_id
    ) b
    inner join public.collections c on c.id = b.collection_id
  loop
    if v_rec.is_public_master then
      if exists (select 1 from public.matches m where m.user_id = v_rec.user_id) then
        perform public.apply_matches_delta(v_rec.user_id, v_rec.type, v_rec.batch_apps, true);
      else
        perform public.refresh_user_matches(v_rec.user_id, v_rec.type);
      end if;
    elsif not v_rec.is_public_master then
      v_non_master_ids := array_append(v_non_master_ids, v_rec.collection_id);
    end if;
  end loop;

  if cardinality(v_non_master_ids) > 0 then
    perform public.refresh_user_matches_for_collections(v_non_master_ids);
  end if;

  return null;
end;
$$ language plpgsql security definer;

comment on function collection_apps_insert_refresh_matches() is 'Update matches after collection app inserts using deltas or full refresh';

revoke execute on function public.collection_apps_insert_refresh_matches() from public, anon, authenticated;

-- Instant server-side trade matching with filters, sorting, and pagination.
-- Runs as security invoker so custom wishlist collection resolution obeys caller RLS.
create or replace function find_matches(
  p_match_type text default 'mutual',
  p_have_app_id integer default null,
  p_want_app_id integer default null,
  p_user_id uuid default null,
  p_wishlist_collection_id text default null,
  p_regions public.country_code[] default null,
  p_discord_only boolean default false,
  p_sort_by text default 'last_active',
  p_limit integer default 20,
  p_offset integer default 0
)
returns table (
  user_id uuid,
  steam_id text,
  custom_url text,
  display_name text,
  avatar text,
  bio text,
  region public.country_code,
  discord_notifiable boolean,
  last_active_at timestamptz,
  trades_completed bigint,
  trades_disputed bigint,
  trades_with_caller bigint,
  have_app_ids integer[],
  want_app_ids integer[],
  have_count integer,
  want_count integer,
  match_score integer,
  total_count bigint
)
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_caller_id uuid := auth.uid();
  v_match_type text := case
    when p_match_type in ('mutual', 'partial', 'all') then p_match_type
    else 'mutual'
  end;
  v_sort_by text := case
    when p_sort_by in ('last_active', 'completed_trades', 'match_score') then p_sort_by
    else 'last_active'
  end;
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_regions public.country_code[] := case
    when p_regions is null or cardinality(p_regions) = 0 then null
    else p_regions
  end;
  v_discord_only boolean := coalesce(p_discord_only, false);
  v_wishlist_collection_id text := nullif(trim(coalesce(p_wishlist_collection_id, '')), '');
  v_is_master_wishlist boolean := false;
  v_my_tradelist integer[] := array[]::integer[];
  v_my_wishlist integer[] := array[]::integer[];
  v_my_blacklist_collection_ids text[] := array[]::text[];
  v_candidate_ids uuid[];
begin
  if v_caller_id is null then
    raise exception 'Authentication required';
  end if;

  -- Load caller's pre-flattened master tradelist and wishlist
  select
    coalesce(m.tradelist, array[]::integer[]),
    coalesce(m.wishlist, array[]::integer[])
  into v_my_tradelist, v_my_wishlist
  from public.users me
  left join public.matches m on m.user_id = me.id
  where me.id = v_caller_id;

  v_my_tradelist := coalesce(v_my_tradelist, array[]::integer[]);
  v_my_wishlist := coalesce(v_my_wishlist, array[]::integer[]);

  if v_wishlist_collection_id is not null
    or p_have_app_id is not null
    or p_want_app_id is not null
  then
    with recursive bl_hierarchy(id) as (
      select c.id
      from public.collections c
      where c.user_id = v_caller_id
        and c.master = true
        and c.type = 'blacklist'

      union

      select cr.collection_id
      from public.collection_relations cr
      inner join bl_hierarchy bh on cr.parent_id = bh.id
    )
    select coalesce(array_agg(id), array[]::text[])
    into v_my_blacklist_collection_ids
    from bl_hierarchy;
  end if;

  -- Optional custom wishlist / collection selection (obeys caller RLS via security invoker)
  if v_wishlist_collection_id is not null then
    select (c.user_id = v_caller_id and c.master = true and c.type = 'wishlist')
    into v_is_master_wishlist
    from public.collections c
    where c.id = v_wishlist_collection_id;

    if not found then
      raise exception 'Wishlist collection not found';
    end if;

    if not coalesce(v_is_master_wishlist, false) then
      with recursive custom_hierarchy as (
        select c.id, array[c.id]::text[] as path
        from public.collections c
        where c.id = v_wishlist_collection_id

        union all

        select child.id, ch.path || child.id
        from public.collection_relations cr
        inner join custom_hierarchy ch on cr.parent_id = ch.id
        inner join public.collections child on child.id = cr.collection_id
        where not child.id = any(ch.path)
      ),
      distinct_custom as (
        select distinct id from custom_hierarchy
      )
      select coalesce(
        extensions.uniq(extensions.sort(array_agg(ca.app_id))),
        array[]::integer[]
      )
      into v_my_wishlist
      from distinct_custom dc
      inner join public.collection_apps ca on ca.collection_id = dc.id
      where cardinality(v_my_blacklist_collection_ids) = 0
        or not exists (
          select 1
          from public.collection_apps ba
          where ba.collection_id = any(v_my_blacklist_collection_ids)
            and ba.app_id = ca.app_id
        );
    end if;
  end if;

  if (p_have_app_id is not null or p_want_app_id is not null)
    and cardinality(v_my_blacklist_collection_ids) > 0
    and exists (
      select 1
      from public.collection_apps ba
      where ba.collection_id = any(v_my_blacklist_collection_ids)
        and ba.app_id = any(array_remove(array[p_have_app_id, p_want_app_id], null))
    )
  then
    return;
  end if;

  -- Merge implied dual game filters so searching a game not yet saved in your
  -- own tradelist/wishlist still matches partners and includes it in the result sets
  if p_have_app_id is not null then
    v_my_tradelist := extensions.uniq(extensions.sort(v_my_tradelist || p_have_app_id));
  end if;

  if p_want_app_id is not null then
    v_my_wishlist := extensions.uniq(extensions.sort(v_my_wishlist || p_want_app_id));
  end if;

  -- Fast short-circuit when overlap is required but caller's effective set is empty
  if v_match_type = 'mutual' and (cardinality(v_my_tradelist) = 0 or cardinality(v_my_wishlist) = 0) then
    return;
  end if;

  if v_match_type = 'partial' and cardinality(v_my_tradelist) = 0 and cardinality(v_my_wishlist) = 0 then
    return;
  end if;

  -- O(limit) fast path for 'all' sorted by activity or completed trades with no app/user filter
  if v_match_type = 'all'
    and p_have_app_id is null
    and p_want_app_id is null
    and p_user_id is null
    and v_sort_by in ('last_active', 'completed_trades')
  then
    return query
    with filtered_users as (
      select
        u.id,
        u.steam_id,
        u.custom_url,
        u.display_name,
        u.avatar,
        u.bio,
        u.region,
        u.created_at,
        (
          u.discord_id is not null
          and p.enabled_notifications is not null
          and 'new_trade'::public.notification = any(p.enabled_notifications)
        ) as is_discord_notifiable,
        us.last_active_at as user_last_active_at,
        coalesce(us.trades_completed, 0)::bigint as user_trades_completed,
        coalesce(us.trades_disputed, 0)::bigint as user_trades_disputed,
        count(*) over()::bigint as matching_total
      from public.users u
      left join public.preferences p on p.user_id = u.id
      left join public.user_statistics us on us.user_id = u.id
      where u.id <> v_caller_id
        and (v_regions is null or u.region = any(v_regions))
        and (
          not v_discord_only
          or (
            u.discord_id is not null
            and p.enabled_notifications is not null
            and 'new_trade'::public.notification = any(p.enabled_notifications)
          )
        )
      order by
        case when v_sort_by = 'last_active' then us.last_active_at end desc nulls last,
        case when v_sort_by = 'completed_trades' then coalesce(us.trades_completed, 0) end desc,
        us.last_active_at desc nulls last,
        u.created_at desc,
        u.id
      limit v_limit
      offset v_offset
    ),
    page_intersections as (
      select
        fu.*,
        coalesce(tp.total_completed_trades, 0)::bigint as user_trades_with_caller,
        (v_my_tradelist operator(extensions.&) coalesce(m.wishlist, array[]::integer[])) as have_arr,
        (v_my_wishlist operator(extensions.&) coalesce(m.tradelist, array[]::integer[])) as want_arr
      from filtered_users fu
      left join public.matches m on m.user_id = fu.id
      left join public.trade_partners tp
        on tp.user_id = least(v_caller_id, fu.id)
        and tp.partner_id = greatest(v_caller_id, fu.id)
    )
    select
      pi.id,
      pi.steam_id,
      pi.custom_url,
      pi.display_name,
      pi.avatar,
      pi.bio,
      pi.region,
      pi.is_discord_notifiable,
      pi.user_last_active_at,
      pi.user_trades_completed,
      pi.user_trades_disputed,
      pi.user_trades_with_caller,
      pi.have_arr,
      pi.want_arr,
      coalesce(cardinality(pi.have_arr), 0)::integer,
      coalesce(cardinality(pi.want_arr), 0)::integer,
      least(coalesce(cardinality(pi.have_arr), 0), coalesce(cardinality(pi.want_arr), 0))::integer,
      pi.matching_total
    from page_intersections pi
    order by
      case when v_sort_by = 'last_active' then pi.user_last_active_at end desc nulls last,
      case when v_sort_by = 'completed_trades' then pi.user_trades_completed end desc,
      pi.user_last_active_at desc nulls last,
      pi.created_at desc,
      pi.id;

    return;
  end if;

  -- Select candidate user IDs with static predicates matching the partial GIN indexes
  -- so PostgreSQL natively chooses PK lookup, GIN Bitmap Index Scan, or Seq Scan.
  if p_user_id is not null then
    if p_user_id = v_caller_id then
      return;
    end if;
    v_candidate_ids := array[p_user_id];

  elsif p_have_app_id is not null and p_want_app_id is not null then
    select coalesce(array_agg(m.user_id), array[]::uuid[])
    into v_candidate_ids
    from public.matches m
    where m.user_id <> v_caller_id
      and m.wishlist_count > 0
      and m.tradelist_count > 0
      and m.wishlist operator(extensions.@>) array[p_have_app_id]
      and m.tradelist operator(extensions.@>) array[p_want_app_id];

  elsif p_want_app_id is not null then
    select coalesce(array_agg(m.user_id), array[]::uuid[])
    into v_candidate_ids
    from public.matches m
    where m.user_id <> v_caller_id
      and m.tradelist_count > 0
      and (v_match_type <> 'mutual' or m.wishlist_count > 0)
      and m.tradelist operator(extensions.@>) array[p_want_app_id];

  elsif p_have_app_id is not null then
    select coalesce(array_agg(m.user_id), array[]::uuid[])
    into v_candidate_ids
    from public.matches m
    where m.user_id <> v_caller_id
      and m.wishlist_count > 0
      and (v_match_type <> 'mutual' or m.tradelist_count > 0)
      and m.wishlist operator(extensions.@>) array[p_have_app_id];

  elsif v_match_type = 'mutual' then
    select coalesce(array_agg(m.user_id), array[]::uuid[])
    into v_candidate_ids
    from public.matches m
    where m.user_id <> v_caller_id
      and m.tradelist_count > 0
      and m.wishlist_count > 0
      and m.wishlist operator(extensions.&&) v_my_tradelist
      and m.tradelist operator(extensions.&&) v_my_wishlist;

  elsif v_match_type = 'partial' then
    if cardinality(v_my_tradelist) > 0 and cardinality(v_my_wishlist) > 0 then
      select coalesce(array_agg(m.user_id), array[]::uuid[])
      into v_candidate_ids
      from public.matches m
      where m.user_id <> v_caller_id
        and (
          (m.wishlist_count > 0 and m.wishlist operator(extensions.&&) v_my_tradelist)
          or (m.tradelist_count > 0 and m.tradelist operator(extensions.&&) v_my_wishlist)
        );
    elsif cardinality(v_my_tradelist) > 0 then
      select coalesce(array_agg(m.user_id), array[]::uuid[])
      into v_candidate_ids
      from public.matches m
      where m.user_id <> v_caller_id
        and m.wishlist_count > 0
        and m.wishlist operator(extensions.&&) v_my_tradelist;
    else
      select coalesce(array_agg(m.user_id), array[]::uuid[])
      into v_candidate_ids
      from public.matches m
      where m.user_id <> v_caller_id
        and m.tradelist_count > 0
        and m.tradelist operator(extensions.&&) v_my_wishlist;
    end if;

  else
    -- 'all' sorted by match_score
    select coalesce(array_agg(u.id), array[]::uuid[])
    into v_candidate_ids
    from public.users u
    where u.id <> v_caller_id
      and (v_regions is null or u.region = any(v_regions));
  end if;

  if v_candidate_ids is null or cardinality(v_candidate_ids) = 0 then
    return;
  end if;

  return query
  with intersected as (
    select
      u.id,
      u.steam_id,
      u.custom_url,
      u.display_name,
      u.avatar,
      u.bio,
      u.region,
      u.created_at,
      (
        u.discord_id is not null
        and p.enabled_notifications is not null
        and 'new_trade'::public.notification = any(p.enabled_notifications)
      ) as is_discord_notifiable,
      us.last_active_at as user_last_active_at,
      coalesce(us.trades_completed, 0)::bigint as user_trades_completed,
      coalesce(us.trades_disputed, 0)::bigint as user_trades_disputed,
      coalesce(tp.total_completed_trades, 0)::bigint as user_trades_with_caller,
      (v_my_tradelist operator(extensions.&) coalesce(m.wishlist, array[]::integer[])) as have_arr,
      (v_my_wishlist operator(extensions.&) coalesce(m.tradelist, array[]::integer[])) as want_arr
    from unnest(v_candidate_ids) as cand(id)
    inner join public.users u on u.id = cand.id
    left join public.matches m on m.user_id = u.id
    left join public.preferences p on p.user_id = u.id
    left join public.user_statistics us on us.user_id = u.id
    left join public.trade_partners tp
      on tp.user_id = least(v_caller_id, u.id)
      and tp.partner_id = greatest(v_caller_id, u.id)
    where (v_regions is null or u.region = any(v_regions))
      and (
        not v_discord_only
        or (
          u.discord_id is not null
          and p.enabled_notifications is not null
          and 'new_trade'::public.notification = any(p.enabled_notifications)
        )
      )
      and (p_have_app_id is null or coalesce(m.wishlist, array[]::integer[]) operator(extensions.@>) array[p_have_app_id])
      and (p_want_app_id is null or coalesce(m.tradelist, array[]::integer[]) operator(extensions.@>) array[p_want_app_id])
  ),
  scored as (
    select
      i.*,
      coalesce(cardinality(i.have_arr), 0)::integer as have_cnt,
      coalesce(cardinality(i.want_arr), 0)::integer as want_cnt,
      least(coalesce(cardinality(i.have_arr), 0), coalesce(cardinality(i.want_arr), 0))::integer as score
    from intersected i
    where case v_match_type
      when 'mutual' then cardinality(i.have_arr) > 0 and cardinality(i.want_arr) > 0
      when 'partial' then cardinality(i.have_arr) > 0 or cardinality(i.want_arr) > 0
      else true
    end
  )
  select
    s.id,
    s.steam_id,
    s.custom_url,
    s.display_name,
    s.avatar,
    s.bio,
    s.region,
    s.is_discord_notifiable,
    s.user_last_active_at,
    s.user_trades_completed,
    s.user_trades_disputed,
    s.user_trades_with_caller,
    s.have_arr,
    s.want_arr,
    s.have_cnt,
    s.want_cnt,
    s.score,
    count(*) over()::bigint
  from scored s
  order by
    case when v_sort_by = 'last_active' then s.user_last_active_at end desc nulls last,
    case when v_sort_by = 'completed_trades' then s.user_trades_completed end desc,
    case when v_sort_by = 'match_score' then s.score end desc,
    case when v_sort_by = 'match_score' then (s.have_cnt + s.want_cnt) end desc,
    s.score desc,
    (s.have_cnt + s.want_cnt) desc,
    s.user_last_active_at desc nulls last,
    s.created_at desc,
    s.id
  limit v_limit
  offset v_offset;
end;
$$ language plpgsql stable security invoker;

comment on function find_matches(text, integer, integer, uuid, text, public.country_code[], boolean, text, integer, integer) is 'Find trading partners and their matching apps with filters, sorting, pagination, and blacklist exclusion';

revoke execute on function public.find_matches(text, integer, integer, uuid, text, public.country_code[], boolean, text, integer, integer) from public, anon;
grant execute on function public.find_matches(text, integer, integer, uuid, text, public.country_code[], boolean, text, integer, integer) to authenticated, service_role;