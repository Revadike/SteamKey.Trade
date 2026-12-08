-- Tags store their style (color and icon) and the list of collection/vault types
-- they are offered for on a single row per title, so the tag vocabulary has one
-- source of truth instead of one row per tag type.

alter table public.tags
  add column color text default 'grey',
  add column icon text default 'mdi-tag',
  add column types tag_type[] not null default '{}';

update public.tags
set
  color = case title
    when 'Playtime' then 'blue'
    when 'Priority' then 'amber'
    when 'Edition' then 'deep-purple'
    when 'Note' then 'blue-grey'
    when 'Package ID' then 'indigo'
    when 'Region Lock' then 'teal'
    when 'Expiry' then 'orange'
    when 'Count' then 'pink'
    else color
  end,
  icon = case title
    when 'Playtime' then 'mdi-clock-outline'
    when 'Priority' then 'mdi-flag-outline'
    when 'Edition' then 'mdi-certificate-outline'
    when 'Note' then 'mdi-note-text-outline'
    when 'Package ID' then 'mdi-package-variant-closed'
    when 'Region Lock' then 'mdi-earth'
    when 'Expiry' then 'mdi-calendar-clock'
    when 'Count' then 'mdi-pound'
    else icon
  end;

-- Fold the per-type rows into one row per title, keeping the lowest id as canonical
update public.tags t
set types = merged.types
from (
  select title, array_agg(distinct type order by type) as types
  from public.tags
  where type is not null
  group by title
) merged
where t.title = merged.title;

create temp table tag_id_remap as
select id as old_id, min(id) over (partition by title) as new_id
from public.tags;

-- Point collection tags at the canonical row, keeping an existing value
update public.collection_tags keep
set body = src.body
from public.collection_tags src
join tag_id_remap m on m.old_id = src.tag_id
where keep.collection_id = src.collection_id
and keep.app_id = src.app_id
and keep.tag_id = m.new_id
and m.old_id <> m.new_id
and keep.body is null
and src.body is not null;

delete from public.collection_tags ct
using tag_id_remap m
where ct.tag_id = m.old_id
and m.old_id <> m.new_id
and exists (
  select 1
  from public.collection_tags keep
  where keep.collection_id = ct.collection_id
  and keep.app_id = ct.app_id
  and keep.tag_id = m.new_id
);

update public.collection_tags ct
set tag_id = m.new_id
from tag_id_remap m
where ct.tag_id = m.old_id
and m.old_id <> m.new_id;

-- Same for vault tags
update public.vault_tags keep
set body = src.body
from public.vault_tags src
join tag_id_remap m on m.old_id = src.tag_id
where keep.vault_entry_id = src.vault_entry_id
and keep.tag_id = m.new_id
and m.old_id <> m.new_id
and keep.body is null
and src.body is not null;

delete from public.vault_tags vt
using tag_id_remap m
where vt.tag_id = m.old_id
and m.old_id <> m.new_id
and exists (
  select 1
  from public.vault_tags keep
  where keep.vault_entry_id = vt.vault_entry_id
  and keep.tag_id = m.new_id
);

update public.vault_tags vt
set tag_id = m.new_id
from tag_id_remap m
where vt.tag_id = m.old_id
and m.old_id <> m.new_id;

-- Trade snapshots freeze tag ids; point them at the canonical rows. The snapshot
-- guard trigger rejects snapshot updates, so it is paused for the remap.
alter table public.trade_apps disable trigger trade_apps_validate_updates_trigger;

update public.trade_apps ta
set snapshot = jsonb_set(ta.snapshot, '{tags,tag_id}', to_jsonb(m.new_id))
from tag_id_remap m
where ta.snapshot->'tags'->>'tag_id' = m.old_id::text
and m.old_id <> m.new_id;

alter table public.trade_apps enable trigger trade_apps_validate_updates_trigger;

delete from public.tags t
using tag_id_remap m
where t.id = m.old_id
and m.old_id <> m.new_id;

drop table tag_id_remap;

alter table public.tags
  drop column type,
  add constraint tags_title_key unique (title);

