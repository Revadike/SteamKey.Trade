-- Unified typed tags, vault groups, shared stock projection, added_at, and query/export support

-- 1. Tags registry enums and columns
create type public.tag_value_type as enum (
  'boolean',
  'number',
  'date',
  'text',
  'select',
  'multi_select',
  'region_list',
  'package_id'
);

create type public.tag_scope as enum (
  'stock',
  'collection'
);

alter table public.tags
  add column slug text,
  add column value_type public.tag_value_type not null default 'text',
  add column scope public.tag_scope not null default 'collection',
  add column default_private boolean not null default false,
  add column sort_order smallint not null default 0;

update public.tags
set title = 'Quantity'
where title = 'Count';

insert into public.tags (slug, title, value_type, scope, types, color, icon, default_private, sort_order)
values
  ('quantity', 'Quantity', 'number', 'stock', '{tradelist}', 'pink', 'mdi-pound', false, 1),
  ('steam_key', 'Steam Key', 'number', 'stock', '{tradelist}', 'blue', 'mdi-key', false, 2),
  ('steam_gift', 'Steam Gift', 'number', 'stock', '{tradelist}', 'purple', 'mdi-gift', false, 3),
  ('bundle_link', 'Bundle Link', 'number', 'stock', '{tradelist}', 'cyan', 'mdi-link', false, 4),
  ('curator', 'Curator Connect', 'number', 'stock', '{tradelist}', 'indigo', 'mdi-steam', false, 5),
  ('region_lock', 'Region Lock', 'region_list', 'stock', '{vault,tradelist,custom}', 'teal', 'mdi-earth', false, 10),
  ('expiry', 'Expiry', 'date', 'stock', '{vault,tradelist,bundle,giveaway,custom}', 'orange', 'mdi-calendar-clock', false, 11),
  ('package_id', 'Package ID', 'package_id', 'stock', '{vault,tradelist,custom,steam_bundle,steam_package}', 'indigo', 'mdi-steam', false, 12),
  ('edition', 'Edition', 'text', 'stock', '{vault,tradelist,wishlist,bundle,giveaway,custom,steam_bundle,steam_package}', 'deep-purple', 'mdi-star', false, 13),
  ('must_redeem', 'Must Redeem', 'boolean', 'stock', '{vault,tradelist}', 'amber', 'mdi-timer-sand', false, 14),
  ('condition', 'Condition', 'multi_select', 'stock', '{vault,tradelist}', 'red', 'mdi-clipboard-edit-outline', false, 15),
  ('non_steam', 'Non-Steam', 'boolean', 'stock', '{vault,tradelist}', 'brown', 'mdi-alert-outline', false, 16),
  ('source', 'Source', 'text', 'stock', '{vault,tradelist}', 'blue-grey', 'mdi-store-outline', true, 17),
  ('may_keep', 'May Keep', 'boolean', 'collection', '{tradelist}', 'green', 'mdi-bookmark-outline', false, 20),
  ('no_offers', 'No Offers', 'boolean', 'collection', '{tradelist}', 'red', 'mdi-cancel', false, 21),
  ('note', 'Note', 'text', 'collection', '{vault,tradelist,wishlist,library,blacklist,bundle,giveaway,custom,steam_bundle,steam_package}', 'blue-grey', 'mdi-note-text-outline', false, 22),
  ('priority', 'Priority', 'number', 'collection', '{wishlist,custom}', 'amber', 'mdi-flag-outline', false, 23),
  ('playtime', 'Playtime', 'number', 'collection', '{library,custom}', 'blue', 'mdi-clock-outline', false, 24)
on conflict (title) do update
set slug = excluded.slug,
    value_type = excluded.value_type,
    scope = excluded.scope,
    types = excluded.types,
    color = excluded.color,
    icon = excluded.icon,
    default_private = excluded.default_private,
    sort_order = excluded.sort_order;

update public.tags t
set slug = coalesce(
  nullif(trim(both '_' from lower(regexp_replace(t.title, '[^a-zA-Z0-9]+', '_', 'g'))), ''),
  'tag'
) || '-' || t.id::text
where t.slug is null;

alter table public.tags alter column slug set not null;
alter table public.tags add constraint tags_slug_key unique (slug);

-- 2. Collection app added_at (zero-rewrite nullable column then default)
alter table public.collection_apps add column added_at timestamptz;
alter table public.collection_apps alter column added_at set default now();

create index collection_apps_collection_added_at_idx
  on public.collection_apps using btree (collection_id, added_at desc nulls last, app_id)
  where added_at is not null;

create or replace function add_collection_app(p_collection_id text, p_app_id integer, p_title text)
returns void
set search_path = ''
as $$
begin
  if not exists (select 1 from public.collections where id = p_collection_id) then
    insert into public.collections (id, private, user_id, type, title, description)
    values (p_collection_id, false, null, 'app', p_title, 'Auto-generated');
  end if;

  insert into public.collection_apps (collection_id, app_id, source, added_at)
  values (p_collection_id, p_app_id, 'sync', null)
  on conflict do nothing;
end;
$$ language plpgsql security invoker;

-- 3. Stock tags table (indexes, policies, functions and triggers added below)
create type public.stock_tag_source as enum ('vault', 'manual');

