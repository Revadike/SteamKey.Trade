-- Create vault_tags table
create table vault_tags (
  vault_group_id uuid not null references vault_groups(id) on delete cascade,
  tag_id integer not null references tags(id) on delete cascade,
  value_number numeric default null,
  value_date date default null,
  value_text text default null,
  value_texts text[] default null,
  private boolean not null default false,
  updated_at timestamptz default null,
  created_at timestamptz default now(),
  primary key (vault_group_id, tag_id)
);

-- Add table comment
comment on table vault_tags is 'Tags associated with vault key groups';

comment on column vault_tags.vault_group_id is 'Vault key group the tag belongs to';
comment on column vault_tags.tag_id is 'Tag applied to the key group';
comment on column vault_tags.value_number is 'Numeric tag value';
comment on column vault_tags.value_date is 'Date tag value';
comment on column vault_tags.value_text is 'Single text or select tag value';
comment on column vault_tags.value_texts is 'Array tag value';
comment on column vault_tags.private is 'Whether the tag is hidden from other users and not transferred in trades';
comment on column vault_tags.updated_at is 'When the tag was last updated';
comment on column vault_tags.created_at is 'When the tag was created';

-- Add indexes
create index vault_tags_tag_id_idx on public.vault_tags using btree (tag_id);

-- Add date management triggers
create trigger vault_tags_update_dates
before update on vault_tags
for each row
execute function update_dates();

create trigger vault_tags_insert_dates
before insert on vault_tags
for each row
execute function insert_dates();

-- Enable RLS
alter table vault_tags enable row level security;

-- Allow read access for own vault tags only
create policy vault_tags_select on vault_tags
for select
to authenticated
using (
  exists (
    select 1 from public.vault_groups vg
    where vg.id = vault_group_id
      and vg.user_id = (select auth.uid())
  )
);

-- Allow creation for own vault tags only
create policy vault_tags_insert on vault_tags
for insert
to authenticated
with check (
  exists (
    select 1 from public.vault_groups vg
    where vg.id = vault_group_id
      and vg.user_id = (select auth.uid())
  )
);

-- Allow update for own vault tags only
create policy vault_tags_update on vault_tags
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

-- Allow deletion for own vault tags only
create policy vault_tags_delete on vault_tags
for delete
to authenticated
using (
  exists (
    select 1 from public.vault_groups vg
    where vg.id = vault_group_id
      and vg.user_id = (select auth.uid())
  )
);