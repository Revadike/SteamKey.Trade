-- Pre-flattened public tradelist and wishlist app IDs per user for instant matching,
-- with each user's blacklist hierarchy excluded
create table matches (
  user_id uuid primary key references users(id) on delete cascade,
  tradelist integer[] not null default array[]::integer[],
  wishlist integer[] not null default array[]::integer[],
  tradelist_count integer generated always as (coalesce(cardinality(tradelist), 0)) stored,
  wishlist_count integer generated always as (coalesce(cardinality(wishlist), 0)) stored,
  updated_at timestamptz default now()
);

comment on table matches is 'Flattened, sorted, deduplicated public tradelist and wishlist app IDs per user (excluding blacklist) for instant matching';

comment on column matches.user_id is 'User owning the flattened match sets';
comment on column matches.tradelist is 'Sorted, deduplicated public tradelist AppIDs excluding blacklist';
comment on column matches.wishlist is 'Sorted, deduplicated public wishlist AppIDs excluding blacklist';
comment on column matches.tradelist_count is 'Number of effective public tradelist AppIDs';
comment on column matches.wishlist_count is 'Number of effective public wishlist AppIDs';
comment on column matches.updated_at is 'When the matches row was last updated';

create index matches_tradelist_gin_idx
  on public.matches using gin (tradelist extensions.gin__int_ops)
  where tradelist_count > 0;

create index matches_wishlist_gin_idx
  on public.matches using gin (wishlist extensions.gin__int_ops)
  where wishlist_count > 0;

alter table matches enable row level security;

-- Master tradelist and wishlist collections are public by constraint, and private
-- subcollections are excluded during resolution, so flattened sets are public to read.
create policy matches_select on matches
for select
to authenticated, anon
using (true);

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

-- Walk ancestor relations from changed collections to find and refresh any impacted
-- master tradelist or wishlist owners. Trigger-only helper.
create or replace function refresh_user_matches_for_collections(p_collection_ids text[])
returns void
set search_path = ''
as $$
declare
  v_target record;
begin
  if p_collection_ids is null or cardinality(p_collection_ids) = 0 then
    return;
  end if;

  for v_target in
    with recursive ancestors as (
      select c.id, c.user_id, c.type, c.master, array[c.id]::text[] as path
      from unnest(p_collection_ids) as ids(id)
      inner join public.collections c on c.id = ids.id

      union all

      select p.id, p.user_id, p.type, p.master, a.path || p.id
      from public.collection_relations cr
      inner join ancestors a on cr.collection_id = a.id
      inner join public.collections p on p.id = cr.parent_id
      where not p.id = any(a.path)
    )
    select distinct a.user_id, a.type
    from ancestors a
    where a.master = true
      and a.user_id is not null
      and a.type in ('tradelist', 'wishlist', 'blacklist')
  loop
    perform public.refresh_user_matches(v_target.user_id, v_target.type);
  end loop;
end;
$$ language plpgsql security definer;

comment on function refresh_user_matches_for_collections(text[]) is 'Refresh matches for owners of the given tradelist, wishlist, or blacklist collections';

revoke execute on function public.refresh_user_matches_for_collections(text[]) from public, anon, authenticated;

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

create or replace function collection_apps_delete_refresh_matches()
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
        and c.type in ('tradelist', 'wishlist')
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
      if exists (select 1 from public.matches m where m.user_id = v_rec.user_id)
        and not exists (
          select 1 from public.collection_relations rel
          where rel.parent_id = v_rec.collection_id
        )
      then
        perform public.apply_matches_delta(v_rec.user_id, v_rec.type, v_rec.batch_apps, false);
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

comment on function collection_apps_delete_refresh_matches() is 'Update matches after collection app deletes using deltas or full refresh';

create or replace function collection_apps_update_refresh_matches()
returns trigger
set search_path = ''
as $$
begin
  perform public.refresh_user_matches_for_collections(array(
    select collection_id from old_rows
    union
    select collection_id from new_rows
  ));
  return null;
end;
$$ language plpgsql security definer;

comment on function collection_apps_update_refresh_matches() is 'Refresh matches for collections touched by updated collection apps';

revoke execute on function public.collection_apps_insert_refresh_matches() from public, anon, authenticated;
revoke execute on function public.collection_apps_delete_refresh_matches() from public, anon, authenticated;
revoke execute on function public.collection_apps_update_refresh_matches() from public, anon, authenticated;

