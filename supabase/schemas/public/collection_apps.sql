-- Create collection_apps_source enum
create type collection_apps_source as enum (
  'user',
  'sync'
);

-- Create collection_apps table
create table collection_apps (
  collection_id text not null references collections(id) on delete cascade,
  app_id integer not null references apps(id) on delete cascade,
  source collection_apps_source not null default 'user',
  primary key (collection_id, app_id)
);

-- Add table comment
comment on table collection_apps is 'Apps included in collections';

comment on column collection_apps.collection_id is 'Collection containing the app';
comment on column collection_apps.app_id is 'App included in the collection';
comment on column collection_apps.source is 'Whether the app was added by the user or by a sync';

-- Add indexes
create index collection_apps_collection_id_idx on public.collection_apps using btree (collection_id);

-- Function to add collection app
create or replace function add_collection_app(p_collection_id text, p_app_id integer, p_title text)
returns void
set search_path = ''
as $$
begin
  -- Check if collection_id exists in collections, if not insert it
  if not exists (select 1 from public.collections where id = p_collection_id) then
    insert into public.collections (id, private, user_id, type, title, description)
    values (p_collection_id, false, null, 'app', p_title, 'Auto-generated');
  end if;

  -- Insert into collection_apps
  insert into public.collection_apps (collection_id, app_id, source)
  values (p_collection_id, p_app_id, 'sync')
  on conflict do nothing;
end;
$$ language plpgsql security invoker;

comment on function add_collection_app(text, integer, text) is 'Add an app to a collection, creating the system collection when missing';

-- Function to remove collection app
create or replace function remove_collection_app(p_collection_id text, p_app_id integer)
returns void
set search_path = ''
as $$
begin
  delete from public.collection_apps
  where app_id = p_app_id
  and collection_id = p_collection_id;
end;
$$ language plpgsql security invoker;

comment on function remove_collection_app(text, integer) is 'Remove an app from a collection';

-- Create function to bulk remove apps from collections
create or replace function bulk_remove_collection_apps(p_collection_id text, p_apps integer[])
returns void
set search_path = ''
as $$
begin
  delete from public.collection_apps
  where collection_id = p_collection_id
  and app_id = any(p_apps);
end;
$$ language plpgsql security invoker;

comment on function bulk_remove_collection_apps(text, integer[]) is 'Remove several apps from a collection';

-- Get all of a user's tradelist collections: the master tradelist plus every
-- subcollection below it, as those are the collections that show vault counts.
create or replace function get_tradelist_collection_ids(p_user_id uuid)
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

comment on function get_tradelist_collection_ids(uuid) is 'Return a user''s master tradelist and all of its subcollection IDs';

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

-- Create function to clean app collections
create or replace function clean_app_collections(
  p_do_counts boolean DEFAULT true,
  p_do_collections boolean DEFAULT true
)
returns void
set search_path = ''
as $$
declare
  v_app public.apps%rowtype;
  item text;
