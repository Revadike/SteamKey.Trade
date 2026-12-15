drop trigger if exists apps_manage_collections_trigger on public.apps;

-- Only touch taxonomy collections for columns that affect membership, and only
-- for array elements whose slug actually changed.
create or replace function apps_manage_collections()
returns trigger
set search_path = ''
as $$
declare
  v_item record;
  v_field record;
  v_old_type public.app_type;
  v_old_developers text[];
  v_old_publishers text[];
  v_old_tags text[];
  v_old_languages text[];
  v_old_platforms text[];
  v_old_free boolean := false;
  v_old_plus_one boolean := false;
  v_old_exfgls boolean := false;
  v_old_steamdeck_compatible boolean := false;
  v_old_cards boolean := false;
  v_old_achievements boolean := false;
  v_old_bundles boolean := false;
  v_old_giveaways boolean := false;
  v_old_removed boolean := false;
  v_old_removed_as text;
begin
  if tg_op = 'UPDATE' then
    v_old_type := old.type;
    v_old_developers := old.developers;
    v_old_publishers := old.publishers;
    v_old_tags := old.tags;
    v_old_languages := old.languages;
    v_old_platforms := old.platforms;
    v_old_free := coalesce(old.free is true or old.retail_price = 0, false);
    v_old_plus_one := old.plus_one is true;
    v_old_exfgls := old.exfgls is true;
    v_old_steamdeck_compatible := coalesce(old.steamdeck in ('Playable', 'Verified'), false);
    v_old_cards := coalesce(old.cards > 0, false);
    v_old_achievements := coalesce(old.achievements > 0, false);
    v_old_bundles := coalesce(old.bundles > 0, false);
    v_old_giveaways := coalesce(old.giveaways > 0, false);
    v_old_removed := old.removed_at is not null;
    v_old_removed_as := old.removed_as;

    -- Remove old scalar collections only when the related values changed
    if v_old_type is not null and new.type is distinct from v_old_type then
      perform public.remove_collection_app('type-' || public.slugify(v_old_type::text), new.id);
    end if;

    if v_old_free and not coalesce(new.free is true or new.retail_price = 0, false) then
      perform public.remove_collection_app('free', new.id);
    end if;

    if v_old_plus_one and new.plus_one is not true then
      perform public.remove_collection_app('plus-one', new.id);
    end if;

    if v_old_exfgls and new.exfgls is not true then
      perform public.remove_collection_app('exfgls', new.id);
    end if;

    if v_old_steamdeck_compatible and not coalesce(new.steamdeck in ('Playable', 'Verified'), false) then
      perform public.remove_collection_app('steamdeck', new.id);
    end if;

    if v_old_cards and not coalesce(new.cards > 0, false) then
      perform public.remove_collection_app('with-cards', new.id);
    end if;

    if v_old_achievements and not coalesce(new.achievements > 0, false) then
      perform public.remove_collection_app('with-achievements', new.id);
    end if;

    if v_old_bundles and not coalesce(new.bundles > 0, false) then
      perform public.remove_collection_app('bundled', new.id);
    end if;

    if v_old_giveaways and not coalesce(new.giveaways > 0, false) then
      perform public.remove_collection_app('givenaway', new.id);
    end if;

    if v_old_removed and new.removed_at is null then
      perform public.remove_collection_app('removed', new.id);
    end if;

    if v_old_removed_as is not null and new.removed_as is distinct from v_old_removed_as then
      perform public.remove_collection_app('removed-' || public.slugify(v_old_removed_as), new.id);
    end if;
  end if;

  -- Apply only the array membership changes between old and new values
  for v_field in
    select *
    from (values
      ('developer-', v_old_developers, new.developers, ' (developer)'),
      ('publisher-', v_old_publishers, new.publishers, ' (publisher)'),
      ('tag-', v_old_tags, new.tags, ' (tag)'),
      ('language-', v_old_languages, new.languages, ' (language)'),
      ('platform-', v_old_platforms, new.platforms, ' (platform)')
    ) as f(prefix, old_items, new_items, title_suffix)
  loop
    if v_field.old_items is distinct from v_field.new_items then
      for v_item in
        select distinct slug
        from (
          select public.slugify(x) as slug
          from unnest(coalesce(v_field.old_items, array[]::text[])) as t(x)
        ) old_items
        where slug is not null
          and not exists (
            select 1
            from unnest(coalesce(v_field.new_items, array[]::text[])) as t(x)
            where public.slugify(x) = old_items.slug
          )
      loop
        perform public.remove_collection_app(v_field.prefix || v_item.slug, new.id);
      end loop;

      for v_item in
        select distinct on (slug) slug, value
        from (
          select public.slugify(x) as slug, x as value
          from unnest(coalesce(v_field.new_items, array[]::text[])) as t(x)
        ) new_items
        where slug is not null
          and not exists (
            select 1
            from unnest(coalesce(v_field.old_items, array[]::text[])) as t(x)
            where public.slugify(x) = new_items.slug
          )
        order by slug, value
      loop
        perform public.add_collection_app(
          v_field.prefix || v_item.slug,
          new.id,
          initcap(v_item.value) || v_field.title_suffix
        );
      end loop;
    end if;
  end loop;

  -- Add new scalar collections, skipping values that were already present
  if new.type is not null and v_old_type is distinct from new.type then
    perform public.add_collection_app('type-' || public.slugify(new.type::text), new.id, initcap(new.type::text) || ' (type)');
  end if;

  if coalesce(new.free is true or new.retail_price = 0, false) and not v_old_free then
    perform public.add_collection_app('free', new.id, 'Free');
  end if;

  if new.plus_one is true and not v_old_plus_one then
    perform public.add_collection_app('plus-one', new.id, 'Plus One');
  end if;

  if new.exfgls is true and not v_old_exfgls then
    perform public.add_collection_app('exfgls', new.id, 'Excluded from Library Sharing');
  end if;

  if coalesce(new.steamdeck in ('Playable', 'Verified'), false) and not v_old_steamdeck_compatible then
    perform public.add_collection_app('steamdeck', new.id, 'SteamDeck Compatible');
  end if;

  if coalesce(new.cards > 0, false) and not v_old_cards then
    perform public.add_collection_app('with-cards', new.id, 'With Cards');
  end if;

  if coalesce(new.achievements > 0, false) and not v_old_achievements then
    perform public.add_collection_app('with-achievements', new.id, 'With Achievements');
  end if;

  if coalesce(new.bundles > 0, false) and not v_old_bundles then
    perform public.add_collection_app('bundled', new.id, 'Bundled');
  end if;

  if coalesce(new.giveaways > 0, false) and not v_old_giveaways then
    perform public.add_collection_app('givenaway', new.id, 'Givenaway');
  end if;

  if new.removed_at is not null and not v_old_removed then
    perform public.add_collection_app('removed', new.id, 'Removed');
  end if;

  if new.removed_as is not null and v_old_removed_as is distinct from new.removed_as then
    perform public.add_collection_app('removed-' || public.slugify(new.removed_as), new.id, initcap(new.removed_as));
  end if;

  return new;
