-- Add versioned key-derivation metadata and an optional password hint to credentials
alter table public.credentials
  add column version integer not null default 1,
  add column salt text default null,
  add column hint text default null,
  add column updated_at timestamptz default null;

alter table public.credentials
  add constraint credentials_version_salt_check check (
    (version = 1 and salt is null) or (version = 2 and salt is not null)
  ),
  add constraint credentials_salt_check check (salt is null or salt ~ '^[0-9a-f]{32}$'),
  add constraint credentials_hint_check check (hint is null or char_length(hint) <= 120);

comment on column public.credentials.version is 'Wrapping format version; 1 is the legacy fixed-salt PBKDF2/AES-CBC format';
comment on column public.credentials.salt is 'Per-user PBKDF2 salt (hex) for version 2 credentials';
comment on column public.credentials.hint is 'Optional password hint shown on the unlock screen; stored unencrypted and visible to database administrators';

-- Restrict updates to credential fields and hint
create or replace function public.credentials_restrict_column_changes()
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

create trigger credentials_restrict_changes
before update on public.credentials
for each row
execute function public.credentials_restrict_column_changes();

-- Allow users to update their own credentials (password change and hint edits)
create policy credentials_update on public.credentials
for update
to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);
