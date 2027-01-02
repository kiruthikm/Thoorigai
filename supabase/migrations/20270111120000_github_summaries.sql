-- ══════════════════════════════════════════════════════════════════════════
-- Migration: a written summary of a day's commits (decision 2026-12-31)
--
--   A person who agrees gets one written sentence per repository and day instead of their commit messages joined
--   together. An AI service writes it from the commit messages, so nothing is sent for anyone who has not said yes:
--   for the people who connected before this, the answer starts empty and they are asked once.
--
--   Like the commits, a summary is private to the person, has no audit trigger and is deleted after 7 days.
--
--   Added:
--     public.github_connections.summaries          yes, no, or not asked yet (null)
--     public.github_summaries                      the written sentences
--     public.set_github_summaries(on)              the person, for themselves; "no" deletes what was written
--     public.save_github_summaries(lines)          the person, for days and repositories they have commits in
--   Changed:
--     cron job github-commit-cleanup               also deletes old summaries
--
-- Rollback (the cron job goes back to what 20270110120000 scheduled):
--   select cron.schedule('github-commit-cleanup', '41 20 * * *',
--     $job$delete from public.github_commits where work_date < public.current_india_date() - 7$job$);
--   drop function public.save_github_summaries(jsonb), public.set_github_summaries(boolean);
--   drop table public.github_summaries;
--   alter table public.github_connections drop column summaries;
-- ══════════════════════════════════════════════════════════════════════════

alter table public.github_connections add column summaries boolean;

comment on column public.github_connections.summaries is
  'Whether the person lets an AI service read their commit messages to write a summary; null until they are asked.';

create table public.github_summaries (
  user_id uuid not null references public.github_connections (user_id) on delete cascade,
  work_date date not null,
  repo text not null check (char_length(repo) between 1 and 200),
  -- One line: each line of an update is its own item.
  summary text not null check (char_length(summary) between 1 and 300 and summary !~ '[\r\n]'),
  -- How many different messages it was written from; more of them means it is out of date.
  messages integer not null check (messages > 0),
  -- What it said before, so a newer one can take the place of an older one in the person's update.
  earlier text[] not null default '{}',
  primary key (user_id, work_date, repo)
);

comment on table public.github_summaries is
  'A sentence per repository and day about a person''s own commits, from the last 7 days. Each person reads only their own; written only through save_github_summaries().';

alter table public.github_summaries enable row level security;
revoke all on public.github_summaries from anon, authenticated;
grant select on public.github_summaries to authenticated;
grant all on public.github_summaries to service_role;

create policy "read own github summaries" on public.github_summaries for select to authenticated
  using (user_id = (select auth.uid()));
create policy require_mfa on public.github_summaries as restrictive for all to authenticated
  using ((select guard.mfa_satisfied())) with check ((select guard.mfa_satisfied()));

-- ── Yes or no ────────────────────────────────────────────────────────────────
create or replace function public.set_github_summaries(p_on boolean)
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
  if p_on is null then
    raise exception using errcode = '22023', message = 'Say yes or no.';
  end if;
  update public.github_connections c set summaries = p_on where c.user_id = v_uid;
  if not p_on then
    delete from public.github_summaries s where s.user_id = v_uid;
  end if;
end
$function$;

comment on function public.set_github_summaries(boolean) is
  'The signed-in person agrees to written summaries of their commits, or stops them and deletes the ones kept.';

-- ── Keep what was written ────────────────────────────────────────────────────
create or replace function public.save_github_summaries(p_lines jsonb)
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
  -- Turned off or disconnected while it was being written. The lock keeps that from happening halfway.
  perform 1 from public.github_connections c where c.user_id = v_uid and c.summaries for share;
  if not found then
    return;
  end if;

  insert into public.github_summaries as s (user_id, work_date, repo, summary, messages)
  select v_uid, x.work_date, x.repo, x.summary, x.messages
    from jsonb_to_recordset(p_lines) as x (work_date date, repo text, summary text, messages integer)
   where exists (
     select 1 from public.github_commits g
      where g.user_id = v_uid and g.work_date = x.work_date and g.repo = x.repo
   )
  on conflict (user_id, work_date, repo) do update
    set summary = excluded.summary,
        messages = excluded.messages,
        -- The last 30 are plenty for one day.
        earlier = case when s.summary = excluded.summary then s.earlier
          else (s.earlier || s.summary)[greatest(1, cardinality(s.earlier) - 28):] end;
end
$function$;

comment on function public.save_github_summaries(jsonb) is
  'Keeps written summaries of the signed-in person''s own commits, for those who agreed to them.';

revoke all on function public.set_github_summaries(boolean) from public, anon, authenticated;
revoke all on function public.save_github_summaries(jsonb) from public, anon, authenticated;
grant execute on function public.set_github_summaries(boolean) to authenticated, service_role;
grant execute on function public.save_github_summaries(jsonb) to authenticated, service_role;

-- The same nightly job as before, with the summaries added. 02:11 in India.
do $do$
begin
  if exists (select 1 from pg_catalog.pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'github-commit-cleanup') then
      perform cron.unschedule('github-commit-cleanup');
    end if;
    perform cron.schedule(
      'github-commit-cleanup',
      '41 20 * * *',
      $job$delete from public.github_commits where work_date < public.current_india_date() - 7;
delete from public.github_summaries where work_date < public.current_india_date() - 7$job$
    );
  end if;
end
$do$;
