-- Create stock tag source enum
create type stock_tag_source as enum (
  'vault',
  'manual'
);

-- Create stock_tags table
create table stock_tags (
  user_id uuid not null references users(id) on delete cascade,
  app_id integer not null references apps(id) on delete cascade,
  tag_id integer not null references tags(id) on delete cascade,
  private boolean not null default false,
  source stock_tag_source not null default 'manual',
  value_number numeric default null,
  value_date date default null,
  value_text text default null,
  value_texts text[] default null,
  updated_at timestamptz default now(),
  primary key (user_id, app_id, tag_id)
);

-- Add table comment
comment on table stock_tags is 'Per-user app stock metadata shared across all of a user''s tradelists';

comment on column stock_tags.user_id is 'Owner of the stock tag';
comment on column stock_tags.app_id is 'App the stock metadata applies to';
comment on column stock_tags.tag_id is 'Tag applied to the app stock';
comment on column stock_tags.private is 'Whether the tag is only visible to the owner';
comment on column stock_tags.source is 'Whether the tag is derived from vault entries or maintained manually';
comment on column stock_tags.value_number is 'Numeric tag value';
comment on column stock_tags.value_date is 'Date tag value';
comment on column stock_tags.value_text is 'Single text or select tag value';
comment on column stock_tags.value_texts is 'Array tag value';
comment on column stock_tags.updated_at is 'When the tag was last updated';

-- Add indexes (PK already covers (user_id, app_id))
create index stock_tags_app_user_idx on public.stock_tags using btree (app_id, user_id);
create index stock_tags_num_idx on public.stock_tags using btree (user_id, tag_id, value_number, app_id) where value_number is not null;
create index stock_tags_date_idx on public.stock_tags using btree (user_id, tag_id, value_date, app_id) where value_date is not null;
create index stock_tags_texts_gin_idx on public.stock_tags using gin (value_texts) where value_texts is not null;

-- Enable RLS
alter table stock_tags enable row level security;

-- Allow read access for own stock tags and public stock tags on listed tradelist apps
create policy stock_tags_select on stock_tags
for select
to authenticated, anon
using (
  user_id = (select auth.uid())
  or (
    not private
    and exists (
      select 1 from public.collections c
      join public.collection_apps ca on ca.collection_id = c.id
      where c.user_id = stock_tags.user_id
        and c.type = 'tradelist'
        and not c.private
        and ca.app_id = stock_tags.app_id
    )
  )
);

-- Allow manual creation for apps without unspent vault copies
create policy stock_tags_insert on stock_tags
for insert
to authenticated
with check (
  user_id = (select auth.uid())
  and source = 'manual'
  and not exists (
    select 1 from public.vault_entries ve
    where ve.user_id = stock_tags.user_id
      and ve.app_id = stock_tags.app_id
      and ve.trade_id is null
  )
);

-- Allow update for own stock tags only
create policy stock_tags_update on stock_tags
for update
to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

-- Allow deletion for own manual stock tags only
create policy stock_tags_delete on stock_tags
for delete
to authenticated
using (
  user_id = (select auth.uid())
  and source = 'manual'
);

-- Guard vault-derived rows from direct client edits
create or replace function stock_tags_guard_vault_rows()
returns trigger
set search_path = ''
as $$
begin
  if pg_trigger_depth() > 1 then
    return new;
  end if;

  if new.user_id is distinct from old.user_id
    or new.app_id is distinct from old.app_id
    or new.tag_id is distinct from old.tag_id then
    raise exception 'Stock tag identity cannot be changed';
  end if;

  if old.source = 'vault' then
    if new.source is distinct from old.source
      or new.value_number is distinct from old.value_number
      or new.value_date is distinct from old.value_date
      or new.value_text is distinct from old.value_text
      or new.value_texts is distinct from old.value_texts then
      raise exception 'Vault-derived stock tags are read-only; edit them in the vault';
    end if;

    if new.private is distinct from old.private and not exists (
      select 1 from public.tags t
      where t.id = old.tag_id
        and t.slug = any(array['quantity', 'steam_key', 'steam_gift', 'bundle_link', 'curator'])
    ) then
      raise exception 'Only quantity and delivery count privacy can be changed from a tradelist';
    end if;
  elsif new.source is distinct from 'manual' then
    raise exception 'Stock tag source cannot be changed';
  end if;

  return new;
