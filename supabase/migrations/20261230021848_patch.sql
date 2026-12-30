create view leaderboard
with (security_invoker = true)
as
select
  us.*,
  u.display_name,
  u.region,
  u.created_at
from public.user_statistics us
inner join public.users u
  on u.id = us.user_id;

comment on view leaderboard is 'User statistics combined with public profile fields for the leaderboard';