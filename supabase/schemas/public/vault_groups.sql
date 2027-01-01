-- Create vault groups table
create table vault_groups (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  created_at timestamptz default now(),
  unique (id, user_id)
);

-- Add table comment
comment on table vault_groups is 'Key groups; entries for all apps activated by one key share a group';

comment on column vault_groups.id is 'Unique identifier of the key group';
comment on column vault_groups.user_id is 'Owner of the key group';
comment on column vault_groups.created_at is 'When the key group was created';

-- Add indexes
create index vault_groups_user_id_idx on public.vault_groups using btree (user_id);

-- Enable RLS
alter table vault_groups enable row level security;

-- Allow read access for own vault groups only
create policy vault_groups_select on vault_groups
for select
to authenticated
using ((select auth.uid()) = user_id);

-- Allow creation for own vault groups only
create policy vault_groups_insert on vault_groups
for insert
to authenticated
with check ((select auth.uid()) = user_id);

-- Allow deletion for own vault groups only
create policy vault_groups_delete on vault_groups
for delete
to authenticated
using ((select auth.uid()) = user_id);
