-- Tests for 20270103120000_leave_requests: everyone asks, only admins answer, and the calendar follows.
begin;
select plan(43);

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data, aud, role)
values
  ('00000000-0000-4000-8000-0000000014a1', 'lr-admin@example.test', '{"role":"admin"}', '{"full_name":"LR Admin"}', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000014b1', 'lr-mod@example.test', '{"role":"moderator"}', '{"full_name":"LR Moderator"}', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000014c1', 'lr-staff@example.test', '{"role":"staff"}', '{"full_name":"LR Staff"}', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000014c2', 'lr-other@example.test', '{"role":"staff"}', '{"full_name":"LR Other"}', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000014d1', 'lr-pending@example.test', '{}', '{"full_name":"LR Pending"}', 'authenticated', 'authenticated');

-- Days are counted from today in India, which is what the function compares with.
create temp table lr_day as select public.current_india_date() as today;
create temp table lr_ids (name text primary key, id uuid);
grant all on lr_day, lr_ids to authenticated;
create temp view lr_all as
  select * from public.leave_requests where user_id::text like '00000000-0000-4000-8000-0000000014%';

-- ── Asking ───────────────────────────────────────────────────────────────────
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000014c1","role":"authenticated"}', true);
select lives_ok($$ insert into lr_ids select 'first', (public.request_leave(today + 10, today + 12, '  wedding ') ->> 'id')::uuid from lr_day $$,
  'staff ask for leave');
select throws_ok($$ select public.request_leave(today + 12, today + 14) from lr_day $$, '23505', null,
  'days that are already asked for are refused');
select throws_ok($$ select public.request_leave(today + 20, today + 19) from lr_day $$, '22023', null, 'the end is not before the start');
select throws_ok($$ select public.request_leave(today - 31) from lr_day $$, '22023', null, 'nor more than 30 days back');
select throws_ok($$ select public.request_leave(today + 20, today + 80) from lr_day $$, '22023', null, 'nor longer than 60 days');
select throws_ok($$ select public.request_leave(null) $$, '22023', null, 'nor without a day');
select throws_ok($$ select public.request_leave(today + 20, null, repeat('x', 501)) from lr_day $$, '22023', null, 'a reason has a limit');
select lives_ok($$ insert into lr_ids select 'sick', (public.request_leave(today - 2) ->> 'id')::uuid from lr_day $$,
  'a sick day is claimed afterwards');
select throws_ok($$ select * from public.leave_requests $$, '42501', null, 'the table is not read directly');
select throws_ok($$ update public.leave_requests set status = 'approved' $$, '42501', null, 'nor written directly');
select throws_ok($$ select public.decide_leave_request((select id from lr_ids where name = 'first'), 'approved') $$, '42501', null,
  'staff cannot approve their own');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000014b1","role":"authenticated"}', true);
select lives_ok($$ insert into lr_ids select 'mod', (public.request_leave(today + 30) ->> 'id')::uuid from lr_day $$, 'a moderator asks too');
select throws_ok($$ select public.decide_leave_request((select id from lr_ids where name = 'first'), 'approved') $$, '42501', null,
  'a moderator cannot approve');
select throws_ok($$ select public.decide_leave_request((select id from lr_ids where name = 'first'), 'rejected') $$, '42501', null, 'nor reject');
select throws_ok($$ select public.decide_leave_request((select id from lr_ids where name = 'first'), 'comment', 'hm') $$, '42501', null, 'nor comment');
select is(jsonb_array_length(public.get_leave_requests()), 1, 'and reads only their own');
select throws_ok($$ select public.save_calendar_event(null, 'leave', 'x', today + 40, null, false, true,
    '00000000-0000-4000-8000-0000000014c2') from lr_day $$, '42501', null, 'nor puts leave on the calendar directly');
select lives_ok($$ select public.save_calendar_event(null, 'event', 'LR event', today + 40) from lr_day $$, 'but still adds events');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000014d1","role":"authenticated"}', true);
select throws_ok($$ select public.request_leave(today + 5) from lr_day $$, '42501', null, 'a pending account cannot ask');
select throws_ok($$ select public.get_leave_requests() $$, '42501', null, 'nor read');