end;
$$ language plpgsql security invoker;

comment on function stock_tags_guard_vault_rows() is 'Reject direct edits to vault-derived stock rows except delivery count privacy';

create trigger stock_tags_guard_vault_rows_trigger
before update on stock_tags
for each row
execute function stock_tags_guard_vault_rows();

-- Recompute stock tags for a user's apps from unspent vault entries and vault tags
create or replace function sync_user_app_stock(p_user_id uuid, p_app_ids integer[])
returns void
set search_path = ''
as $$
declare
  v_app_ids integer[];
  v_vault_app_ids integer[];
  v_empty_app_ids integer[];
  v_private_map jsonb;
begin
  if p_user_id is null then
    return;
  end if;

  select coalesce(array_agg(distinct a order by a), array[]::integer[])
  into v_app_ids
  from unnest(coalesce(p_app_ids, array[]::integer[])) as a
  where a is not null;

  if cardinality(v_app_ids) = 0 then
    return;
  end if;

  select
    coalesce(array_agg(app_id) filter (where unspent > 0), array[]::integer[]),
    coalesce(array_agg(app_id) filter (where unspent = 0), array[]::integer[])
  into v_vault_app_ids, v_empty_app_ids
  from (
    select
      a as app_id,
      (
        select count(*)
        from public.vault_entries ve
        where ve.user_id = p_user_id
          and ve.app_id = a
          and ve.trade_id is null
      ) as unspent
    from unnest(v_app_ids) as a
  ) s;

  if cardinality(v_empty_app_ids) > 0 then
    delete from public.stock_tags
    where user_id = p_user_id
      and app_id = any(v_empty_app_ids)
      and source = 'vault';
  end if;

  if cardinality(v_vault_app_ids) = 0 then
    return;
  end if;

  select coalesce(jsonb_object_agg(k, was_private), '{}'::jsonb)
  into v_private_map
  from (
    select
      st.app_id::text || ':' || st.tag_id::text as k,
      bool_or(st.private) as was_private
    from public.stock_tags st
    join public.tags t on t.id = st.tag_id
    where st.user_id = p_user_id
      and st.app_id = any(v_vault_app_ids)
      and t.slug = any(array['quantity', 'steam_key', 'steam_gift', 'bundle_link', 'curator'])
    group by st.app_id, st.tag_id
  ) p;

  delete from public.stock_tags
  where user_id = p_user_id
    and app_id = any(v_vault_app_ids);

  with counts as (
    select ve.app_id, ve.type, count(*)::numeric as cnt
    from public.vault_entries ve
    where ve.user_id = p_user_id
      and ve.app_id = any(v_vault_app_ids)
      and ve.trade_id is null
    group by ve.app_id, ve.type
  ),
  totals as (
    select app_id, sum(cnt) as total
    from counts
    group by app_id
  ),
  rows as (
    select
      c.app_id,
      t.id as tag_id,
      c.cnt as value_number,
      coalesce((v_private_map ->> (c.app_id::text || ':' || t.id::text))::boolean, false) as private
    from counts c
    join public.tags t on t.slug = case c.type
      when 'key' then 'steam_key'
      when 'gift' then 'steam_gift'
      when 'link' then 'bundle_link'
      when 'curator' then 'curator'
    end
    union all
    select
      tt.app_id,
      t.id,
      tt.total,
      coalesce((v_private_map ->> (tt.app_id::text || ':' || t.id::text))::boolean, false)
    from totals tt
    join public.tags t on t.slug = 'quantity'
  )
  insert into public.stock_tags (user_id, app_id, tag_id, private, source, value_number, updated_at)
  select p_user_id, r.app_id, r.tag_id, r.private, 'vault'::public.stock_tag_source, r.value_number, now()
  from rows r
  where r.tag_id is not null
    and r.value_number > 0;

  with app_groups as (
    select distinct ve.app_id, ve.group_id
    from public.vault_entries ve
    where ve.user_id = p_user_id
      and ve.app_id = any(v_vault_app_ids)
      and ve.trade_id is null
  ),
  raw_vault_tags as (
    select
      ag.app_id,
      vt.tag_id,
      vt.private,
      t.value_type,
      vt.value_number,
      vt.value_date,
      vt.value_text,
      vt.value_texts
    from app_groups ag
    join public.vault_tags vt on vt.vault_group_id = ag.group_id
    join public.tags t on t.id = vt.tag_id
  ),
  -- Keep one stock_tags row per (app_id, tag_id): if any copy has a public tag,
  -- project only public copies so private vault notes/sources never leak;
  -- otherwise project the private copies with private = true (owner-only).
  effective_privacy as (
    select app_id, tag_id, bool_and(private) as all_private
    from raw_vault_tags
    group by app_id, tag_id
  ),
  vault_tag_rows as (
    select r.*, ep.all_private as row_private
    from raw_vault_tags r
    join effective_privacy ep on ep.app_id = r.app_id and ep.tag_id = r.tag_id
    where ep.all_private or not r.private
  )
  insert into public.stock_tags (
    user_id, app_id, tag_id, private, source,
    value_number, value_date, value_text, value_texts, updated_at
  )
  select
    p_user_id, app_id, tag_id, row_private, 'vault'::public.stock_tag_source,
    null::numeric, min(value_date), null::text, null::text[], now()
  from vault_tag_rows
  where value_type = 'date'
    and value_date is not null
  group by app_id, tag_id, row_private

  union all

  select
    p_user_id, app_id, tag_id, row_private, 'vault'::public.stock_tag_source,
    max(value_number), null::date, null::text, null::text[], now()
  from vault_tag_rows
  where value_type in ('boolean', 'number')
    and value_number is not null
  group by app_id, tag_id, row_private
  having max(value_number) > 0

  union all

  select
    p_user_id, app_id, tag_id, row_private, 'vault'::public.stock_tag_source,
    null::numeric, null::date, null::text,
    array_agg(distinct btrim(elem) order by btrim(elem)),
    now()
  from vault_tag_rows
  cross join lateral unnest(coalesce(value_texts, array[]::text[])) as elem
  where value_type in ('multi_select', 'region_list', 'package_id')
    and btrim(elem) <> ''
  group by app_id, tag_id, row_private

  union all

  select
    p_user_id, app_id, tag_id, row_private, 'vault'::public.stock_tag_source,
    null::numeric, null::date,
    case when count(distinct btrim(value_text)) = 1 then min(btrim(value_text)) else null end,
    array_agg(distinct btrim(value_text) order by btrim(value_text)),
    now()
  from vault_tag_rows
  where value_type in ('text', 'select')
    and nullif(btrim(value_text), '') is not null
  group by app_id, tag_id, row_private;