create table public.stock_tags (
  user_id uuid not null references users(id) on delete cascade,
  app_id integer not null references apps(id) on delete cascade,
  tag_id integer not null references tags(id) on delete cascade,
  private boolean not null default false,
  source public.stock_tag_source not null default 'manual',
  value_number numeric default null,
  value_date date default null,
  value_text text default null,
  value_texts text[] default null,
  updated_at timestamptz default now(),
  primary key (user_id, app_id, tag_id)
);

-- 4. Vault groups, vault entries FK and group lifecycle
create table public.vault_groups (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  created_at timestamptz default now(),
  unique (id, user_id)
);

create index vault_groups_user_id_idx on public.vault_groups using btree (user_id);

insert into public.vault_groups (id, user_id, created_at)
select group_id, user_id, min(created_at)
from public.vault_entries
group by group_id, user_id
on conflict (id) do nothing;

alter table public.vault_entries
  add constraint vault_entries_group_id_user_id_fkey
  foreign key (group_id, user_id) references public.vault_groups (id, user_id) on delete cascade;

create or replace function vault_entries_ensure_group()
returns trigger
set search_path = ''
as $$
begin
  insert into public.vault_groups (id, user_id)
  values (new.group_id, new.user_id)
  on conflict (id) do nothing;

  return new;
end;
$$ language plpgsql security invoker;

create or replace function vault_entries_delete_group()
returns trigger
set search_path = ''
as $$
begin
  if pg_trigger_depth() > 1 then
    return null;
  end if;

  delete from public.vault_entries
  where group_id = old.group_id
    and user_id = old.user_id
    and id <> old.id;

  delete from public.vault_groups
  where id = old.group_id
    and user_id = old.user_id;

  return null;
end;
$$ language plpgsql security invoker;

create trigger vault_entries_ensure_group_trigger
before insert on public.vault_entries
for each row
execute function vault_entries_ensure_group();

drop trigger if exists vault_entries_handle_vault_count_insert on public.vault_entries;
drop trigger if exists vault_entries_handle_vault_count_update on public.vault_entries;
drop trigger if exists vault_entries_handle_vault_count_delete on public.vault_entries;
drop function if exists public.vault_entries_handle_vault_count();
drop function if exists public.sync_vault_count(uuid, integer);

create or replace function reset_vault()
returns void
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception 'Not authenticated';
  end if;

  delete from public.credentials
  where user_id = v_user_id;

  delete from public.vault_groups
  where user_id = v_user_id;

  delete from public.stock_tags
  where user_id = v_user_id
    and source = 'vault';

  update public.users
  set public_key = null
  where id = v_user_id;
end;
$$ language plpgsql security definer;

-- 5. Vault tags re-keyed to vault groups
drop table public.vault_tags;

create table public.vault_tags (
  vault_group_id uuid not null references public.vault_groups(id) on delete cascade,
  tag_id integer not null references public.tags(id) on delete cascade,
  value_number numeric default null,
  value_date date default null,
  value_text text default null,
  value_texts text[] default null,
  private boolean not null default false,
  updated_at timestamptz default null,
  created_at timestamptz default now(),
  primary key (vault_group_id, tag_id)
);

create index vault_tags_tag_id_idx on public.vault_tags using btree (tag_id);

create trigger vault_tags_update_dates
before update on public.vault_tags
for each row
execute function update_dates();

create trigger vault_tags_insert_dates
before insert on public.vault_tags
for each row
execute function insert_dates();

alter table public.vault_tags enable row level security;

create policy vault_tags_select on public.vault_tags
for select
to authenticated
using (
  exists (
    select 1 from public.vault_groups vg
    where vg.id = vault_group_id
      and vg.user_id = (select auth.uid())
  )
);

create policy vault_tags_insert on public.vault_tags
for insert
to authenticated
with check (
  exists (
    select 1 from public.vault_groups vg
    where vg.id = vault_group_id
      and vg.user_id = (select auth.uid())
  )
);

create policy vault_tags_update on public.vault_tags
for update
to authenticated
using (
  exists (
    select 1 from public.vault_groups vg
    where vg.id = vault_group_id
      and vg.user_id = (select auth.uid())
  )
)
with check (
  exists (
    select 1 from public.vault_groups vg
    where vg.id = vault_group_id
      and vg.user_id = (select auth.uid())
  )
);

create policy vault_tags_delete on public.vault_tags
for delete
to authenticated
using (
  exists (
    select 1 from public.vault_groups vg
    where vg.id = vault_group_id
      and vg.user_id = (select auth.uid())
  )
);

-- 6. Collection tags typed columns, data migration and RLS
alter table public.collection_tags
  add column value_number numeric,
  add column value_date date,
  add column value_text text,
  add column value_texts text[],
  add column private boolean not null default false,
  add column updated_at timestamptz default null,
  add column created_at timestamptz default now();

insert into public.stock_tags (
  user_id,
  app_id,
  tag_id,
  private,
  source,
  value_number,
  value_date,
  value_text,
  value_texts,
  updated_at
)
select distinct on (c.user_id, ct.app_id, ct.tag_id)
  c.user_id,
  ct.app_id,
  ct.tag_id,
  false,
  'manual'::public.stock_tag_source,
  x.value_number,
  x.value_date,
  x.value_text,
  x.value_texts,
  now()