end;
$$ language plpgsql security invoker;

create trigger apps_manage_collections_trigger
after insert or update of
  type,
  developers,
  publishers,
  tags,
  languages,
  platforms,
  free,
  retail_price,
  plus_one,
  exfgls,
  steamdeck,
  cards,
  achievements,
  bundles,
  giveaways,
  removed_at,
  removed_as
on apps
for each row
execute function apps_manage_collections();

-- Collection-filtered app RPC with planner-friendly scope arrays and branches.
create or replace function public.get_collection_filtered_apps(
  p_only_collection_ids text[] default null,
  p_exclude_collection_ids text[] default null,
  p_any_collections boolean default false,
  p_include_app_ids integer[] default null
)
returns setof public.apps
set search_path = ''
as $$
declare
  v_only_scope text[];
  v_exclude_scope text[];
  v_include_ids integer[];
  v_only_count integer;
  v_exclude_count integer;
  v_include_count integer;
  v_any boolean := coalesce(p_any_collections, false);
  v_with_excluded text := '';
  v_excluded_definition text := '';
  v_excluded_cte text := '';
  v_excluded_join text := '';
  v_excluded_filter text := '';
  v_include_union text := '';
  v_exists_chain text := '';
  v_base_condition text;
  v_sql text;
begin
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

  select coalesce(array_agg(distinct id order by id), array[]::integer[])
  into v_include_ids
  from unnest(coalesce(p_include_app_ids, array[]::integer[])) as inc(id)
  where id is not null;

  v_only_count := coalesce(cardinality(v_only_scope), 0);
  v_exclude_count := coalesce(cardinality(v_exclude_scope), 0);
  v_include_count := coalesce(cardinality(v_include_ids), 0);

  if v_exclude_count > 0 then
    v_excluded_definition := format(
      'excluded as (select distinct ca.app_id from public.collection_apps ca where ca.collection_id = any(%L::text[]))',
      v_exclude_scope
    );
    v_with_excluded := 'with ' || v_excluded_definition || ' ';
    v_excluded_cte := ', ' || v_excluded_definition;
    v_excluded_join := ' left join excluded ex on ex.app_id = a.id';
    v_excluded_filter := ' and ex.app_id is null';
  end if;

  if v_include_count > 0 then
    v_include_union := format(
      ' union select inc.app_id from unnest(%L::integer[]) as inc(app_id)',
      v_include_ids
    );
  end if;

  if v_only_count = 0 then
    -- No visible limiting collections means every app is a candidate.
    v_sql := v_with_excluded
      || 'select a.* from public.apps a'
      || v_excluded_join
      || case when v_exclude_count > 0 then ' where ex.app_id is null' else '' end;
  elsif v_any or v_only_count = 1 then
    -- Union/any matches: scan the scoped collection_apps rows with the index.
    v_sql := format(
      'with candidate as (
        select distinct ca.app_id
        from public.collection_apps ca
        where ca.collection_id = any(%L::text[])
        %s
      )%s
      select a.*
      from candidate c
      join public.apps a on a.id = c.app_id
      %s
      %s',
      v_only_scope,
      v_include_union,
      v_excluded_cte,
      v_excluded_join,
      case when v_exclude_count > 0 then ' where ex.app_id is null' else '' end
    );
  elsif v_only_count <= 20 then
    -- Small intersections: an EXISTS chain lets the planner probe each
    -- collection through the (collection_id, app_id) primary key.
    for i in 1..v_only_count loop
      if i > 1 then
        v_exists_chain := v_exists_chain || ' and ';
      end if;
      v_exists_chain := v_exists_chain || format(
        'exists (select 1 from public.collection_apps ca%s where ca%s.collection_id = %L and ca%s.app_id = a.id)',
        i,
        i,
        v_only_scope[i],
        i
      );
    end loop;

    v_base_condition := '(' || v_exists_chain || ')';
    if v_include_count > 0 then
      v_base_condition := format('(%s or a.id = any(%L::integer[]))', v_base_condition, v_include_ids);
    end if;

    v_sql := v_with_excluded
      || 'select a.* from public.apps a'
      || v_excluded_join
      || ' where '
      || v_base_condition
      || v_excluded_filter;
  else
    -- Large intersections: group collection_apps once instead of probing per app.
    v_sql := format(
      'with matching as (
        select ca.app_id
        from public.collection_apps ca
        where ca.collection_id = any(%L::text[])
        group by ca.app_id
        having count(distinct ca.collection_id) = %s%s
      )%s
      select a.*
      from matching m
      join public.apps a on a.id = m.app_id
      %s
      %s',
      v_only_scope,
      v_only_count,
      v_include_union,
      v_excluded_cte,
      v_excluded_join,
      case when v_exclude_count > 0 then ' where ex.app_id is null' else '' end
    );
  end if;

  return query execute v_sql;