end;
$$ language plpgsql security definer;

comment on function sync_user_app_stock(uuid, integer[]) is 'Recompute stock tags for a user''s apps from unspent vault entries and vault tags';

revoke execute on function public.sync_user_app_stock(uuid, integer[]) from public, anon, authenticated;

-- Sync stock when vault entries change
create or replace function vault_entries_sync_stock_insert()
returns trigger
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_app_ids integer[];
begin
  for v_user_id, v_app_ids in
    select user_id, array_agg(distinct app_id order by app_id)
    from new_rows
    where trade_id is null
    group by user_id
  loop
    perform public.sync_user_app_stock(v_user_id, v_app_ids);
  end loop;

  return null;
end;
$$ language plpgsql security definer;

create or replace function vault_entries_sync_stock_update()
returns trigger
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_app_ids integer[];
begin
  -- Skip updates that only touch non-stock columns such as revealed_at or updated_at.
  for v_user_id, v_app_ids in
    with changed as (
      select
        o.user_id as old_user_id,
        o.app_id as old_app_id,
        o.trade_id as old_trade_id,
        n.user_id as new_user_id,
        n.app_id as new_app_id,
        n.trade_id as new_trade_id
      from old_rows o
      join new_rows n on n.id = o.id
      where o.trade_id is distinct from n.trade_id
        or o.type is distinct from n.type
        or o.group_id is distinct from n.group_id
        or o.app_id is distinct from n.app_id
        or o.user_id is distinct from n.user_id
    )
    select user_id, array_agg(distinct app_id order by app_id)
    from (
      select old_user_id as user_id, old_app_id as app_id from changed where old_trade_id is null
      union
      select new_user_id as user_id, new_app_id as app_id from changed where new_trade_id is null
    ) affected
    group by user_id
  loop
    perform public.sync_user_app_stock(v_user_id, v_app_ids);
  end loop;

  return null;