create trigger collection_apps_after_insert_matches
after insert on collection_apps
referencing new table as changed_rows
for each statement
execute function collection_apps_insert_refresh_matches();

create trigger collection_apps_after_delete_matches
after delete on collection_apps
referencing old table as changed_rows
for each statement
execute function collection_apps_delete_refresh_matches();

create trigger collection_apps_after_update_matches
after update on collection_apps
referencing old table as old_rows new table as new_rows
for each statement
execute function collection_apps_update_refresh_matches();

-- Statement-level triggers on collection_relations
create or replace function collection_relations_refresh_matches()
returns trigger
set search_path = ''
as $$
begin
  perform public.refresh_user_matches_for_collections(array(
    select distinct parent_id from changed_rows
  ));
  return null;
end;
$$ language plpgsql security definer;

comment on function collection_relations_refresh_matches() is 'Refresh matches for parents affected by inserted or deleted collection relations';

create or replace function collection_relations_update_refresh_matches()
returns trigger
set search_path = ''
as $$
begin
  perform public.refresh_user_matches_for_collections(array(
    select parent_id from old_rows
    union
    select parent_id from new_rows
  ));
  return null;
end;
$$ language plpgsql security definer;

comment on function collection_relations_update_refresh_matches() is 'Refresh matches for parents affected by updated collection relations';

revoke execute on function public.collection_relations_refresh_matches() from public, anon, authenticated;
revoke execute on function public.collection_relations_update_refresh_matches() from public, anon, authenticated;

create trigger collection_relations_after_insert_matches
after insert on collection_relations
referencing new table as changed_rows
for each statement
execute function collection_relations_refresh_matches();

create trigger collection_relations_after_delete_matches
after delete on collection_relations
referencing old table as changed_rows
for each statement
execute function collection_relations_refresh_matches();

create trigger collection_relations_after_update_matches
after update on collection_relations
referencing old table as old_rows new table as new_rows
for each statement
execute function collection_relations_update_refresh_matches();

-- Row-level triggers on collections for master flag, privacy, type, and lifecycle changes
create or replace function collections_refresh_matches()
returns trigger
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.master = true and new.user_id is not null and new.type in ('tradelist', 'wishlist', 'blacklist') then
      perform public.refresh_user_matches(new.user_id, new.type);
    end if;
    return null;
  end if;

  if tg_op = 'DELETE' then
    if old.master = true and old.user_id is not null and old.type in ('tradelist', 'wishlist', 'blacklist') then
      perform public.refresh_user_matches(old.user_id, old.type);
    end if;
    return null;
  end if;

  if tg_op = 'UPDATE' then
    if old.master is distinct from new.master or old.type is distinct from new.type then
      if old.user_id is not null and old.type in ('tradelist', 'wishlist', 'blacklist') then
        perform public.refresh_user_matches(old.user_id, old.type);
      end if;
      if new.user_id is not null and new.type in ('tradelist', 'wishlist', 'blacklist') then
        perform public.refresh_user_matches(new.user_id, new.type);
      end if;
    end if;

    if old.private is distinct from new.private then
      perform public.refresh_user_matches_for_collections(array[new.id]);
    end if;
  end if;

  return null;
end;
$$ language plpgsql security definer;

comment on function collections_refresh_matches() is 'Refresh matches when collection master, privacy, type, or lifecycle changes';

create trigger collections_after_insert_matches
after insert on collections
for each row
when (new.master = true and new.user_id is not null and new.type in ('tradelist', 'wishlist', 'blacklist'))
execute function collections_refresh_matches();

create trigger collections_after_update_matches
after update of master, private, type on collections
for each row
execute function collections_refresh_matches();

create trigger collections_after_delete_matches
after delete on collections
for each row
when (old.master = true and old.user_id is not null and old.type in ('tradelist', 'wishlist', 'blacklist'))
execute function collections_refresh_matches();

-- Initialize an empty matches row when a new user profile is created
create or replace function users_init_matches()
returns trigger
set search_path = ''
as $$
begin
  insert into public.matches (user_id)
  values (new.id)
  on conflict (user_id) do nothing;
  return null;
end;
$$ language plpgsql security definer;

comment on function users_init_matches() is 'Create an empty matches row when a user profile is created';

create trigger users_after_insert_matches
after insert on users
for each row
execute function users_init_matches();

revoke execute on function public.collections_refresh_matches() from public, anon, authenticated;
revoke execute on function public.users_init_matches() from public, anon, authenticated;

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
