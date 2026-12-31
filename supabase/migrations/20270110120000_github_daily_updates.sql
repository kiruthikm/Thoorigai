-- ══════════════════════════════════════════════════════════════════════════
-- Migration: commits from GitHub as ready-made lines in Daily updates (decision 2026-12-31)
--
--   Anyone on the team may connect their own GitHub account. When they push, GitHub tells the app, and the first
--   line of each of their commit messages is offered to them in Daily updates. Nothing is posted for them.
--
--   Commits are private to the person: admins and moderators read only what was posted. That is also why these
--   tables have no audit trigger (admins read the audit log). Commits are deleted after 7 days. No code is stored.
--
--   Added:
--     public.github_connections                                    whose GitHub account is whose
--     public.github_commits                                        recent commits of connected people
--     public.link_github_account(user, github id, login)           server only, after GitHub confirmed the account
--     public.record_github_push(sender id, login, repo, commits)   server only, from GitHub's signed message
--     public.disconnect_github()                                   the person, for themselves
--     cron job github-commit-cleanup                               daily
--
-- Rollback:
--   select cron.unschedule('github-commit-cleanup');
--   drop function public.disconnect_github(), public.record_github_push(bigint, text, text, jsonb),
--     public.link_github_account(uuid, bigint, text);
--   drop table public.github_commits, public.github_connections;
-- ══════════════════════════════════════════════════════════════════════════

create table public.github_connections (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  -- GitHub's own number for the account: it stays the same when the person changes their GitHub username.
  github_id bigint not null unique,
  login text not null check (login ~ '^[A-Za-z0-9_-]{1,100}$'),
  connected_at timestamptz not null default now()
);

comment on table public.github_connections is
  'The GitHub account a person connected. Each person reads only their own; written only through link_github_account() and disconnect_github().';

-- Commits name their author by username.
create unique index github_connections_login_idx on public.github_connections (lower(login));

create table public.github_commits (
  user_id uuid not null references public.github_connections (user_id) on delete cascade,
  sha text not null check (sha ~ '^[0-9a-f]{40,64}$'),
  repo text not null check (char_length(repo) between 1 and 200),
  -- The first line of the commit message.
  message text not null check (char_length(message) <= 200),
  committed_at timestamptz not null,
  -- The day it was made, in India.
  work_date date not null,
  primary key (user_id, sha)
);

comment on table public.github_commits is
  'Commits of connected people from the last 7 days, offered in their own Daily updates. Each person reads only their own.';

alter table public.github_connections enable row level security;
alter table public.github_commits enable row level security;
revoke all on public.github_connections, public.github_commits from anon, authenticated;
grant select on public.github_connections, public.github_commits to authenticated;
grant all on public.github_connections, public.github_commits to service_role;

create policy "read own github connection" on public.github_connections for select to authenticated
  using (user_id = (select auth.uid()));
create policy "read own github commits" on public.github_commits for select to authenticated
  using (user_id = (select auth.uid()));
create policy require_mfa on public.github_connections as restrictive for all to authenticated
  using ((select guard.mfa_satisfied())) with check ((select guard.mfa_satisfied()));
create policy require_mfa on public.github_commits as restrictive for all to authenticated
  using ((select guard.mfa_satisfied())) with check ((select guard.mfa_satisfied()));

-- ── Connect ──────────────────────────────────────────────────────────────────
-- Not callable by signed-in users: whoever could name any GitHub account here would read that person's commits.
create or replace function public.link_github_account(p_user_id uuid, p_github_id bigint, p_login text)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if not exists (
    select 1 from public.profiles p
     where p.id = p_user_id and p.role in ('admin', 'moderator', 'staff')
       and p.disabled_at is null and p.removed_at is null
  ) then
    raise exception using errcode = '42501', message = 'Only team members connect GitHub.';
  end if;

  -- An account that can no longer sign in does not keep its GitHub account from being connected again.
  delete from public.github_connections c
   using public.profiles p
   where p.id = c.user_id and c.github_id = p_github_id and c.user_id <> p_user_id
     and (p.disabled_at is not null or p.removed_at is not null);
  if exists (select 1 from public.github_connections c where c.github_id = p_github_id and c.user_id <> p_user_id) then
    raise exception using errcode = '23505', message = 'GITHUB_ACCOUNT_TAKEN: that GitHub account is connected to someone else.';
  end if;
  -- GitHub usernames can be given up and taken by someone else: the older claim is out of date.
  delete from public.github_connections c
   where lower(c.login) = lower(p_login) and c.github_id <> p_github_id;

  -- Another GitHub account than before: its commits go with it.
  delete from public.github_connections c where c.user_id = p_user_id and c.github_id <> p_github_id;
  insert into public.github_connections (user_id, github_id, login)
  values (p_user_id, p_github_id, p_login)
  on conflict (user_id) do update set login = excluded.login;