end;
$$ language plpgsql security definer;

create or replace function vault_entries_sync_stock_delete()
returns trigger
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_app_ids integer[];
begin
  for v_user_id, v_app_ids in
    select user_id, array_agg(distinct app_id order by app_id)
    from old_rows
    where trade_id is null
    group by user_id
  loop
    perform public.sync_user_app_stock(v_user_id, v_app_ids);
  end loop;

  return null;
end;
$$ language plpgsql security definer;

-- Sync stock when vault tags change
create or replace function vault_tags_sync_stock_insert()
returns trigger
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_app_ids integer[];
begin
  for v_user_id, v_app_ids in
    select vg.user_id, array_agg(distinct ve.app_id order by ve.app_id)
    from new_rows nr
    join public.vault_groups vg on vg.id = nr.vault_group_id
    join public.vault_entries ve
      on ve.group_id = nr.vault_group_id
      and ve.user_id = vg.user_id
      and ve.trade_id is null
    group by vg.user_id
  loop
    perform public.sync_user_app_stock(v_user_id, v_app_ids);
  end loop;

  return null;
end;
$$ language plpgsql security definer;

create or replace function vault_tags_sync_stock_update()
returns trigger
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_app_ids integer[];
begin
  for v_user_id, v_app_ids in
    select vg.user_id, array_agg(distinct ve.app_id order by ve.app_id)
    from (
      select vault_group_id from old_rows
      union
      select vault_group_id from new_rows
    ) changed
    join public.vault_groups vg on vg.id = changed.vault_group_id
    join public.vault_entries ve
      on ve.group_id = changed.vault_group_id
      and ve.user_id = vg.user_id
      and ve.trade_id is null
    group by vg.user_id
  loop
    perform public.sync_user_app_stock(v_user_id, v_app_ids);
  end loop;

  return null;
end;
$$ language plpgsql security definer;

create or replace function vault_tags_sync_stock_delete()
returns trigger
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_app_ids integer[];
begin
  for v_user_id, v_app_ids in
    select vg.user_id, array_agg(distinct ve.app_id order by ve.app_id)
    from old_rows orows
    join public.vault_groups vg on vg.id = orows.vault_group_id
    join public.vault_entries ve
      on ve.group_id = orows.vault_group_id
      and ve.user_id = vg.user_id
      and ve.trade_id is null
    group by vg.user_id
  loop
    perform public.sync_user_app_stock(v_user_id, v_app_ids);
  end loop;

  return null;
end;
$$ language plpgsql security definer;

-- Roll manual delivery counts into a single manual quantity stock tag
create or replace function stock_tags_sync_manual_quantity()
returns trigger
set search_path = ''
as $$
declare
  v_row public.stock_tags;
  v_total numeric;
  v_all_private boolean;
  v_quantity_tag_id integer;