from public.collection_tags ct
join public.collections c on c.id = ct.collection_id
join public.tags t on t.id = ct.tag_id
cross join lateral (
  select
    case
      when t.slug = 'quantity' and btrim(ct.body) ~ '^[0-9]+([xX])?$'
        then substring(btrim(ct.body) from '^[0-9]+')::numeric
      when t.slug in ('steam_key', 'steam_gift', 'bundle_link', 'curator') and btrim(ct.body) ~ '^[0-9]+$'
        then btrim(ct.body)::numeric
      else null
    end as value_number,
    case
      when t.slug = 'expiry' and btrim(ct.body) ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
        then btrim(ct.body)::date
      else null
    end as value_date,
    case
      when t.slug in ('edition', 'source') and nullif(btrim(ct.body), '') is not null
        then btrim(ct.body)
      else null
    end as value_text,
    case
      when t.slug in ('edition', 'source') and nullif(btrim(ct.body), '') is not null
        then array[btrim(ct.body)]
      when t.slug = 'package_id' and btrim(ct.body) ~ '^[0-9]+$'
        then array[btrim(ct.body)]
      when t.slug = 'condition' and nullif(btrim(ct.body), '') is not null
        then array[btrim(ct.body)]
      when t.slug = 'region_lock' and (
        upper(btrim(ct.body)) in ('EU', 'NA', 'LATAM', 'SA', 'CIS', 'SEA', 'MENA', 'MEA', 'OCE', 'ROW', 'OTHER')
        or upper(btrim(ct.body)) ~ '^[A-Z]{2}$'
      )
        then array[upper(btrim(ct.body))]
      else null
    end as value_texts
) x
where c.type = 'tradelist'
  and c.user_id is not null
  and t.scope = 'stock'
  and (
    x.value_number is not null
    or x.value_date is not null
    or x.value_text is not null
    or x.value_texts is not null
  )
order by
  c.user_id,
  ct.app_id,
  ct.tag_id,
  c.master desc,
  c.updated_at desc nulls last,
  ct.collection_id;

delete from public.collection_tags ct
using public.collections c, public.tags t
where ct.collection_id = c.id
  and ct.tag_id = t.id
  and c.type = 'tradelist'
  and c.user_id is not null
  and t.scope = 'stock';

update public.collection_tags ct
set
  value_number = case
    when t.value_type = 'boolean' then 1
    when t.value_type = 'number' and btrim(ct.body) ~ '^[0-9]+(\.[0-9]+)?$' then btrim(ct.body)::numeric
    else ct.value_number
  end,
  value_date = case
    when t.slug = 'expiry' and btrim(ct.body) ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then btrim(ct.body)::date
    else ct.value_date
  end,
  value_text = case
    when t.value_type in ('text', 'select') then nullif(btrim(ct.body), '')
    else ct.value_text
  end,
  value_texts = case
    when t.slug = 'package_id' and btrim(ct.body) ~ '^[0-9]+$' then array[btrim(ct.body)]
    when t.slug = 'region_lock' and (
      upper(btrim(ct.body)) in ('EU', 'NA', 'LATAM', 'SA', 'CIS', 'SEA', 'MENA', 'MEA', 'OCE', 'ROW', 'OTHER')
      or upper(btrim(ct.body)) ~ '^[A-Z]{2}$'
    ) then array[upper(btrim(ct.body))]
    when t.value_type = 'multi_select' and nullif(btrim(ct.body), '') is not null then array[btrim(ct.body)]
    else ct.value_texts
  end
from public.tags t
where t.id = ct.tag_id;

delete from public.collection_tags
where value_number is null
  and value_date is null
  and value_text is null
  and value_texts is null;

alter table public.collection_tags drop column body;

create index collection_tags_num_idx
  on public.collection_tags using btree (collection_id, tag_id, value_number, app_id)
  where value_number is not null;

create index collection_tags_date_idx
  on public.collection_tags using btree (collection_id, tag_id, value_date, app_id)
  where value_date is not null;

create index collection_tags_texts_gin_idx
  on public.collection_tags using gin (value_texts)
  where value_texts is not null;

create trigger collection_tags_update_dates
before update on public.collection_tags
for each row
execute function update_dates();

create trigger collection_tags_insert_dates
before insert on public.collection_tags
for each row
execute function insert_dates();

drop policy if exists collection_tags_select on public.collection_tags;

create policy collection_tags_select on public.collection_tags
for select
to authenticated, anon
using (
  exists (
    select 1 from public.collections c
    where c.id = collection_id
      and (
        c.user_id = (select auth.uid())
        or (not c.private and not collection_tags.private)
      )
  )
);

-- 7. Stock tags indexes, RLS, sync functions and triggers
create index stock_tags_app_user_idx on public.stock_tags using btree (app_id, user_id);
create index stock_tags_num_idx on public.stock_tags using btree (user_id, tag_id, value_number, app_id) where value_number is not null;
create index stock_tags_date_idx on public.stock_tags using btree (user_id, tag_id, value_date, app_id) where value_date is not null;
create index stock_tags_texts_gin_idx on public.stock_tags using gin (value_texts) where value_texts is not null;

alter table public.stock_tags enable row level security;

create policy stock_tags_select on public.stock_tags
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

create policy stock_tags_insert on public.stock_tags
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

create policy stock_tags_update on public.stock_tags
for update
to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

create policy stock_tags_delete on public.stock_tags
for delete
to authenticated
using (
  user_id = (select auth.uid())
  and source = 'manual'
);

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

