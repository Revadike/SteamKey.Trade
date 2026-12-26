-- Mark existing users with trade experience in the last 6 months as having completed the guided tour; everyone else starts fresh and gets offered the tour
insert into public.preferences (user_id, tutorial_step)
select
  u.id,
  case
    when (
      exists (
        select 1
        from public.trades t
        where t.sender_id = u.id
      )
      or exists (
        select 1
        from public.trades t
        where t.receiver_id = u.id
          and t.status = 'completed'
      )
    )
    and greatest(
      au.last_sign_in_at,
      (
        select max(greatest(s.updated_at, s.refreshed_at at time zone 'utc'))
        from auth.sessions s
        where s.user_id = u.id
      )
    ) >= now() - interval '6 months'
    then -1
    else null
  end
from public.users u
left join auth.users au
  on au.id = u.id
on conflict (user_id) do update
set tutorial_step = excluded.tutorial_step
where public.preferences.tutorial_step is distinct from excluded.tutorial_step;