end;
$$ language plpgsql stable security invoker;

revoke execute on function public.get_collection_filtered_apps(text[], text[], boolean, integer[]) from public, anon, authenticated;
grant execute on function public.get_collection_filtered_apps(text[], text[], boolean, integer[]) to anon, authenticated, service_role;

-- Use concurrent materialized view refreshes to avoid ACCESS EXCLUSIVE locks.
create unique index if not exists site_statistics_total_users_idx
on public.site_statistics (total_users);

create unique index if not exists app_facets_platforms_idx
on public.app_facets (platforms);

create unique index if not exists trade_partners_user_partner_idx
on public.trade_partners (user_id, partner_id);

do $$
declare
  v_job_id bigint;
begin
  for v_job_id in
    select jobid
    from cron.job
    where jobname in ('refresh_site_statistics', 'refresh_app_facets', 'refresh_trade_partners')
  loop
    perform cron.unschedule(v_job_id);
  end loop;

  perform cron.schedule(
    'refresh_site_statistics',
    '*/30 * * * *',
    'refresh materialized view concurrently public.site_statistics;'
  );
  perform cron.schedule(
    'refresh_app_facets',
    '0 0 * * *',
    'refresh materialized view concurrently public.app_facets;'
  );
  perform cron.schedule(
    'refresh_trade_partners',
    '*/5 * * * *',
    'refresh materialized view concurrently public.trade_partners;'
  );
end;
$$;