create trigger stock_tags_guard_vault_rows_trigger
before update on public.stock_tags
for each row
execute function stock_tags_guard_vault_rows();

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

-- Backfill stock tags for all users with unspent vault entries
do $$
declare
  v_user record;
begin
  for v_user in
    select user_id, array_agg(distinct app_id order by app_id) as app_ids
    from public.vault_entries
    where trade_id is null
    group by user_id
  loop
    perform public.sync_user_app_stock(v_user.user_id, v_user.app_ids);
  end loop;
end;
$$;

-- 8. Preferences cleanup and virtual column validation
drop trigger if exists sync_vault_counts_on_pref_update_trigger on public.preferences;
drop function if exists public.sync_vault_counts_on_pref_update();
alter table public.preferences drop column if exists track_vault_copies;

create or replace function preferences_validate_app_columns()
returns trigger
set search_path = ''
as $$
begin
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

alter table public.preferences alter column app_columns set default array['title', 'type', 'quantity', 'retail_price', 'market_price', 'plus_one', 'cards', 'achievements', 'tradelists', 'wishlists', 'added_at']::text[];

update public.preferences
set app_columns = array['title', 'type', 'quantity', 'retail_price', 'market_price', 'plus_one', 'cards', 'achievements', 'tradelists', 'wishlists', 'added_at']::text[]
where app_columns = array['title', 'type', 'retail_price', 'market_price', 'plus_one', 'cards', 'achievements', 'tradelists', 'wishlists']::text[];

-- 9. Trade snapshot and trade completion functions
create or replace function trade_apps_store_snapshot()
returns trigger
set search_path = ''
as $$
declare
  app_data jsonb;
  tag_data jsonb;
  filtered_app jsonb;
begin
  if new.snapshot is null then
    new.snapshot := jsonb_build_object();
  end if;

  select row_to_json(a)::jsonb into app_data
  from public.apps a
  where a.id = new.app_id;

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

  new.snapshot := jsonb_build_object(
    'app', filtered_app,
    'tags', tag_data
  );

  return new;
end;
$$ language plpgsql security invoker;

create or replace function trades_sync_collections(p_trade_id uuid)
returns void
set search_path = ''
as $$
declare
  v_trade public.trades%rowtype;
  v_user_id uuid;
  v_partner_id uuid;
  v_update_collections boolean;
  v_vaultless boolean;
  v_master_tradelist_id text;
  v_app_id integer;
  v_app record;
  v_remaining integer;
  v_quantity_tag_id integer;
  v_to_remove numeric;
  v_had_delivery boolean;
  v_take numeric;
  v_new_quantity numeric;
  v_stock record;
begin
  select * into v_trade from public.trades where id = p_trade_id;

  if v_trade.id is null or v_trade.status != 'completed' then
    return;
  end if;

  v_vaultless := coalesce(v_trade.sender_vaultless, false);

  for v_user_id, v_partner_id in
    select v_trade.sender_id, v_trade.receiver_id
    union all
    select v_trade.receiver_id, v_trade.sender_id
  loop
    select automatic_trade_sync into v_update_collections
    from public.preferences
    where user_id = v_user_id;

    -- Vault-backed offers are removed from every tradelist once the last
    -- unspent copy is gone, independent of the collection sync preference.
    if not v_vaultless then
      for v_app_id in
        select distinct ta.app_id
        from public.trade_apps ta
        where ta.trade_id = p_trade_id
          and ta.user_id = v_user_id
          and ta.selected = true
      loop
        select count(*) into v_remaining
        from public.vault_entries ve
        where ve.user_id = v_user_id
          and ve.app_id = v_app_id
          and ve.trade_id is null;

        if v_remaining = 0 then
          delete from public.collection_apps ca
          where ca.app_id = v_app_id
            and (
              ca.collection_id in (select public.get_tradelist_collection_ids(v_user_id))
              or ca.collection_id in (
                select ta.collection_id
                from public.trade_apps ta
                where ta.trade_id = p_trade_id
                  and ta.user_id = v_user_id
                  and ta.selected = true
                  and ta.app_id = v_app_id
                  and ta.collection_id is not null
              )
            );
        end if;
      end loop;
    end if;

    -- Skip optional collection updates for users that did not opt in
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

    if v_vaultless then
      select id into v_quantity_tag_id from public.tags where slug = 'quantity';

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

        if v_quantity_tag_id is null or not exists (
          select 1 from public.stock_tags st
          where st.user_id = v_user_id
            and st.app_id = v_app.app_id
            and st.source = 'manual'
            and st.tag_id = v_quantity_tag_id
        ) then
          delete from public.stock_tags st
          where st.user_id = v_user_id
            and st.app_id = v_app.app_id
            and st.source = 'manual';

          delete from public.collection_apps ca
          where ca.app_id = v_app.app_id
            and (
              ca.collection_id in (select public.get_tradelist_collection_ids(v_user_id))
              or ca.collection_id = v_app.collection_id
            );
          continue;
        end if;

        v_to_remove := greatest(coalesce(v_app.total, 1), 0);
        v_had_delivery := false;

        -- Consume traded copies across manual delivery counts first, then recompute quantity.
        for v_stock in
          select st.tag_id, coalesce(st.value_number, 0) as value_number
          from public.stock_tags st
          join public.tags t on t.id = st.tag_id
          where st.user_id = v_user_id
            and st.app_id = v_app.app_id
            and st.source = 'manual'
            and t.slug = any(array['steam_key', 'steam_gift', 'bundle_link', 'curator'])
            and coalesce(st.value_number, 0) > 0
          order by array_position(array['steam_key', 'steam_gift', 'bundle_link', 'curator'], t.slug)
        loop
          v_had_delivery := true;
          exit when v_to_remove <= 0;

          v_take := least(v_stock.value_number, v_to_remove);
          if v_stock.value_number - v_take <= 0 then
            delete from public.stock_tags st
            where st.user_id = v_user_id
              and st.app_id = v_app.app_id
              and st.tag_id = v_stock.tag_id;
          else
            update public.stock_tags st
            set value_number = st.value_number - v_take,
                updated_at = now()
            where st.user_id = v_user_id
              and st.app_id = v_app.app_id
              and st.tag_id = v_stock.tag_id;
          end if;

          v_to_remove := v_to_remove - v_take;
        end loop;

        if v_had_delivery then
          select coalesce(sum(greatest(coalesce(st.value_number, 0), 0)), 0)
          into v_new_quantity
          from public.stock_tags st
          join public.tags t on t.id = st.tag_id
          where st.user_id = v_user_id
            and st.app_id = v_app.app_id
            and st.source = 'manual'
            and t.slug = any(array['steam_key', 'steam_gift', 'bundle_link', 'curator']);
        else
          select coalesce(st.value_number, 0) - v_to_remove
          into v_new_quantity
          from public.stock_tags st
          where st.user_id = v_user_id
            and st.app_id = v_app.app_id
            and st.tag_id = v_quantity_tag_id
            and st.source = 'manual';
        end if;

        if coalesce(v_new_quantity, 0) > 0 then
          update public.stock_tags st
          set value_number = v_new_quantity,
              updated_at = now()
          where st.user_id = v_user_id
            and st.app_id = v_app.app_id
            and st.tag_id = v_quantity_tag_id
            and st.source = 'manual';
        else
          delete from public.stock_tags st
          where st.user_id = v_user_id
            and st.app_id = v_app.app_id
            and st.source = 'manual';

          delete from public.collection_apps ca
          where ca.app_id = v_app.app_id
            and (
              ca.collection_id in (select public.get_tradelist_collection_ids(v_user_id))
              or ca.collection_id = v_app.collection_id
            );
        end if;
      end loop;
    end if;
  end loop;
