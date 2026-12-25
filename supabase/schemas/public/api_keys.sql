-- Create api_keys table
create table api_keys (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  label text not null default 'Default' check (char_length(label) between 1 and 64),
  key_hash text not null unique check (key_hash ~ '^[0-9a-f]{64}$'),
  key_prefix text not null check (char_length(key_prefix) = 12),
  last_used_at timestamptz default null,
  created_at timestamptz default now()
);

-- Add table comment
comment on table api_keys is 'Personal API keys for third-party integrations';

-- Add column comments
comment on column api_keys.key_hash is 'SHA-256 hex digest of the raw API key; raw keys are never stored';
comment on column api_keys.key_prefix is 'First characters of the raw key, shown to the owner for identification';
comment on column api_keys.last_used_at is 'When the key last authenticated a request';

comment on column api_keys.id is 'Unique identifier of the API key';
comment on column api_keys.user_id is 'Owner of the API key';
comment on column api_keys.label is 'User-visible label for the API key';
comment on column api_keys.created_at is 'When the API key was created';

create index api_keys_user_id_idx on api_keys (user_id);

create trigger api_keys_insert_dates
before insert on api_keys
for each row
execute function insert_dates();

-- Enable RLS
alter table api_keys enable row level security;

-- Clients never access this table directly; only the security definer RPCs and edge functions do
revoke all on table api_keys from public, anon, authenticated;
grant all on table api_keys to service_role;

-- Create API key for the calling user; returns the raw key once
create or replace function create_api_key(p_label text default 'Default')
returns table (
  id uuid,
  label text,
  key_prefix text,
  api_key text,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_label text := btrim(coalesce(p_label, ''));
  v_raw_key text;
  v_key public.api_keys%rowtype;
begin
  if v_user_id is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;

  if v_label = '' then
    v_label := 'Default';
  end if;

  if char_length(v_label) > 64 then
    raise exception 'Label must be 64 characters or fewer' using errcode = '22023';
  end if;

  v_raw_key := 'skt_' || replace(pg_catalog.gen_random_uuid()::text, '-', '') || replace(pg_catalog.gen_random_uuid()::text, '-', '');

  insert into public.api_keys (user_id, label, key_hash, key_prefix)
  values (
    v_user_id,
    v_label,
    encode(pg_catalog.sha256(pg_catalog.convert_to(v_raw_key, 'UTF8')), 'hex'),
    left(v_raw_key, 12)
  )
  returning * into v_key;

  return query
  select v_key.id, v_key.label, v_key.key_prefix, v_raw_key, v_key.created_at;
end;
$$;

comment on function create_api_key(text) is 'Create a personal API key for the calling user and return the raw key once';

-- List the calling user's API keys without exposing hashes or raw keys
create or replace function list_api_keys()
returns table (
  id uuid,
  label text,
  key_prefix text,
  last_used_at timestamptz,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;

  return query
  select ak.id, ak.label, ak.key_prefix, ak.last_used_at, ak.created_at
  from public.api_keys ak
  where ak.user_id = v_user_id
  order by ak.created_at desc;
end;
$$;

comment on function list_api_keys() is 'List the calling user''s API keys without exposing hashes or raw keys';

-- Revoke (delete) one of the calling user's API keys
create or replace function revoke_api_key(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;

  delete from public.api_keys ak
  where ak.id = p_id
    and ak.user_id = v_user_id;

  if not found then
    raise exception 'API key not found' using errcode = 'P0002';
  end if;
end;
$$;

comment on function revoke_api_key(uuid) is 'Revoke one of the calling user''s API keys';

-- Restrict RPC access to authenticated users and service role
revoke execute on function public.create_api_key(text) from public, anon, authenticated;
grant execute on function public.create_api_key(text) to authenticated, service_role;

revoke execute on function public.list_api_keys() from public, anon, authenticated;
grant execute on function public.list_api_keys() to authenticated, service_role;

revoke execute on function public.revoke_api_key(uuid) from public, anon, authenticated;
grant execute on function public.revoke_api_key(uuid) to authenticated, service_role;
