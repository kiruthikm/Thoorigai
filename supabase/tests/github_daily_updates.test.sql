-- Tests for 20270110120000_github_daily_updates: only the server links accounts and records pushes, and commits are
-- read by the person who made them and nobody else, admins included.
begin;
select plan(33);

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data, aud, role)
values
  ('00000000-0000-4000-8000-0000000017a1', 'gh-admin@example.test', '{"role":"admin"}', '{"full_name":"GH Admin"}', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000017c1', 'gh-staff@example.test', '{"role":"staff"}', '{"full_name":"GH Staff"}', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000017c2', 'gh-other@example.test', '{"role":"staff"}', '{"full_name":"GH Other"}', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000017d1', 'gh-pending@example.test', '{}', '{"full_name":"GH Pending"}', 'authenticated', 'authenticated');

-- One commit as the server sends it, made some days ago at noon in India.
create function pg_temp.made(p_n integer, p_author text, p_message text, p_days_ago integer default 0)
returns jsonb language sql as $$
  select jsonb_build_object('sha', lpad(to_hex(p_n), 40, '0'), 'author', p_author, 'message', p_message,
    'at', ((public.current_india_date() - p_days_ago)::timestamp + interval '12 hours') at time zone 'Asia/Kolkata')
$$;

-- ── Linking ──────────────────────────────────────────────────────────────────
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000017c2","role":"authenticated"}', true);
select throws_ok($$ select public.link_github_account('00000000-0000-4000-8000-0000000017c2', 701, 'priya') $$, '42501', null,
  'a person cannot claim a GitHub account themselves');
select throws_ok($$ select public.record_github_push(701, 'priya', 'a/b', '[]') $$, '42501', null, 'nor record a push');
select throws_ok($$ insert into public.github_connections (user_id, github_id, login)
  values ('00000000-0000-4000-8000-0000000017c2', 701, 'priya') $$, '42501', null, 'nor write the connection directly');
select throws_ok($$ insert into public.github_commits (user_id, sha, repo, message, committed_at, work_date)
  values ('00000000-0000-4000-8000-0000000017c2', repeat('a', 40), 'a/b', 'x', now(), current_date) $$, '42501', null, 'nor a commit');

set local role service_role;
select lives_ok($$ select public.link_github_account('00000000-0000-4000-8000-0000000017c1', 701, 'Priya') $$, 'the server links an account');
select lives_ok($$ select public.link_github_account('00000000-0000-4000-8000-0000000017c1', 701, 'priya') $$, 'and may do so again');
select throws_like($$ select public.link_github_account('00000000-0000-4000-8000-0000000017c2', 701, 'priya') $$, 'GITHUB_ACCOUNT_TAKEN%',
  'one GitHub account belongs to one person');
select throws_ok($$ select public.link_github_account('00000000-0000-4000-8000-0000000017d1', 709, 'waiting') $$, '42501', null,
  'an account waiting for approval cannot connect');
select lives_ok($$ select public.link_github_account('00000000-0000-4000-8000-0000000017c2', 702, 'ravi') $$, 'another person links theirs');

-- ── A push ───────────────────────────────────────────────────────────────────
select is(public.record_github_push(701, 'priya', 'academy/site', jsonb_build_array(
    pg_temp.made(1, 'PRIYA', 'Add page'), pg_temp.made(2, 'priya', repeat('x', 250)), pg_temp.made(3, 'stranger', 'Not ours'),
    pg_temp.made(4, 'ravi', 'Ravi work', 1), pg_temp.made(5, 'priya', 'Too old', 8), pg_temp.made(6, 'priya', 'From the future', -2))),
  3, 'commits of connected people from the last days are kept');
select is(public.record_github_push(701, 'priya', 'academy/site', jsonb_build_array(pg_temp.made(1, 'priya', 'Add page'))),
  0, 'the same commit is kept once');
select is(public.record_github_push(999, 'stranger', 'evil/repo', jsonb_build_array(pg_temp.made(7, 'priya', 'Made up'))),
  0, 'a push by someone who is not connected is ignored, whatever name is on the commit');
select is(public.record_github_push(701, 'priya', 'academy/site', '[]'), 0, 'an empty push is fine');
reset role;
select is((select max(char_length(message)) from public.github_commits where user_id = '00000000-0000-4000-8000-0000000017c1'), 200,
  'a long message is shortened');
select is((select work_date from public.github_commits where message = 'Ravi work'), public.current_india_date() - 1,
  'a commit belongs to the day it was made');

-- Late evening in UTC is already the next day in India.
set local role service_role;
select lives_ok($$ select public.record_github_push(701, 'priya', 'academy/site', jsonb_build_array(jsonb_build_object(
    'sha', repeat('b', 40), 'author', 'priya', 'message', 'Late night',
    'at', ((public.current_india_date() - 2)::timestamp + interval '20 hours') at time zone 'UTC'))) $$, 'a late commit is recorded');
reset role;
select is((select work_date from public.github_commits where message = 'Late night'), public.current_india_date() - 1, 'on the day it was in India');

-- ── Who reads them ───────────────────────────────────────────────────────────
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000017c1","role":"authenticated"}', true);
select is((select count(*)::int from public.github_commits), 3, 'a person reads their own commits only');
select is((select string_agg(login, ',') from public.github_connections), 'priya', 'and their own connection only');
select throws_ok($$ update public.github_commits set message = 'x' $$, '42501', null, 'they do not change them');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000017a1","role":"authenticated"}', true);
select is((select count(*)::int from public.github_commits), 0, 'an admin reads nobody else''s commits');
select is((select count(*)::int from public.github_connections), 0, 'nor who has connected');
set local role anon;
select throws_ok($$ select * from public.github_commits $$, '42501', null, 'a visitor reads nothing');
reset role;
select is((select count(*)::int from public.audit_log where table_name like 'github%'), 0, 'the audit log, which admins read, says nothing either');

-- ── Changed usernames, and accounts that can no longer sign in ───────────────
set local role service_role;
select is(public.record_github_push(702, 'ravi-new', 'academy/site', jsonb_build_array(pg_temp.made(8, 'ravi-new', 'After the rename'))),
  1, 'a changed GitHub username is followed');
select lives_ok($$ select public.link_github_account('00000000-0000-4000-8000-0000000017a1', 703, 'ravi-new') $$,
  'a username someone else has now goes to them');
reset role;
select is((select string_agg(github_id::text, ',' order by github_id) from public.github_connections where github_id in (701, 702, 703)), '701,703',
  'and the out-of-date connection is gone');
update public.profiles set disabled_at = now() where id = '00000000-0000-4000-8000-0000000017c1';
set local role service_role;
select is(public.record_github_push(701, 'priya', 'academy/site', jsonb_build_array(pg_temp.made(9, 'priya', 'Disabled'))), 0,
  'nothing is kept for a disabled account');
select lives_ok($$ select public.link_github_account('00000000-0000-4000-8000-0000000017c2', 701, 'priya') $$,
  'and its GitHub account can be connected again');
reset role;
select is((select count(*)::int from public.github_commits where user_id = '00000000-0000-4000-8000-0000000017c1'), 0, 'without the old commits');

-- ── Disconnecting ────────────────────────────────────────────────────────────
set local role service_role;
select is(public.record_github_push(701, 'priya', 'academy/site', jsonb_build_array(pg_temp.made(10, 'priya', 'New owner'))), 1, 'the new owner''s commits arrive');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000017c2","role":"authenticated"}', true);
select lives_ok($$ select public.disconnect_github() $$, 'a person disconnects');
reset role;
select is((select string_agg(login, ',') from public.github_connections where github_id in (701, 702, 703)), 'ravi-new',
  'only their own connection goes, with its commits');

select * from finish();
rollback;