end;
$$ language plpgsql security definer;

comment on function trades_sync_collections(uuid) is 'Sync participants'' collections and shared stock after a completed trade';

-- Only the trade completion trigger should run this, clients must not call it
revoke execute on function public.trades_sync_collections(uuid) from public;
revoke execute on function public.trades_sync_collections(uuid) from anon;
revoke execute on function public.trades_sync_collections(uuid) from authenticated;

-- Create trigger function to handle if a trade is completed
create or replace function trades_handle_completed()
returns trigger
set search_path = ''
as $$
declare
  v_new_vault_entry public.vault_entries%rowtype;
  v_vault_entry public.vault_entries%rowtype;
  v_group_ids uuid[];
  v_group_id uuid;
  v_group_owner_id uuid;
  v_new_group_id uuid;
  v_entry_ids uuid[];
  v_entry_id uuid;
begin
  if new.status != 'completed' then
    return new;
  end if;

  if new.sender_vaultless = false then
    select coalesce(array_agg(distinct ve.group_id), '{}'::uuid[])
    into v_group_ids
    from public.trade_apps ta
    join public.vault_entries ve on ve.id = any(ta.vault_entries)
    where ta.trade_id = new.id
      and ta.selected = true
      and ta.vault_entries is not null
      and ve.trade_id is null;

    foreach v_group_id in array v_group_ids loop
      select coalesce(array_agg(id), '{}'::uuid[])
      into v_entry_ids
      from public.vault_entries
      where group_id = v_group_id
        and trade_id is null;

      if array_length(v_entry_ids, 1) is null then
        continue;
      end if;

      v_new_group_id := gen_random_uuid();

      select user_id into v_group_owner_id
      from public.vault_entries
      where id = v_entry_ids[1];

      insert into public.vault_groups (id, user_id)
      values (
        v_new_group_id,
        case
          when v_group_owner_id = new.sender_id then new.receiver_id
          else new.sender_id
        end
      );

      insert into public.vault_tags (
        vault_group_id,
        tag_id,
        value_number,
        value_date,
        value_text,
        value_texts,
        private
      )
      select
        v_new_group_id,
        vt.tag_id,
        vt.value_number,
        vt.value_date,
        vt.value_text,
        vt.value_texts,
        false
      from public.vault_tags vt
      where vt.vault_group_id = v_group_id
        and not vt.private;

      foreach v_entry_id in array v_entry_ids loop
        select * into v_vault_entry from public.vault_entries where id = v_entry_id;

        insert into public.vault_entries (
          user_id,
          type,
          app_id,
          trade_id,
          group_id
        ) values (
          case
          when v_vault_entry.user_id = new.sender_id then new.receiver_id
          else new.sender_id
          end,
          v_vault_entry.type,
          v_vault_entry.app_id,
          new.id,
          v_new_group_id
        ) returning * into v_new_vault_entry;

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
        where vault_entry_id = any(v_entry_ids)
          and receiver_id = v_new_vault_entry.user_id
        limit 1;

        update public.vault_entries
        set trade_id = new.id
        where id = v_vault_entry.id;
      end loop;
    end loop;
  end if;

  perform public.trades_sync_collections(new.id);

  return new;