begin
  if pg_trigger_depth() > 1 then
    return null;
  end if;

  v_row := case when tg_op = 'DELETE' then old else new end;
  if v_row.source <> 'manual' then
    return null;
  end if;

  if not exists (
    select 1 from public.tags t
    where t.id = v_row.tag_id
      and t.slug = any(array['steam_key', 'steam_gift', 'bundle_link', 'curator'])
  ) then
    return null;
  end if;

  select id into v_quantity_tag_id from public.tags where slug = 'quantity';
  if v_quantity_tag_id is null then
    return null;
  end if;

  select
    coalesce(sum(coalesce(st.value_number, 0)), 0),
    coalesce(bool_and(st.private), false)
  into v_total, v_all_private
  from public.stock_tags st
  join public.tags t on t.id = st.tag_id
  where st.user_id = v_row.user_id
    and st.app_id = v_row.app_id
    and st.source = 'manual'
    and t.slug = any(array['steam_key', 'steam_gift', 'bundle_link', 'curator']);

  if v_total > 0 then
    insert into public.stock_tags (user_id, app_id, tag_id, private, source, value_number, updated_at)
    values (v_row.user_id, v_row.app_id, v_quantity_tag_id, v_all_private, 'manual', v_total, now())
    on conflict (user_id, app_id, tag_id) do update
      set value_number = excluded.value_number,
          private = excluded.private,
          source = 'manual',
          updated_at = now();
  else
    delete from public.stock_tags
    where user_id = v_row.user_id
      and app_id = v_row.app_id
      and tag_id = v_quantity_tag_id
      and source = 'manual';
  end if;

  return null;
end;
$$ language plpgsql security definer;

comment on function stock_tags_sync_manual_quantity() is 'Keep the manual quantity stock tag aligned with manual delivery counts';

-- Triggers
create trigger vault_entries_sync_stock_insert_trigger
after insert on vault_entries
referencing new table as new_rows
for each statement
execute function vault_entries_sync_stock_insert();

create trigger vault_entries_sync_stock_update_trigger
after update on vault_entries
referencing old table as old_rows new table as new_rows
for each statement
execute function vault_entries_sync_stock_update();

create trigger vault_entries_sync_stock_delete_trigger
after delete on vault_entries
referencing old table as old_rows
for each statement
execute function vault_entries_sync_stock_delete();

create trigger vault_tags_sync_stock_insert_trigger
after insert on vault_tags
referencing new table as new_rows
for each statement
execute function vault_tags_sync_stock_insert();

create trigger vault_tags_sync_stock_update_trigger
after update on vault_tags
referencing old table as old_rows new table as new_rows
for each statement
execute function vault_tags_sync_stock_update();

create trigger vault_tags_sync_stock_delete_trigger
after delete on vault_tags
referencing old table as old_rows
for each statement
execute function vault_tags_sync_stock_delete();

create trigger stock_tags_sync_manual_quantity_trigger
after insert or update or delete on stock_tags
for each row
execute function stock_tags_sync_manual_quantity();

revoke execute on function public.stock_tags_guard_vault_rows() from public, anon, authenticated;
revoke execute on function public.vault_entries_sync_stock_insert() from public, anon, authenticated;
revoke execute on function public.vault_entries_sync_stock_update() from public, anon, authenticated;
revoke execute on function public.vault_entries_sync_stock_delete() from public, anon, authenticated;
revoke execute on function public.vault_tags_sync_stock_insert() from public, anon, authenticated;
revoke execute on function public.vault_tags_sync_stock_update() from public, anon, authenticated;
revoke execute on function public.vault_tags_sync_stock_delete() from public, anon, authenticated;
revoke execute on function public.stock_tags_sync_manual_quantity() from public, anon, authenticated;

-- Get combined tradelist apps for a user using PK probes instead of full collection scans
create or replace function get_combined_tradelist_apps(
  p_user_id uuid,
  p_app_ids integer[]
)
returns table (
  app_id integer,
  group_key text,
  sibling_app_ids integer[],
  has_standalone boolean
)
set search_path = ''
as $$
declare
  v_self boolean;
  v_app_ids integer[];
  v_visible_collection_ids text[];
  v_visible_target_ids integer[];
  v_package_tag_id integer;
