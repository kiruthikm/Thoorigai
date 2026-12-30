-- Tests for 20270105120000_student_hold_and_dropout: who may put a student on hold or drop them, what cannot
-- happen while they are away, and that they get back the class days they had left.
begin;
select plan(55);

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data, aud, role)
values
  ('00000000-0000-4000-8000-0000000008a1', 'sh-admin@example.test', '{"role":"admin"}', '{"full_name":"SH Admin"}', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000008b1', 'sh-mod@example.test', '{"role":"moderator"}', '{"full_name":"SH Mod"}', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000008c1', 'sh-staff@example.test', '{"role":"staff"}', '{"full_name":"SH Staff"}', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000008c2', 'sh-limited@example.test', '{"role":"staff"}', '{"full_name":"SH Limited"}', 'authenticated', 'authenticated');
update public.profiles set course_scope = 'assigned' where id = '00000000-0000-4000-8000-0000000008c2';

insert into public.courses (id, name, fee, gst_inclusive, duration) values ('sh-course', 'SH Course', 1000000, true, '3 Months');

-- Every date hangs off the Monday 8 weeks ago, so class days can be counted by hand.
create temp table sh on commit drop as
  select date_trunc('week', public.india_today())::date - 56 as monday;
grant select on sh to authenticated;

insert into public.students (register_id, name, course, batch, batch_start_date, total, paid, phone)
select n, 'SH Student ' || n, 'SH Course', 'SH', (select monday from sh), 1000000, 0, '90000000' || n
  from unnest(array[8801, 8802, 8803, 8804]) as n;
create function pg_temp.sh_student(p int) returns public.students language sql as
  $$ select s from public.students s where s.register_id = p $$;
create function pg_temp.act_as(p text) returns void language sql as
  $$ select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true) $$;

-- ── The end-date rule on its own (Mon 4 Jan 2027 onwards; no closures) ───────
select is(public.batch_end_after_break('2027-01-11', '2027-01-18', '2027-01-15', '{1,2,3,4,5}'), date '2027-01-22',
  'a week away moves the end by a week');
select is(public.batch_end_after_break('2027-01-13', '2027-01-14', '2027-01-15', '{1,2,3,4,5}'), date '2027-01-18',
  'one class day away before a Friday end moves it over the weekend to Monday');
select is(public.batch_end_after_break('2027-01-16', '2027-01-18', '2027-01-22', '{1,2,3,4,5}'), date '2027-01-22',
  'a weekend away costs no class days');
select is(public.batch_end_after_break('2027-01-11', '2027-03-01', '2027-01-15', '{1,2,3,4,5}'), date '2027-03-05',
  'back long after the old end: the five days left still run');
select is(public.batch_end_after_break('2027-01-18', '2027-02-01', '2027-01-15', '{1,2,3,4,5}'), date '2027-01-15',
  'a break after the batch ended changes nothing');
select is(public.batch_end_after_break('2027-01-11', '2027-01-18', null, '{1,2,3,4,5}'), null, 'no end date stays unknown');
select is(public.batch_end_after_break('2027-01-11', '2027-01-11', '2027-01-15', '{1,2,3,4,5}'), date '2027-01-15',
  'back the same day changes nothing');
select is(public.batch_end_after_break('2027-01-11', '2027-01-18', '2027-01-16', '{6}'), date '2027-01-23',
  'a Saturday-only student loses one Saturday');
insert into public.calendar_events (kind, title, start_date, end_date, closes_classes)
values ('holiday', 'SH Holiday', '2027-01-20', '2027-01-20', true);
select is(public.batch_end_after_break('2027-01-11', '2027-01-18', '2027-01-15', '{1,2,3,4,5}'), date '2027-01-25',
  'a closed day after the return is skipped');
delete from public.calendar_events where title = 'SH Holiday';

-- ── Attendance before the hold ───────────────────────────────────────────────
insert into public.attendance (student_id, course_id, session_date, status)
select (pg_temp.sh_student(8801)).id, 'sh-course', (select monday from sh) + d, st
  from (values (0, 'Present'), (1, 'Present'), (7, 'Absent'), (8, 'Absent')) as v(d, st);

-- ── Staff put a student on hold ──────────────────────────────────────────────
set local role authenticated;
select pg_temp.act_as('00000000-0000-4000-8000-0000000008c1');
select throws_ok($$ select public.drop_student(8801, public.india_today(), 'Left the city') $$, '42501', null,
  'staff cannot mark a student as dropped');
select throws_ok($$ select public.hold_student(8801, public.india_today() + 2, null, '') $$, '22023', 'BREAK_DATE_INVALID',
  'a hold starts tomorrow at the latest');
select throws_like($$ select public.hold_student(8801, (select monday from sh), null, '') $$, 'BREAK_ATTENDED:%',
  'a hold cannot cover a day they attended');
select throws_ok($$ select public.hold_student(8801, (select monday + 7 from sh), (select monday + 7 from sh), '') $$,
  '22023', 'RETURN_DATE_INVALID', 'the expected return is after the start');
