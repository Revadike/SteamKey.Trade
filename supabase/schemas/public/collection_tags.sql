-- Create collection_tags table
create table collection_tags (
  collection_id text not null,
  app_id integer not null,
  tag_id integer not null references tags(id) on delete cascade,
  body text default null,
  primary key (collection_id, app_id, tag_id),
  foreign key (collection_id, app_id) references collection_apps (collection_id, app_id) on delete cascade
);

-- Add table comment
comment on table collection_tags is 'Tags associated with apps in collections';

comment on column collection_tags.collection_id is 'Collection of the tagged app membership';
comment on column collection_tags.app_id is 'App whose collection membership is tagged';
comment on column collection_tags.tag_id is 'Tag applied to the membership';
comment on column collection_tags.body is 'Optional tag value stored for this membership';

-- Create trigger
create trigger collection_tags_ensure_app_exists
before insert on collection_tags
for each row
execute function ensure_app_exists();

-- Enable RLS
alter table collection_tags enable row level security;

-- Allow read access for public collections and own collections
create policy collection_tags_select on collection_tags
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
create policy collection_tags_insert on collection_tags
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

-- Allow update for own collections only
create policy collection_tags_update on collection_tags
for update
to authenticated
using (
  exists (
    select 1 from collections
    where
      id = collection_id
      and user_id = (select auth.uid())
  )
)
with check (
  exists (
    select 1 from collections
    where
      id = collection_id
      and user_id = (select auth.uid())
  )
);

-- Allow deletion for own collections only
create policy collection_tags_delete on collection_tags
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