end
$function$;

comment on function public.link_github_account(uuid, bigint, text) is
  'Connects a person to the GitHub account GitHub says is theirs. Server (service role) only.';

-- ── A push ───────────────────────────────────────────────────────────────────
create or replace function public.record_github_push(
  p_sender_id bigint, p_sender_login text, p_repo text, p_commits jsonb
)
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_today date := public.current_india_date();
  v_count integer;
begin
  -- Anyone can install the app and can put any name on a commit, so only pushes by a connected person count.
  if not exists (
    select 1 from public.github_connections c
      join public.profiles p on p.id = c.user_id
     where c.github_id = p_sender_id and p.disabled_at is null and p.removed_at is null
  ) then
    return 0;
  end if;

  -- They may have changed their GitHub username since they connected.
  if p_sender_login ~ '^[A-Za-z0-9_-]{1,100}$' and exists (
    select 1 from public.github_connections c where c.github_id = p_sender_id and lower(c.login) <> lower(p_sender_login)
  ) then
    delete from public.github_connections c
     where lower(c.login) = lower(p_sender_login) and c.github_id <> p_sender_id;
    update public.github_connections c set login = p_sender_login where c.github_id = p_sender_id;
  end if;

  insert into public.github_commits (user_id, sha, repo, message, committed_at, work_date)
  select c.user_id, x.sha, p_repo, left(x.message, 200), x.at, (x.at at time zone 'Asia/Kolkata')::date
    from jsonb_to_recordset(p_commits) as x (sha text, author text, message text, at timestamptz)
    join public.github_connections c on lower(c.login) = lower(x.author)
    join public.profiles p on p.id = c.user_id and p.disabled_at is null and p.removed_at is null
   -- A new branch can bring old commits with it.
   where (x.at at time zone 'Asia/Kolkata')::date between v_today - 7 and v_today
  on conflict (user_id, sha) do nothing;
  get diagnostics v_count = row_count;
  return v_count;
end
$function$;

comment on function public.record_github_push(bigint, text, text, jsonb) is
  'Keeps the commits of connected people from one push. Server (service role) only, after GitHub''s signature was checked.';

-- ── Disconnect ───────────────────────────────────────────────────────────────
create or replace function public.disconnect_github()
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'Sign in first.';
  end if;
  if not (select guard.mfa_satisfied()) then
    raise exception using errcode = '42501', message = 'Confirm your sign-in code first';
  end if;
  -- The commits go with it (on delete cascade).
  delete from public.github_connections c where c.user_id = v_uid;
end
$function$;

comment on function public.disconnect_github() is
  'Removes the signed-in person''s GitHub connection and the commits kept for them.';

revoke all on function public.link_github_account(uuid, bigint, text) from public, anon, authenticated;
revoke all on function public.record_github_push(bigint, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.disconnect_github() from public, anon, authenticated;
grant execute on function public.link_github_account(uuid, bigint, text) to service_role;
grant execute on function public.record_github_push(bigint, text, text, jsonb) to service_role;
grant execute on function public.disconnect_github() to authenticated, service_role;

-- pg_cron is installed by 20261208120000_daily_update_reminders; creating it again fails on Supabase. Where it is
-- not installed (some local test databases) nothing is scheduled. 02:11 in India.
do $do$
begin
  if exists (select 1 from pg_catalog.pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'github-commit-cleanup') then
      perform cron.unschedule('github-commit-cleanup');
    end if;
    perform cron.schedule(
      'github-commit-cleanup',
      '41 20 * * *',
      $job$delete from public.github_commits where work_date < public.current_india_date() - 7$job$
    );
  end if;
end
$do$;