select lives_ok($$ select public.hold_student(8801, (select monday + 7 from sh), (select monday + 28 from sh), ' Family trip ') $$,
  'staff put a student on hold');
select is((select study_status from public.students where register_id = 8801), 'on_hold', 'the record says on hold');
select is((select count(*)::int from public.student_breaks b join public.students s on s.id = b.student_id
            where s.register_id = 8801 and b.kind = 'on_hold' and b.reason = 'Family trip' and b.ended_on is null), 1,
  'the break is kept with its reason');
select is((select array_agg(a.status order by a.session_date) from public.attendance a join public.students s on s.id = a.student_id
            where s.register_id = 8801), array['Present', 'Present', 'Exempt', 'Exempt'],
  'absences already marked in the hold no longer count');
select is((select attendance_percent from public.attendance_summary where register_id = 8801), 100.0,
  'the percentage covers only the days before the hold');
select throws_ok($$ select public.hold_student(8801, public.india_today(), null, '') $$, 'P0001', 'STUDENT_AWAY',
  'a student on hold cannot be put on hold again');

-- ── While on hold ────────────────────────────────────────────────────────────
select throws_like($$ insert into public.attendance (student_id, course_id, session_date, status)
  select s.id, 'sh-course', (select monday + 14 from sh), 'Absent' from public.students s where s.register_id = 8801 $$,
  'STUDENT_AWAY:%', 'an absence cannot be marked during a hold');
select throws_like($$ update public.attendance a set status = 'Absent' from public.students s
  where s.id = a.student_id and s.register_id = 8801 and a.session_date = (select monday + 7 from sh) $$,
  'STUDENT_AWAY:%', 'nor changed back to one');
select lives_ok($$ insert into public.attendance (student_id, course_id, session_date, status)
  select s.id, 'sh-course', (select monday + 2 from sh), 'Absent' from public.students s where s.register_id = 8801 $$,
  'a day before the hold can still be marked');
select throws_ok($$ update public.students set study_status = 'active' where register_id = 8801 $$, '42501', null,
  'the status cannot be written directly');
select throws_ok($$ insert into public.student_breaks (student_id, kind, started_on)
  select s.id, 'on_hold', public.india_today() from public.students s where s.register_id = 8802 $$, '42501', null,
  'nor a break');
select lives_ok($$ select public.change_student_hold(8801, (select monday + 35 from sh), 'Longer trip') $$,
  'the expected return can move');
select is((select expected_return_on from public.students where register_id = 8801), (select monday + 35 from sh),
  'the new expected return is on the record');

-- ── Back again ───────────────────────────────────────────────────────────────
reset role;
create temp table sh_before on commit drop as
  select register_id, batch_end_date from public.students where register_id between 8801 and 8804;
grant select on sh_before to authenticated;
set local role authenticated;
select throws_ok($$ select public.return_student(8801, public.india_today() + 1) $$, '22023', 'RETURN_DATE_INVALID',
  'a return cannot be in the future');
select throws_ok($$ select public.return_student(8801, (select monday from sh)) $$, '22023', 'RETURN_DATE_INVALID',
  'nor before the hold');
select lives_ok($$ select public.return_student(8801, (select monday + 28 from sh)) $$, 'staff resume the student');
select results_eq($$ select study_status, away_since, expected_return_on from public.students where register_id = 8801 $$,
  $$ values ('active'::text, null::date, null::date) $$, 'the record is active again');
select is((select batch_end_date from public.students where register_id = 8801),
  (select batch_end_date + 21 from sh_before where register_id = 8801), 'three weeks away move the end three weeks');
reset role;
select ok(not (pg_temp.sh_student(8801)).batch_end_manual, 'the date is still an automatic one');
select is(public.refresh_automatic_batch_ends() * 0 + ((pg_temp.sh_student(8801)).batch_end_date - (select batch_end_date from sh_before where register_id = 8801)), 21,
  'working the automatic dates out again keeps the time away');
update public.courses set duration = '4 Months' where id = 'sh-course';
select is((pg_temp.sh_student(8801)).batch_end_date,
  public.batch_end_after_break((select monday + 7 from sh), (select monday + 28 from sh),
    public.batch_end_for((select monday from sh), '4 Months', '{1,2,3,4,5}'), '{1,2,3,4,5}'),
  'a longer course keeps the time away too');
set local role authenticated;
select lives_ok($$ insert into public.attendance (student_id, course_id, session_date, status)
  select s.id, 'sh-course', (select monday + 28 from sh), 'Present' from public.students s where s.register_id = 8801 $$,
  'the day they are back can be marked');
select throws_ok($$ select public.hold_student(8801, (select monday + 14 from sh), null, '') $$, 'P0001', null,
  'a new hold cannot overlap an old one');

-- ── A hand-set end date ──────────────────────────────────────────────────────
reset role;
update public.students set batch_end_date = (select monday + 60 from sh) where register_id = 8802;
set local role authenticated;
select public.hold_student(8802, (select monday + 14 from sh), null, '');
select public.return_student(8802, (select monday + 21 from sh));
reset role;
select is((pg_temp.sh_student(8802)).batch_end_date, (select monday + 67 from sh), 'a hand-set end date moves as well');
select ok((pg_temp.sh_student(8802)).batch_end_manual, 'and stays hand-set');

