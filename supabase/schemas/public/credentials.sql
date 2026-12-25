-- Create credentials table
create table credentials (
  user_id uuid primary key references users(id) on delete cascade,
  encrypted_data text not null,
  iv text not null,
  -- Key-derivation version. Version 1 (null salt) keeps the legacy fixed-salt
  -- PBKDF2/AES-CBC format; version 2 uses a unique per-user salt and AES-GCM.
  version integer not null default 1,
  salt text default null check (salt is null or salt ~ '^[0-9a-f]{32}$'),
  -- Optional, unencrypted hint shown to the owner on the unlock screen.
  hint text default null check (hint is null or char_length(hint) <= 120),
  updated_at timestamptz default null,
  created_at timestamptz default now(),
  constraint credentials_version_salt_check check (
    (version = 1 and salt is null) or (version = 2 and salt is not null)
  )
);

-- Add table comment
comment on table credentials is 'Encrypted user credentials';

-- Add column comments
comment on column credentials.version is 'Wrapping format version; 1 is the legacy fixed-salt PBKDF2/AES-CBC format';
comment on column credentials.salt is 'Per-user PBKDF2 salt (hex) for version 2 credentials';
comment on column credentials.hint is 'Optional password hint shown on the unlock screen; stored unencrypted and visible to database administrators';

comment on column credentials.user_id is 'Owner of the credentials';
comment on column credentials.encrypted_data is 'Encrypted private key and vault credentials';
comment on column credentials.iv is 'Initialization vector for the encrypted credentials';
comment on column credentials.updated_at is 'When the credentials were last updated';
comment on column credentials.created_at is 'When the credentials were created';

-- Add date management triggers
create trigger credentials_update_dates
before update on credentials
for each row
execute function update_dates();

create trigger credentials_insert_dates
before insert on credentials
for each row
execute function insert_dates();

-- Restrict updates to credential fields and hint
create or replace function credentials_restrict_column_changes()
returns trigger
set search_path = ''
as $$
begin
  if new.version < old.version then
    raise exception 'Cannot downgrade credential version';
  end if;

  if (to_jsonb(new) - array['encrypted_data', 'iv', 'version', 'salt', 'hint', 'updated_at'])
     is distinct from
     (to_jsonb(old) - array['encrypted_data', 'iv', 'version', 'salt', 'hint', 'updated_at']) then
    raise exception 'Only encrypted_data, iv, version, salt, and hint can be updated in credentials';
  end if;
  return new;
end;
$$ language plpgsql security invoker;

comment on function credentials_restrict_column_changes() is 'Restrict credential updates to encrypted fields, version, salt, and hint';

create trigger credentials_restrict_changes
before update on credentials
for each row
execute function credentials_restrict_column_changes();

-- Enable RLS
alter table credentials enable row level security;

-- Allow read access for own credentials only
create policy credentials_select on credentials
for select
to authenticated
using ((select auth.uid()) = user_id);

-- Allow creation of own credentials only
create policy credentials_insert on credentials
for insert
to authenticated
with check ((select auth.uid()) = user_id);

-- Allow updating own credentials only (password change and hint edits)
create policy credentials_update on credentials
for update
to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

-- Disallow deletion for all users (vault reset runs as security definer)
