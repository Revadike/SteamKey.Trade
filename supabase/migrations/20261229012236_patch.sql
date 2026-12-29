drop policy reviews_insert on public.reviews;

create policy reviews_insert on public.reviews
for insert
to authenticated
with check (
  user_id = (select auth.uid())
  and user_id != subject_id
  and exists (
    select 1 from public.trades
    where
      (sender_id = subject_id and receiver_id = user_id)
      or
      (status = 'completed' and sender_id = user_id and receiver_id = subject_id)
  )
);