-- Function to sync vault counts when track_vault_copies is enabled/disabled
create or replace function public.sync_vault_counts_on_pref_update()
returns trigger
set search_path = ''
as $$
declare
  v_user_id uuid := new.user_id;
  v_master_tradelist_id text;
  v_tag_id integer;
  v_app_id integer;
  v_count integer;
  v_enabled boolean := new.track_vault_copies;
begin
  -- Find master tradelist for user
  select id into v_master_tradelist_id from public.collections where user_id = v_user_id and master = true and type = 'tradelist';
  if v_master_tradelist_id is null then
    return null;
  end if;

  -- Find tag id for 'Count' tag, offered in tradelists
  select id into v_tag_id from public.tags where title = 'Count';
  if v_tag_id is null then
    -- Optionally, create the tag if not exists
    insert into public.tags (title, types) values ('Count', array['tradelist'::public.tag_type]) returning id into v_tag_id;
  else
    -- Make sure tradelists offer the tag
    update public.tags set types = types || 'tradelist'::public.tag_type where id = v_tag_id and not ('tradelist' = any(types));
  end if;

  if v_enabled and not old.track_vault_copies then
    -- Enabled: set all counts
    for v_app_id, v_count in select app_id, count(*) from public.vault_entries where user_id = v_user_id and trade_id is null group by app_id loop
      -- Remove any existing tag first
      delete from public.collection_tags where collection_id = v_master_tradelist_id and app_id = v_app_id and tag_id = v_tag_id;
      -- Insert tag with count
      insert into public.collection_tags (collection_id, app_id, tag_id, body) values (v_master_tradelist_id, v_app_id, v_tag_id, v_count::text);
    end loop;
  elsif not v_enabled and old.track_vault_copies then
    -- Disabled: remove all tags for apps that exist in vault_entries
    for v_app_id in select distinct app_id from public.vault_entries where user_id = v_user_id loop
      delete from public.collection_tags where collection_id = v_master_tradelist_id and app_id = v_app_id and tag_id = v_tag_id;
    end loop;
  end if;
  return null;
end;
$$ language plpgsql security definer;

-- Function: update_vault_count(p_user_id uuid, p_app_id integer, p_delta integer)
create or replace function public.update_vault_count(p_user_id uuid, p_app_id integer, p_delta integer)
returns void
set search_path = ''
as $$
declare
  v_track boolean;
  v_master_tradelist_id text;
  v_tag_id integer;
  v_existing_body text;
  v_new_count integer;
begin
  -- Check if user has track_vault_copies enabled
  select track_vault_copies into v_track from public.preferences where user_id = p_user_id;
  if not v_track then
    return;
  end if;

  -- Find master tradelist for user
  select id into v_master_tradelist_id from public.collections where user_id = p_user_id and master = true and type = 'tradelist';
  if v_master_tradelist_id is null then
    return;
  end if;

  -- Find tag id for 'Count' tag, offered in tradelists
  select id into v_tag_id from public.tags where title = 'Count';
  if v_tag_id is null then
    -- Optionally, create the tag if not exists
    insert into public.tags (title, types) values ('Count', array['tradelist'::public.tag_type]) returning id into v_tag_id;
  else
    -- Make sure tradelists offer the tag
    update public.tags set types = types || 'tradelist'::public.tag_type where id = v_tag_id and not ('tradelist' = any(types));
  end if;

  -- Check if tag already exists for this app in master tradelist
  select body into v_existing_body from public.collection_tags where collection_id = v_master_tradelist_id and app_id = p_app_id and tag_id = v_tag_id;

  if v_existing_body is not null then
    -- Parse as integer, add delta
    v_new_count := coalesce((v_existing_body)::integer, 0) + p_delta;
    if v_new_count <= 0 then
      -- Remove tag if count is zero or less
      delete from public.collection_tags where collection_id = v_master_tradelist_id and app_id = p_app_id and tag_id = v_tag_id;
    else
      -- Update tag value
      update public.collection_tags set body = v_new_count::text where collection_id = v_master_tradelist_id and app_id = p_app_id and tag_id = v_tag_id;
    end if;
  else
    if p_delta > 0 then
      -- Insert new tag with value
      insert into public.collection_tags (collection_id, app_id, tag_id, body) values (v_master_tradelist_id, p_app_id, v_tag_id, p_delta::text);
    end if;
  end if;
end;
$$ language plpgsql security invoker;