begin
  perform pg_advisory_lock(4203596817983697560);

  -- Reset counter fields for all apps
  if p_do_counts then
    update public.apps
    set libraries = 0,
        wishlists = 0,
        tradelists = 0,
        blacklists = 0,
        bundles = 0,
        giveaways = 0,
        steam_packages = 0,
        steam_bundles = 0;

    -- Update counters based on collection_apps data
    with app_counts as (
      select
        ca.app_id,
        count(*) filter (where c.type = 'library' and c.master)      as libraries,
        count(*) filter (where c.type = 'wishlist' and c.master)     as wishlists,
        count(*) filter (where c.type = 'tradelist' and c.master)    as tradelists,
        count(*) filter (where c.type = 'blacklist' and c.master)    as blacklists,
        count(*) filter (where c.type = 'bundle' and c.user_id is null)       as bundles,
        count(*) filter (where c.type = 'giveaway' and c.user_id is null)     as giveaways,
        count(*) filter (where c.type = 'steampackage' and c.user_id is null) as steam_packages,
        count(*) filter (where c.type = 'steambundle' and c.user_id is null)  as steam_bundles
      from public.collection_apps ca
      join public.collections c on ca.collection_id = c.id
      group by ca.app_id
    )
    update public.apps a
    set
      libraries      = ac.libraries,
      wishlists      = ac.wishlists,
      tradelists     = ac.tradelists,
      blacklists     = ac.blacklists,
      bundles        = ac.bundles,
      giveaways      = ac.giveaways,
      steam_packages = ac.steam_packages,
      steam_bundles  = ac.steam_bundles
    from app_counts ac
    where a.id = ac.app_id
      and (
        a.libraries      is distinct from ac.libraries or
        a.wishlists      is distinct from ac.wishlists or
        a.tradelists     is distinct from ac.tradelists or
        a.blacklists     is distinct from ac.blacklists or
        a.bundles        is distinct from ac.bundles or
        a.giveaways      is distinct from ac.giveaways or
        a.steam_packages is distinct from ac.steam_packages or
        a.steam_bundles  is distinct from ac.steam_bundles
      );
  end if;

  if p_do_collections then
    -- Remove all app-type collections
    delete from public.collection_apps
    where collection_id in (
      select id from public.collections
      where type = 'app'
      and user_id is null
    );

    -- Recreate app collections for each app
    for v_app in select * from public.apps loop
      -- Type collection
      if v_app.type is not null then
        perform public.add_collection_app('type-' || public.slugify(v_app.type::text), v_app.id, initcap(v_app.type::text) || ' (type)');
      end if;

      -- Developer collections
      if v_app.developers is not null then
        foreach item in array v_app.developers loop
          perform public.add_collection_app('developer-' || public.slugify(item), v_app.id, initcap(item) || ' (developer)');
        end loop;
      end if;

      -- Publisher collections
      if v_app.publishers is not null then
        foreach item in array v_app.publishers loop
          perform public.add_collection_app('publisher-' || public.slugify(item), v_app.id, initcap(item) || ' (publisher)');
        end loop;
      end if;

      -- Tag collections
      if v_app.tags is not null then
        foreach item in array v_app.tags loop
          perform public.add_collection_app('tag-' || public.slugify(item), v_app.id, initcap(item) || ' (tag)');
        end loop;
      end if;

      -- Language collections
      if v_app.languages is not null then
        foreach item in array v_app.languages loop
          perform public.add_collection_app('language-' || public.slugify(item), v_app.id, initcap(item) || ' (language)');
        end loop;
      end if;

      -- Platform collections
      if v_app.platforms is not null then
        foreach item in array v_app.platforms loop
          perform public.add_collection_app('platform-' || public.slugify(item), v_app.id, initcap(item) || ' (platform)');
        end loop;
      end if;

      -- Other collections
      if v_app.free is true or v_app.retail_price = 0 then
        perform public.add_collection_app('free', v_app.id, 'Free');
      end if;

      if v_app.plus_one is true then
        perform public.add_collection_app('plus-one', v_app.id, 'Plus One');
      end if;

      if v_app.exfgls is true then
        perform public.add_collection_app('exfgls', v_app.id, 'Excluded from Library Sharing');
      end if;

      if v_app.steamdeck in ('Playable', 'Verified') then
        perform public.add_collection_app('steamdeck', v_app.id, 'SteamDeck Compatible');
      end if;

      if v_app.cards > 0 then
        perform public.add_collection_app('with-cards', v_app.id, 'With Cards');
      end if;

      if v_app.achievements > 0 then
        perform public.add_collection_app('with-achievements', v_app.id, 'With Achievements');
      end if;

      if v_app.bundles > 0 then
        perform public.add_collection_app('bundled', v_app.id, 'Bundled');
      end if;

      if v_app.giveaways > 0 then
        perform public.add_collection_app('givenaway', v_app.id, 'Givenaway');
      end if;

      if v_app.removed_at is not null then
        perform public.add_collection_app('removed', v_app.id, 'Removed');
      end if;

      if v_app.removed_as is not null then
        perform public.add_collection_app('removed-' || public.slugify(v_app.removed_as), v_app.id, initcap(v_app.removed_as));
      end if;
    end loop;
  end if;

  perform pg_advisory_unlock(4203596817983697560);
end;
$$ language plpgsql security definer
set statement_timeout TO '3600s';

comment on function clean_app_collections(boolean, boolean) is 'Recompute app counters and rebuild app-derived system collections';

-- Create trigger
create trigger collection_apps_ensure_app_exists
before insert on collection_apps
for each row
execute function ensure_app_exists();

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

-- Create triggers to update app stats on collection app changes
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

-- Create trigger function to bump the master collections that contain the changed apps
create or replace function collection_apps_touch_master_collections()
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

comment on function collection_apps_touch_master_collections() is 'Bump updated_at on master collections containing changed collection apps';

create trigger collection_apps_after_insert_touch_master
after insert on collection_apps
referencing new table as changed_rows
for each statement
execute function collection_apps_touch_master_collections();

create trigger collection_apps_after_delete_touch_master
after delete on collection_apps
referencing old table as changed_rows
for each statement
execute function collection_apps_touch_master_collections();

-- Enable RLS
alter table collection_apps enable row level security;

-- Allow read access for public collections and own collections
create policy collection_apps_select on collection_apps
for select
to authenticated, anon
using (
  exists (
    select 1 from collections
    where
      id = collection_id
      and (
        not private
        or user_id = (select auth.uid())
      )
  )
);

-- Allow creation for own collections only
create policy collection_apps_insert on collection_apps
for insert
to authenticated
with check (
  exists (
    select 1 from collections
    where
      id = collection_id
      and user_id = (select auth.uid())
  )
);

-- Disallow update for all users

-- Allow deletion for own collections only
create policy collection_apps_delete on collection_apps
for delete
to authenticated
using (
  exists (
    select 1 from collections
    where
      id = collection_id
      and user_id = (select auth.uid())
  )
);