-- ── Course limits ────────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.act_as('00000000-0000-4000-8000-0000000008c2');
select throws_ok($$ select public.hold_student(8803, public.india_today(), null, '') $$, '42501', null,
  'staff limited to other courses cannot put the student on hold');
select is((select count(*)::int from public.student_breaks), 0, 'nor read the breaks');

-- ── Dropped, from a hold ─────────────────────────────────────────────────────
select pg_temp.act_as('00000000-0000-4000-8000-0000000008b1');
select public.hold_student(8803, (select monday + 7 from sh), null, '');
select throws_ok($$ select public.drop_student(8803, (select monday + 14 from sh), ' ') $$, '22023', 'BREAK_REASON_REQUIRED',
  'dropping needs a reason');
select lives_ok($$ select public.drop_student(8803, (select monday + 14 from sh), 'Took a job') $$,
  'a moderator marks a student on hold as dropped');
select is((select array_agg(b.kind || ':' || (b.started_on - sh.monday) || '-' || coalesce((b.ended_on - sh.monday)::text, 'open') order by b.started_on)
             from public.student_breaks b join public.students s on s.id = b.student_id cross join sh where s.register_id = 8803),
  array['on_hold:7-14', 'dropped:14-open'], 'the hold ends the day the drop-out starts');

-- ── Totals ───────────────────────────────────────────────────────────────────
reset role;
create temp table sh_sum on commit drop as
  select (public.get_dashboard_summary() ->> 'outstandingPaise')::bigint as due,
         (public.get_dashboard_summary() ->> 'onHoldPaise')::bigint as held,
         (public.get_dashboard_summary() ->> 'studentCount')::int as students;
grant select on sh_sum to authenticated;
set local role authenticated;
select public.hold_student(8804, public.india_today(), null, '');
select is((public.get_dashboard_summary() ->> 'outstandingPaise')::bigint, (select due - 1000000 from sh_sum),
  'an on-hold balance leaves the pending total');
select is((public.get_dashboard_summary() ->> 'onHoldPaise')::bigint, (select held + 1000000 from sh_sum),
  'and is added up on its own');
select is((public.get_dashboard_summary() ->> 'studentCount')::int, (select students from sh_sum), 'they still count as a student');
select public.drop_student(8804, public.india_today(), 'Moved away');
select results_eq($$ select (public.get_dashboard_summary() ->> 'onHoldPaise')::bigint, (public.get_dashboard_summary() ->> 'studentCount')::int $$,
  $$ select held, students - 1 from sh_sum $$, 'a dropped student is in neither');

-- ── A dropped student comes back ─────────────────────────────────────────────
select pg_temp.act_as('00000000-0000-4000-8000-0000000008c1');
select throws_ok($$ select public.return_student(8803, (select monday + 28 from sh)) $$, '42501', null,
  'staff cannot take a dropped student back');
select pg_temp.act_as('00000000-0000-4000-8000-0000000008a1');
select public.return_student(8803, (select monday + 28 from sh));
reset role;
select is((pg_temp.sh_student(8803)).batch_end_date,
  public.batch_end_after_break((select monday + 7 from sh), (select monday + 28 from sh),
    public.batch_end_for((select monday from sh), '4 Months', '{1,2,3,4,5}'), '{1,2,3,4,5}'),
  'the hold and the drop-out together count once');

-- ── Starting tomorrow, and changing your mind ────────────────────────────────
set local role authenticated;
select pg_temp.act_as('00000000-0000-4000-8000-0000000008a1');
select public.return_student(8804, public.india_today());
create temp table sh_back on commit drop as select batch_end_date from public.students where register_id = 8804;
select lives_ok($$ select public.hold_student(8804, public.india_today() + 1, null, '') $$, 'a hold can start tomorrow');
select lives_ok($$ select public.return_student(8804, public.india_today() + 1) $$, 'and can be undone before it starts');
select is((select s.batch_end_date from public.students s where s.register_id = 8804),
  (select b.batch_end_date from sh_back b), 'without moving the end date');
select lives_ok($$ select public.drop_student(8804, public.india_today(), 'Moved away') $$, 'it is not in the way of another break');
reset role;

-- ── Certificates ─────────────────────────────────────────────────────────────
select throws_like($$ insert into public.certificates (certificate_id, student_id, student_register_id, course_name, student_name, issue_date)
  select 'SH-1', s.id, s.register_id, s.course, s.name, public.india_today() from public.students s where s.register_id = 8804 $$,
  'STUDENT_AWAY:%', 'no certificate while away');
insert into public.certificates (certificate_id, student_id, student_register_id, course_name, student_name, issue_date)
  select 'SH-2', s.id, s.register_id, s.course, s.name, public.india_today() from public.students s where s.register_id = 8803;
set local role authenticated;
select throws_like($$ select public.hold_student(8803, public.india_today(), null, '') $$, 'CERTIFICATE_ISSUED:%',
  'a student with a certificate is not put on hold');
reset role;

select * from finish();
rollback;