begin
  if p_user_id is null then
    return;
  end if;

  select coalesce(array_agg(distinct x order by x), array[]::integer[])
  into v_app_ids
  from unnest(coalesce(p_app_ids, array[]::integer[])) as x
  where x is not null;

  if cardinality(v_app_ids) = 0 then
    return;
  end if;

  v_self := (select auth.uid()) = p_user_id;

  -- Resolve only visible tradelist collection IDs once (typically 1-10 rows)
  -- and probe collection_apps PK (collection_id, app_id) per candidate app.
  select coalesce(array_agg(c.id), array[]::text[])
  into v_visible_collection_ids
  from public.collections c
  where c.user_id = p_user_id
    and c.id in (select public.get_tradelist_collection_ids(p_user_id))
    and (v_self or not c.private);

  if cardinality(v_visible_collection_ids) = 0 then
    return;
  end if;

  select coalesce(array_agg(x order by x), array[]::integer[])
  into v_visible_target_ids
  from unnest(v_app_ids) as x
  where exists (
    select 1 from public.collection_apps ca
    where ca.collection_id = any(v_visible_collection_ids)
      and ca.app_id = x
  );

  if cardinality(v_visible_target_ids) = 0 then
    return;
  end if;

  select id into v_package_tag_id from public.tags where slug = 'package_id';

  return query
  with group_members as (
    select
      ve.group_id,
      array_agg(distinct ve.app_id order by ve.app_id) as app_ids,
      count(distinct ve.app_id) as app_count
    from public.vault_entries ve
    where ve.user_id = p_user_id
      and ve.trade_id is null
      and ve.group_id in (
        select distinct ve2.group_id
        from public.vault_entries ve2
        where ve2.user_id = p_user_id
          and ve2.trade_id is null
          and ve2.app_id = any(v_visible_target_ids)
      )
    group by ve.group_id
  ),
  standalone_apps as (
    select distinct unnest(gm.app_ids) as app_id
    from group_members gm
    where gm.app_count = 1
  ),
  vault_results as (
    select
      ve.app_id,
      case
        when v_self then 'vault:' || gm.group_id::text
        else 'vault:' || md5(gm.group_id::text)
      end as group_key,
      array(
        select gid
        from unnest(gm.app_ids) as gid
        where gid <> ve.app_id
          and exists (
            select 1 from public.collection_apps ca
            where ca.collection_id = any(v_visible_collection_ids)
              and ca.app_id = gid
          )
        order by gid
      ) as sibling_app_ids,
      exists (select 1 from standalone_apps sa where sa.app_id = ve.app_id) as has_standalone
    from public.vault_entries ve
    join group_members gm on gm.group_id = ve.group_id
    where ve.user_id = p_user_id
      and ve.trade_id is null
      and ve.app_id = any(v_visible_target_ids)
      and gm.app_count > 1
  ),
  target_packages as (
    select st.app_id, st.value_texts[1] as package_id
    from public.stock_tags st
    where v_package_tag_id is not null
      and st.user_id = p_user_id
      and st.tag_id = v_package_tag_id
      and st.app_id = any(v_visible_target_ids)
      and st.source = 'manual'
      and array_length(st.value_texts, 1) = 1
      and (v_self or not st.private)
      and not exists (
        select 1 from public.vault_entries ve
        where ve.user_id = p_user_id
          and ve.app_id = st.app_id
          and ve.trade_id is null
      )
  ),
  package_results as (
    select
      tp.app_id,
      'package:' || tp.package_id as group_key,
      array(
        select st2.app_id
        from public.stock_tags st2
        where st2.user_id = p_user_id
          and st2.tag_id = v_package_tag_id
          and st2.source = 'manual'
          and array_length(st2.value_texts, 1) = 1
          and st2.value_texts @> array[tp.package_id]
          and st2.app_id <> tp.app_id
          and (v_self or not st2.private)
          and exists (
            select 1 from public.collection_apps ca
            where ca.collection_id = any(v_visible_collection_ids)
              and ca.app_id = st2.app_id
          )
        order by st2.app_id
      ) as sibling_app_ids,
      false as has_standalone
    from target_packages tp
  )
  select * from vault_results
  union all
  select * from package_results
  order by 1, 2;
end;
$$ language plpgsql stable security definer;

comment on function get_combined_tradelist_apps(uuid, integer[]) is 'Identify combined tradelist apps for a user via unspent vault groups or shared manual package IDs';

revoke execute on function public.get_combined_tradelist_apps(uuid, integer[]) from public, anon;
grant execute on function public.get_combined_tradelist_apps(uuid, integer[]) to authenticated, service_role;
