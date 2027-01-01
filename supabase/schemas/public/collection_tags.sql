-- Create collection_tags table
create table collection_tags (
  collection_id text not null,
  app_id integer not null,
  tag_id integer not null references tags(id) on delete cascade,
  value_number numeric default null,
  value_date date default null,
  value_text text default null,
  value_texts text[] default null,
  private boolean not null default false,
  updated_at timestamptz default null,
  created_at timestamptz default now(),
  primary key (collection_id, app_id, tag_id),
  foreign key (collection_id, app_id) references collection_apps (collection_id, app_id) on delete cascade
);

-- Add table comment
comment on table collection_tags is 'Tags associated with apps in collections';

comment on column collection_tags.collection_id is 'Collection of the tagged app membership';
comment on column collection_tags.app_id is 'App whose collection membership is tagged';
comment on column collection_tags.tag_id is 'Tag applied to the membership';
comment on column collection_tags.value_number is 'Numeric tag value';
comment on column collection_tags.value_date is 'Date tag value';
comment on column collection_tags.value_text is 'Single text or select tag value';
comment on column collection_tags.value_texts is 'Array tag value';
comment on column collection_tags.private is 'Whether the tag is only visible to the collection owner';
comment on column collection_tags.updated_at is 'When the tag was last updated';
comment on column collection_tags.created_at is 'When the tag was created';

-- Add indexes
create index collection_tags_num_idx on public.collection_tags using btree (collection_id, tag_id, value_number, app_id) where value_number is not null;
create index collection_tags_date_idx on public.collection_tags using btree (collection_id, tag_id, value_date, app_id) where value_date is not null;
create index collection_tags_texts_gin_idx on public.collection_tags using gin (value_texts) where value_texts is not null;

-- Create trigger
create trigger collection_tags_ensure_app_exists
before insert on collection_tags
for each row
execute function ensure_app_exists();

-- Add date management triggers
create trigger collection_tags_update_dates
before update on collection_tags
for each row
execute function update_dates();

create trigger collection_tags_insert_dates
before insert on collection_tags
for each row
execute function insert_dates();

-- Enable RLS
alter table collection_tags enable row level security;

-- Allow read access for public collection tags and own collection tags
create policy collection_tags_select on collection_tags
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

-- Allow creation for own collections only
create policy collection_tags_insert on collection_tags
for insert
to authenticated
with check (
  exists (
    select 1 from public.collections c
    where c.id = collection_id
      and c.user_id = (select auth.uid())
  )
);

-- Allow update for own collections only
create policy collection_tags_update on collection_tags
for update
to authenticated
using (
  exists (
    select 1 from public.collections c
    where c.id = collection_id
      and c.user_id = (select auth.uid())
  )
)
with check (
  exists (
    select 1 from public.collections c
    where c.id = collection_id
      and c.user_id = (select auth.uid())
  )
);

-- Allow deletion for own collections only
create policy collection_tags_delete on collection_tags
for delete
to authenticated
using (
  exists (
    select 1 from public.collections c
    where c.id = collection_id
      and c.user_id = (select auth.uid())
  )
);