end;
$$ language plpgsql security definer;

-- 10. Collection query RPC with typed tag filters and sorting
drop function if exists public.get_collection_filtered_apps(text[], text[], boolean, integer[], integer[], integer[], text[]);

create or replace function get_collection_filtered_apps(
  p_only_collection_ids text[] default null,
  p_exclude_collection_ids text[] default null,
  p_any_collections boolean default false,
  p_include_app_ids integer[] default null,
  p_exclude_app_ids integer[] default null,
  p_only_app_ids integer[] default null,
  p_base_collection_ids text[] default null,
  p_tag_filters jsonb default null,
  p_sort_by text default null,
  p_sort_order text default 'asc'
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
  v_base_user_id uuid;
  v_is_tradelist boolean := false;
  v_any boolean := coalesce(p_any_collections, false);
  v_where text := '';
  v_from text;
  v_exists_chain text := '';
  v_order text := '';
  v_sql text;
  v_filter jsonb;
  v_slug text;
  v_op text;
  v_tag_id integer;
  v_tag_scope text;
  v_tag_type public.tag_value_type;
  v_use_stock boolean;
  v_src text;
  v_alias text;
  v_value jsonb;
  v_val_text text;
  v_val_num numeric;
  v_texts text[];
  v_predicate text;
  v_sort_dir text;
  v_sort_slug text;
  v_sort_join text := '';
  v_sort_expr text;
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

  if v_base_count > 0 then
    with recursive base_ancestors as (
      select c.id as base_id, c.id, c.user_id, c.type, c.master
      from public.collections c
      where c.id = any(v_base_scope)

      union

      select ba.base_id, p.id, p.user_id, p.type, p.master
      from base_ancestors ba
      inner join public.collection_relations cr on cr.collection_id = ba.id
      inner join public.collections p on p.id = cr.parent_id
    )
    select
      coalesce(bool_and(exists (
        select 1 from base_ancestors ba
        where ba.base_id = c.id
          and ba.user_id is not null
          and ba.type = 'tradelist'
          and ba.master = true
      )), false),
      case when count(distinct c.user_id) = 1 then (array_agg(distinct c.user_id))[1] end
    into v_is_tradelist, v_base_user_id
    from public.collections c
    where c.id = any(v_base_scope);
  end if;

  -- Tag predicates are built before the driving query branches so every branch
  -- can append v_where unchanged.
  if p_tag_filters is not null and jsonb_typeof(p_tag_filters) = 'array' then
    for v_filter in
      select value from jsonb_array_elements(p_tag_filters)
    loop
      if jsonb_typeof(v_filter) <> 'object' then
        continue;
      end if;

      v_slug := nullif(v_filter->>'slug', '');
      v_op := lower(coalesce(nullif(v_filter->>'op', ''), 'has'));
      if v_slug is null then
        continue;
      end if;

      select t.id, t.scope::text, t.value_type
      into v_tag_id, v_tag_scope, v_tag_type
      from public.tags t
      where t.slug = v_slug;

      if v_tag_id is null then
        continue;
      end if;

      v_use_stock := v_is_tradelist and v_base_user_id is not null and v_tag_scope = 'stock';
      if v_use_stock then
        v_alias := 'st';
        v_src := format(
          'public.stock_tags st where st.user_id = %L and st.app_id = a.id and st.tag_id = %s',
          v_base_user_id::text,
          v_tag_id
        );
      else
        v_alias := 'ct';
        v_src := format(
          'public.collection_tags ct where ct.collection_id = any($6) and ct.app_id = a.id and ct.tag_id = %s',
          v_tag_id
        );
      end if;

      v_value := v_filter->'value';
      v_predicate := null;

      if v_op in ('has', 'not_has') then
        v_predicate := format(
          '%s exists (select 1 from %s)',
          case when v_op = 'not_has' then 'not' else '' end,
          v_src
        );
      elsif v_op in ('any_of', 'none_of') then
        if v_value is null or jsonb_typeof(v_value) = 'null' then
          continue;
        end if;

        if jsonb_typeof(v_value) = 'array' then
          select coalesce(array_agg(value), array[]::text[])
          into v_texts
          from jsonb_array_elements_text(v_value) as value;
        else
          v_texts := array[v_value #>> '{}'];
        end if;

        if cardinality(v_texts) = 0 then
          if v_op = 'any_of' then
            v_predicate := 'false';
          else
            continue;
          end if;
        else
          v_predicate := format(
            '%s exists (select 1 from %s and (%s.value_text = any(%L::text[]) or coalesce(%s.value_texts, array[]::text[]) && %L::text[]))',
            case when v_op = 'none_of' then 'not' else '' end,
            v_src,
            v_alias,
            v_texts,
            v_alias,
            v_texts
          );
        end if;
      elsif v_op = 'ilike' then
        v_val_text := btrim(coalesce(v_value #>> '{}', ''));
        if v_val_text = '' then
          continue;
        end if;

        v_predicate := format(
          'exists (select 1 from %s and (%s.value_text ilike %L or exists (select 1 from unnest(coalesce(%s.value_texts, array[]::text[])) as u(v) where u.v ilike %L)))',
          v_src,
          v_alias,
          '%' || v_val_text || '%',
          v_alias,
          '%' || v_val_text || '%'
        );
      else
        if v_tag_type = 'boolean' then
          v_val_text := lower(btrim(coalesce(v_value #>> '{}', '')));
          if v_val_text in ('true', '1', 'yes') then
            v_val_num := 1;
          elsif v_val_text in ('false', '0', 'no') then
            v_val_num := 0;
          else
            continue;
          end if;

          if v_op not in ('eq', 'neq') then
            continue;
          end if;

          v_predicate := format(
            '%s exists (select 1 from %s and coalesce(%s.value_number, 1) > 0)',
            case when (v_op = 'eq') = (v_val_num = 1) then '' else 'not' end,
            v_src,
            v_alias
          );
        elsif v_tag_type = 'number' then
          v_val_text := coalesce(v_value #>> '{}', '');
          if v_val_text !~ '^-?[0-9]+(\.[0-9]+)?$' then
            continue;
          end if;
          v_val_num := v_val_text::numeric;

          if v_op in ('eq', 'neq') then
            v_predicate := format(
              '%s exists (select 1 from %s and %s.value_number = %s)',
              case when v_op = 'neq' then 'not' else '' end,
              v_src,
              v_alias,
              v_val_num
            );
          elsif v_op in ('gt', 'gte', 'lt', 'lte') then
            v_predicate := format(
              'exists (select 1 from %s and %s.value_number %s %s)',
              v_src,
              v_alias,
              case v_op when 'gt' then '>' when 'gte' then '>=' when 'lt' then '<' else '<=' end,
              v_val_num
            );
          else
            continue;
          end if;
        elsif v_tag_type = 'date' then
          v_val_text := coalesce(v_value #>> '{}', '');
          if v_val_text !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
            continue;
          end if;

          if v_op in ('eq', 'neq') then
            v_predicate := format(
              '%s exists (select 1 from %s and %s.value_date = %L::date)',
              case when v_op = 'neq' then 'not' else '' end,
              v_src,
              v_alias,
              v_val_text
            );
          elsif v_op in ('gt', 'gte', 'lt', 'lte') then
            v_predicate := format(
              'exists (select 1 from %s and %s.value_date %s %L::date)',
              v_src,
              v_alias,
              case v_op when 'gt' then '>' when 'gte' then '>=' when 'lt' then '<' else '<=' end,
              v_val_text
            );
          else
            continue;
          end if;
        else
          v_val_text := coalesce(v_value #>> '{}', '');
          if v_val_text = '' then
            continue;
          end if;

          if v_op in ('eq', 'neq') then
            v_predicate := format(
              '%s exists (select 1 from %s and (%s.value_text = %L or %L = any(coalesce(%s.value_texts, array[]::text[]))))',
              case when v_op = 'neq' then 'not' else '' end,
              v_src,
              v_alias,
              v_val_text,
              v_val_text,
              v_alias
            );
          else
            continue;
          end if;
        end if;
      end if;

      if v_predicate is not null then
        v_where := case when v_where = '' then v_predicate else v_where || ' and ' || v_predicate end;
      end if;
    end loop;
  end if;

  -- Parameters passed via USING:
  -- $1 = v_only_scope, $2 = v_exclude_scope, $3 = v_include_ids,
  -- $4 = v_exclude_ids, $5 = v_only_app_ids, $6 = v_base_scope

  if v_exclude_count > 0 then
    v_where := case when v_where = '' then '' else v_where || ' and ' end
      || 'not exists (select 1 from public.collection_apps ex where ex.collection_id = any($2) and ex.app_id = a.id)';
  end if;

  if v_exclude_app_count > 0 then
    v_where := case when v_where = '' then '' else v_where || ' and ' end
      || 'not exists (select 1 from unnest($4) as exa(app_id) where exa.app_id = a.id)';
  end if;

  v_sort_dir := case when lower(coalesce(p_sort_order, 'asc')) = 'desc' then 'desc' else 'asc' end;

  -- Resolve optional collection/tag sort as a LEFT JOIN (never a per-row correlated subquery)
  -- so sorting scales cleanly to 100k+ app collections.
  if p_sort_by = 'added_at' and v_base_count > 0 then
    if v_base_count = 1 and v_include_count = 0 then
      v_sort_expr := 'c.added_at';
    else
      v_sort_join := ' left join (select ca_s.app_id, min(ca_s.added_at) as sort_val from public.collection_apps ca_s where ca_s.collection_id = any($6) group by ca_s.app_id) sort_t on sort_t.app_id = a.id';
      v_sort_expr := 'sort_t.sort_val';
    end if;
    v_order := format(' order by %s %s nulls last, a.id asc', v_sort_expr, v_sort_dir);
  elsif p_sort_by like 'tag:%' and v_base_count > 0 then
    v_sort_slug := substr(p_sort_by, 5);
    select t.id, t.scope::text, t.value_type
    into v_tag_id, v_tag_scope, v_tag_type
    from public.tags t
    where t.slug = v_sort_slug;

    if v_tag_id is not null then
      v_use_stock := v_is_tradelist and v_base_user_id is not null and v_tag_scope = 'stock';
      if v_use_stock then
        -- PK (user_id, app_id, tag_id) guarantees at most one row per app.
        v_sort_join := format(
          ' left join public.stock_tags sort_t on sort_t.user_id = %L and sort_t.app_id = a.id and sort_t.tag_id = %s',
          v_base_user_id::text,
          v_tag_id
        );
        v_sort_expr := case
          when v_tag_type = 'date' then 'sort_t.value_date'
          when v_tag_type in ('number', 'boolean') then 'sort_t.value_number'
          else 'coalesce(sort_t.value_text, array_to_string(sort_t.value_texts, '', ''))'
        end;
      elsif v_base_count = 1 then
        -- PK (collection_id, app_id, tag_id) guarantees at most one row per app.
        v_sort_join := format(
          ' left join public.collection_tags sort_t on sort_t.collection_id = $6[1] and sort_t.app_id = a.id and sort_t.tag_id = %s',
          v_tag_id
        );
        v_sort_expr := case
          when v_tag_type = 'date' then 'sort_t.value_date'
          when v_tag_type in ('number', 'boolean') then 'sort_t.value_number'
          else 'coalesce(sort_t.value_text, array_to_string(sort_t.value_texts, '', ''))'
        end;
      else
        v_sort_join := format(
          ' left join (select ct_s.app_id, %s as sort_val from public.collection_tags ct_s where ct_s.collection_id = any($6) and ct_s.tag_id = %s group by ct_s.app_id) sort_t on sort_t.app_id = a.id',
          case
            when v_tag_type = 'date' then 'min(ct_s.value_date)'
            when v_tag_type in ('number', 'boolean') then 'max(ct_s.value_number)'
            else 'min(coalesce(ct_s.value_text, array_to_string(ct_s.value_texts, '', '')))'
          end,
          v_tag_id
        );
        v_sort_expr := 'sort_t.sort_val';
      end if;

      v_order := format(' order by %s %s nulls last, a.id asc', v_sort_expr, v_sort_dir);
    end if;
  end if;

  -- Build the driving candidate set without interpolating large arrays as SQL text.
  if v_base_count > 0 then
    -- Single base collection without staged includes: drive directly from PK (collection_id, app_id)
    -- without DISTINCT so added_at is available on c without an extra scan.
    if v_base_count = 1 and v_include_count = 0 then
      v_from := 'select a.* from public.collection_apps c join public.apps a on a.id = c.app_id'
        || case when v_only_app_count > 0 then ' inner join unnest($5) as oa(app_id) on oa.app_id = a.id' else '' end
        || v_sort_join;
      v_where := 'c.collection_id = $6[1]' || case when v_where <> '' then ' and ' || v_where else '' end;
    else
      v_from := 'with candidate as ('
        || 'select distinct ca.app_id from public.collection_apps ca where ca.collection_id = any($6)'
        || case when v_include_count > 0 then ' union select inc.app_id from unnest($3) as inc(app_id)' else '' end
        || ') select a.* from candidate c join public.apps a on a.id = c.app_id'
        || case when v_only_app_count > 0 then ' inner join unnest($5) as oa(app_id) on oa.app_id = a.id' else '' end
        || v_sort_join;
    end if;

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

  v_sql := v_sql || v_order;

  return query execute v_sql
    using v_only_scope, v_exclude_scope, v_include_ids, v_exclude_ids, v_only_app_ids, v_base_scope;
end;
$$ language plpgsql stable security invoker;

comment on function get_collection_filtered_apps(text[], text[], boolean, integer[], integer[], integer[], text[], jsonb, text, text) is 'Return apps filtered by base, included, and excluded collection hierarchies, typed tag predicates, and optional added/tag sorting';

revoke execute on function public.get_collection_filtered_apps(text[], text[], boolean, integer[], integer[], integer[], text[], jsonb, text, text) from public, anon, authenticated;
grant execute on function public.get_collection_filtered_apps(text[], text[], boolean, integer[], integer[], integer[], text[], jsonb, text, text) to anon, authenticated, service_role;

-- 11. Vault groups and stock tags RLS policies
alter table public.vault_groups enable row level security;

create policy vault_groups_select on public.vault_groups
for select
to authenticated
using ((select auth.uid()) = user_id);

create policy vault_groups_insert on public.vault_groups
for insert
to authenticated
with check ((select auth.uid()) = user_id);

create policy vault_groups_delete on public.vault_groups
for delete
to authenticated
using ((select auth.uid()) = user_id);

drop function if exists public.get_vault_entries(uuid);

create or replace function get_vault_entries(p_user_id uuid)
returns table (
  app_id integer,
  group_id uuid,
  trade_id uuid,
  type public.vault_entry_type,
  value text,
  revealed_at timestamptz,
  updated_at timestamptz,
  created_at timestamptz
)
set search_path = ''
as $$
begin
  return query
  select
    ve.app_id,
    ve.group_id,
    ve.trade_id,
    ve.type,
    vv.value,
    ve.revealed_at,
    ve.updated_at,
    ve.created_at
  from public.vault_entries ve
  join public.vault_values vv on vv.vault_entry_id = ve.id
  where ve.user_id = p_user_id
    and vv.receiver_id = p_user_id;
end;
$$ language plpgsql security invoker;

comment on function get_vault_entries(uuid) is 'Return vault entries and decrypted values for their designated receiver';
