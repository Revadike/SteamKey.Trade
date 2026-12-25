alter table public.users drop constraint if exists users_custom_url_check;

alter table public.users add constraint users_custom_url_check check (
  custom_url ~ '^[a-zA-Z0-9_-]+$'
  and (custom_url is null or length(custom_url) between 1 and 32)
  and custom_url !~ '^76561\d{12}$'
);

alter table public.users drop constraint if exists users_avatar_check;

alter table public.users add constraint users_avatar_check check (
  avatar is null or is_allowed_host(avatar, array[
    'localhost',
    '127.0.0.1',
    '*.steamstatic.com',
    '*.supabase.co',
    'steamkey.trade',
    'supabase.steamkey.trade'
  ])
);

alter table public.users drop constraint if exists users_background_check;

alter table public.users add constraint users_background_check check (
  background is null or is_allowed_host(background, array[
    'localhost',
    '127.0.0.1',
    '*.steamstatic.com',
    '*.supabase.co',
    'steamkey.trade',
    'supabase.steamkey.trade'
  ])
);
