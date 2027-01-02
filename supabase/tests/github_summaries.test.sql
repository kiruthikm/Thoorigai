-- Tests for 20270111120000_github_summaries: nothing is written before the person said yes, and a summary is read by
-- the person whose commits it is about and nobody else, admins included.
begin;
select plan(25);

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data, aud, role)
values
  ('00000000-0000-4000-8000-0000000018a1', 'gs-admin@example.test', '{"role":"admin"}', '{"full_name":"GS Admin"}', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000018c1', 'gs-staff@example.test', '{"role":"staff"}', '{"full_name":"GS Staff"}', 'authenticated', 'authenticated');
insert into public.github_connections (user_id, github_id, login)
values ('00000000-0000-4000-8000-0000000018a1', 801, 'boss'), ('00000000-0000-4000-8000-0000000018c1', 802, 'priya');
insert into public.github_commits (user_id, sha, repo, message, committed_at, work_date)
values
  ('00000000-0000-4000-8000-0000000018a1', repeat('1', 40), 'academy/office', 'Boss work', now(), public.current_india_date()),
  ('00000000-0000-4000-8000-0000000018c1', repeat('2', 40), 'academy/site', 'Add page', now(), public.current_india_date());

create function pg_temp.line(p_summary text, p_messages integer default 1, p_repo text default 'academy/site')
returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('work_date', public.current_india_date(), 'repo', p_repo,
    'summary', p_summary, 'messages', p_messages))
$$;

select has_column('public', 'github_connections', 'summaries', 'a connection holds the answer');
select is((select count(*)::int from public.github_connections where github_id in (801, 802) and summaries is not null), 0,
  'which is empty until the person is asked');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000018c1","role":"authenticated"}', true);
select throws_ok($$ update public.github_connections set summaries = true $$, '42501', null, 'it is not changed directly');
select throws_ok($$ insert into public.github_summaries (user_id, work_date, repo, summary, messages)
  values ('00000000-0000-4000-8000-0000000018c1', current_date, 'academy/site', 'x', 1) $$, '42501', null, 'nor is a summary');

-- ── Before and after saying yes ──────────────────────────────────────────────
select lives_ok($$ select public.save_github_summaries(pg_temp.line('Too soon')) $$, 'a summary before the person said yes');
select is((select count(*)::int from public.github_summaries), 0, 'is not kept');
select throws_ok($$ select public.set_github_summaries(null) $$, '22023', null, 'the answer is yes or no');
select lives_ok($$ select public.set_github_summaries(true) $$, 'the person says yes');
select is((select summaries from public.github_connections), true, 'for themselves');
select lives_ok($$ select public.save_github_summaries(pg_temp.line('Added a page')) $$, 'now it is kept');
select is((select summary || '|' || messages || '|' || cardinality(earlier) from public.github_summaries), 'Added a page|1|0', 'as written');

-- ── A newer one ──────────────────────────────────────────────────────────────
select lives_ok($$ select public.save_github_summaries(pg_temp.line('Added two pages', 2)) $$, 'more commits, a newer summary');
select is((select summary || '|' || messages || '|' || array_to_string(earlier, ',') from public.github_summaries),
  'Added two pages|2|Added a page', 'which remembers what it said before');
select lives_ok($$ select public.save_github_summaries(pg_temp.line('Added two pages', 3)) $$, 'the same words again');
select is((select messages || '|' || array_to_string(earlier, ',') from public.github_summaries), '3|Added a page', 'are not an earlier version');
select lives_ok($$ select public.save_github_summaries(pg_temp.line('Version ' || n)) from generate_series(1, 40) n $$, 'many in one day');
select is((select cardinality(earlier) || '|' || earlier[30] from public.github_summaries), '30|Version 39', 'only the last 30 are remembered');
select lives_ok($$ select public.save_github_summaries(pg_temp.line('Not mine', 1, 'academy/office')) $$, 'a repository without own commits');
select is((select count(*)::int from public.github_summaries), 1, 'is left out');
select throws_ok($$ select public.save_github_summaries(pg_temp.line(E'Two\nlines')) $$, '23514', null, 'a summary is one line');

-- ── Who reads it, and stopping ───────────────────────────────────────────────
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000018a1","role":"authenticated"}', true);
select is((select count(*)::int from public.github_summaries), 0, 'an admin does not read it');
set local role anon;
select throws_ok($$ select public.set_github_summaries(true) $$, '42501', null, 'a visitor cannot answer');
reset role;
select is((select count(*)::int from public.audit_log where table_name like 'github%'), 0, 'the audit log says nothing');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000018c1","role":"authenticated"}', true);
select lives_ok($$ select public.set_github_summaries(false) $$, 'the person says no');
reset role;
select is((select count(*) || '|' || (select string_agg(coalesce(c.summaries::text, 'empty'), ',' order by c.github_id)
    from public.github_connections c where c.github_id in (801, 802)) from public.github_summaries), '0|empty,false',
  'their summaries are gone, and nobody else''s answer changed');

select * from finish();
rollback;