reset role;
select is((select reason from lr_all where id = (select id from lr_ids where name = 'first')), 'wedding', 'the reason is trimmed');
select is((select count(*)::int from public.notifications where entity_type = 'leave_request'
   and user_id = '00000000-0000-4000-8000-0000000014a1'), 3, 'an admin is told of each request');
select is((select count(*)::int from public.notifications where entity_type = 'leave_request'
   and user_id in ('00000000-0000-4000-8000-0000000014b1', '00000000-0000-4000-8000-0000000014c2')), 0, 'and nobody else is');
select is((select count(*)::int from public.calendar_events where user_id = '00000000-0000-4000-8000-0000000014c1'), 0,
  'a waiting request is not on the calendar');

-- ── Answering ────────────────────────────────────────────────────────────────
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000014a1","role":"authenticated"}', true);
select ok((select count(*) = 3 from jsonb_array_elements(public.get_leave_requests()) r where r ->> 'personName' like 'LR %'),
  'an admin reads every request');
select throws_ok($$ select public.decide_leave_request((select id from lr_ids where name = 'first'), 'comment', ' ') $$, '22023', null,
  'an empty comment is refused');
select lives_ok($$ select public.decide_leave_request((select id from lr_ids where name = 'first'), 'comment', 'Who covers?') $$, 'an admin comments');
select lives_ok($$ select public.decide_leave_request((select id from lr_ids where name = 'first'), 'approved') $$, 'and approves');
select throws_ok($$ select public.decide_leave_request((select id from lr_ids where name = 'first'), 'rejected') $$, '23505', null,
  'an answer is given once');
select lives_ok($$ select public.decide_leave_request((select id from lr_ids where name = 'mod'), 'rejected', 'Exam week') $$, 'an admin rejects');

reset role;
select ok((select status = 'approved' and comment = 'Who covers?' and decided_by = '00000000-0000-4000-8000-0000000014a1'
             from lr_all where id = (select id from lr_ids where name = 'first')), 'the answer, who gave it and the comment are kept');
select ok((select e.kind = 'leave' and e.note = 'wedding' and e.end_date - e.start_date = 2
             from public.calendar_events e join lr_all r on r.calendar_event_id = e.id), 'approved leave is on the calendar');
select is((select count(*)::int from public.calendar_events where user_id = '00000000-0000-4000-8000-0000000014b1'), 0,
  'rejected leave is not');
select is((select count(*)::int from public.notifications where entity_type = 'leave_request'
   and user_id = '00000000-0000-4000-8000-0000000014c1'), 2, 'the person is told of the comment and the answer');
select ok(exists (select 1 from public.audit_log where table_name = 'leave_requests' and action = 'update'), 'answers are audited');

-- ── Withdrawing, and changes on the calendar ─────────────────────────────────
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000014c2","role":"authenticated"}', true);
select throws_ok($$ select public.cancel_leave_request((select id from lr_ids where name = 'sick')) $$, 'P0002', null,
  'nobody withdraws someone else''s request');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000014c1","role":"authenticated"}', true);
select lives_ok($$ select public.cancel_leave_request((select id from lr_ids where name = 'sick')) $$, 'a person withdraws their own');
select throws_ok($$ select public.cancel_leave_request((select id from lr_ids where name = 'first')) $$, 'P0002', null,
  'but not one that was approved');

reset role;
insert into lr_ids select 'event', calendar_event_id from lr_all where calendar_event_id is not null;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000014b1","role":"authenticated"}', true);
select throws_ok($$ select public.delete_calendar_event((select id from lr_ids where name = 'event')) $$, '42501', null,
  'a moderator cannot remove approved leave');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000014a1","role":"authenticated"}', true);
select lives_ok($$ select public.save_calendar_event((select id from lr_ids where name = 'event'), 'leave', 'x', today + 11, today + 12,
    false, true, '00000000-0000-4000-8000-0000000014c1', 'wedding') from lr_day $$, 'an admin moves it on the calendar');
reset role;
select is((select start_date from lr_all where id = (select id from lr_ids where name = 'first')), (select today + 11 from lr_day),
  'and the request follows');
set local role authenticated;
select lives_ok($$ select public.delete_calendar_event((select id from lr_ids where name = 'event')) $$, 'an admin removes it');
reset role;
select ok((select status = 'cancelled' and calendar_event_id is null from lr_all where id = (select id from lr_ids where name = 'first')),
  'and the request is cancelled with it');

select * from finish();
rollback;
