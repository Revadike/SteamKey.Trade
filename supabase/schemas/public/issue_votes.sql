-- Create issue_votes table
create table issue_votes (
  issue_number integer not null check (issue_number > 0),
  user_id uuid not null references users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (issue_number, user_id)
);

-- Add table comment
comment on table issue_votes is 'Upvotes on GitHub issues cast by site users';

comment on column issue_votes.issue_number is 'GitHub issue number in the configured repository';
comment on column issue_votes.user_id is 'User who cast the vote';
comment on column issue_votes.created_at is 'When the vote was cast';

-- Add index for per-user lookups
create index issue_votes_user_id_idx on issue_votes (user_id);

-- Add date management trigger
create trigger issue_votes_insert_dates
before insert on issue_votes
for each row
execute function insert_dates();

-- Enable RLS
alter table issue_votes enable row level security;

-- Allow read access for all users
create policy issue_votes_select on issue_votes
for select
to authenticated, anon
using (true);

-- Allow inserting votes only as the authenticated user
create policy issue_votes_insert on issue_votes
for insert
to authenticated
with check ((select auth.uid()) = user_id);

-- Allow deleting votes only as the authenticated user
create policy issue_votes_delete on issue_votes
for delete
to authenticated
using ((select auth.uid()) = user_id);
