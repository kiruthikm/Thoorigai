-- Tests for 20270112120000_certificate_edits.
begin;
select plan(27);

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data, aud, role)
values
  ('00000000-0000-4000-8000-0000000ce0a1', 'ce-admin@example.test', '{"role":"admin"}', '{"full_name":"CE Admin"}', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000ce0a2', 'ce-moderator@example.test', '{"role":"moderator"}', '{"full_name":"CE Moderator"}', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000ce0a3', 'ce-staff@example.test', '{"role":"staff"}', '{"full_name":"CE Staff"}', 'authenticated', 'authenticated');

insert into public.courses (id, name, fee, duration, studio, program_type, gst_inclusive)
values ('ce-a', 'CE Web', 100000, '4 weeks', 'product', 'internship', true);
insert into public.students (name, phone, course, batch, total, paid)
values ('CE Intern', '9000000941', 'CE Web', 'B1', 100000, 0);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000ce0a1","role":"authenticated"}', true);
select public.record_payment_idempotent('ce-pay-1', repeat('7', 64),
  (select register_id from public.students where name = 'CE Intern'), 100000, 'UPI', current_date, null, null, null, 'ce-code-0001');
select lives_ok($$ select public.issue_certificate(
  (select register_id from public.students where name = 'CE Intern'),
  date '2026-12-20', date '2026-12-01', date '2026-12-15', array['Old skill'], 'Old Director', 'Old Mentor', null,
  'ce-code-0002', 'Old title', '4-week') $$, 'the certificate is issued');

reset role;
-- What the edits below must leave alone.
create temp table ce_before on commit drop as select * from public.certificates where student_name = 'CE Intern';
create temp table ce_audit on commit drop as select coalesce(max(id), 0) as last_id from public.audit_log;
grant select on ce_before, ce_audit to authenticated, anon;

-- ── Who may ──
set local role anon;
select throws_ok($$ select public.update_certificate((select id from ce_before), 'X', 'X', null, null, null, null, null, null, null) $$,
  '42501', null, 'signed-out callers cannot run it');
reset role;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000ce0a2","role":"authenticated"}', true);
select throws_ok($$ select public.update_certificate((select id from ce_before), 'X', 'X', null, null, null, null, null, null, null) $$,
  '42501', 'Only admins can change an issued certificate', 'a moderator cannot change an issued certificate');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000ce0a3","role":"authenticated"}', true);
select throws_ok($$ select public.update_certificate((select id from ce_before), 'X', 'X', null, null, null, null, null, null, null) $$,
  '42501', 'Only admins can change an issued certificate', 'staff cannot either');

-- ── An admin corrects it ──
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000ce0a1","role":"authenticated"}', true);
select is(
  (select public.update_certificate((select id from ce_before), '  CE Intern K ', ' Full Stack Python ', ' 2-week ',
    date '2026-12-02', date '2026-12-16', date '2026-12-21', array['Python', 'SQL'], ' New Director ', '') ->> 'student_name'),
  'CE Intern K', 'the corrected certificate is returned');

reset role;
select is(
  (select concat_ws('|', student_name, course_title, duration_label, start_date, end_date, issue_date,
                    array_to_string(skills, ','), director_name, coalesce(trainer_name, 'none'))
     from public.certificates where id = (select id from ce_before)),
  'CE Intern K|Full Stack Python|2-week|2026-12-02|2026-12-16|2026-12-21|Python,SQL|New Director|none',
  'every printed detail is saved, without stray spaces');
select is(
  (select concat_ws('|', certificate_id, student_id, student_register_id, course_name, enrolment_id, studio, program_type, issued_at)
     from public.certificates where id = (select id from ce_before)),
  (select concat_ws('|', certificate_id, student_id, student_register_id, course_name, enrolment_id, studio, program_type, issued_at)
     from ce_before),
  'the number, student, enrolled course, studio and type are not touched');
select is((select name from public.students where id = (select student_id from ce_before)), 'CE Intern',
  'the student record is not touched');

-- The QR code already printed shows the corrected details.
select is(
  (select concat_ws('|', status, student_name, course_name, duration_label, start_date, end_date, array_to_string(skills, ','))
     from public.public_verify_document('ce-code-0002')),
  'Valid|CE Intern K|Full Stack Python|2-week|2026-12-02|2026-12-16|Python,SQL',
  'the same verification code shows the corrected certificate');

-- ── The audit log ──
select is(
  (select count(*) from public.audit_log where table_name = 'certificates' and id > (select last_id from ce_audit)),
  1::bigint, 'the change is one audit entry');
select is(
  (select concat_ws('|', action, changed_by, old_values ->> 'course_title', new_values ->> 'course_title', record_id)
     from public.audit_log where table_name = 'certificates' order by id desc limit 1),
  (select 'update|00000000-0000-4000-8000-0000000ce0a1|Old title|Full Stack Python|' || id from ce_before),
  'it names the admin and keeps the old and new values');

set local role authenticated;
select lives_ok($$ select public.update_certificate((select id from ce_before), 'CE Intern K', 'Full Stack Python', '2-week',
  date '2026-12-02', date '2026-12-16', null, array['Python', 'SQL'], 'New Director', null) $$,
  'saving the same details again works, and no issue date means keep it');
reset role;
select is(
  (select count(*) from public.audit_log where table_name = 'certificates' and id > (select last_id from ce_audit)),
  1::bigint, 'and writes no second audit entry');
select is((select issue_date from public.certificates where id = (select id from ce_before)), date '2026-12-21',
  'the issue date is kept');

-- ── What is refused ──
set local role authenticated;
select throws_ok($$ select public.update_certificate((select id from ce_before), '  ', 'T', null, null, null, null, null, null, null) $$,
  '22023', 'CERTIFICATE_NAME_REQUIRED', 'an empty name is refused');
select throws_ok($$ select public.update_certificate((select id from ce_before), 'N', null, null, null, null, null, null, null, null) $$,
  '22023', 'CERTIFICATE_NAME_REQUIRED', 'an empty course title is refused');
select throws_ok($$ select public.update_certificate((select id from ce_before), 'N', 'T', null, date '2026-12-16', date '2026-12-02', null, null, null, null) $$,
  '22023', 'CERTIFICATE_DATES_INVALID', 'the start cannot be after the end');
select throws_ok($$ select public.update_certificate((select id from ce_before), 'N', 'T', null, null, null, public.india_today() + 1, null, null, null) $$,
  '22023', 'CERTIFICATE_DATES_INVALID', 'the issue date cannot be in the future');
select throws_ok($$ select public.update_certificate((select id from ce_before), 'N', 'T', null, null, null, date '2006-12-21', null, null, null) $$,
  '23514', null, 'the issue date cannot be before 2020');
select throws_ok($$ select public.update_certificate('00000000-0000-4000-8000-0000000ce0ff', 'N', 'T', null, null, null, null, null, null, null) $$,
  'P0002', 'CERTIFICATE_NOT_FOUND', 'an unknown certificate is refused');
select throws_ok($$ update public.certificates set student_name = 'X' where id = (select id from ce_before) $$,
  '42501', null, 'the table still cannot be written directly');
reset role;
select is((select student_name || '|' || course_title from public.certificates where id = (select id from ce_before)),
  'CE Intern K|Full Stack Python', 'none of the refused changes left anything behind');

-- ── A certificate from before studios and printed names ──
update public.certificates set studio = null, program_type = null, course_title = null, duration_label = null
 where id = (select id from ce_before);
set local role authenticated;
select is(
  (select public.update_certificate((select id from ce_before), 'CE Intern', 'CE Web', null, null, date '2026-12-16', null, array['SQL'], null, null)
     ->> 'course_title'),
  null, 'correcting another detail does not give it a printed name');
select is(
  (select public.update_certificate((select id from ce_before), 'CE Intern', 'Web Basics', null, null, date '2026-12-16', null, array['SQL'], null, null)
     ->> 'course_title'),
  'Web Basics', 'a new name is saved');

-- ── Revoked ──
select lives_ok($$ select public.admin_revoke_certificate((select id from ce_before), 'Test revocation') $$, 'the admin revokes it');
select throws_ok($$ select public.update_certificate((select id from ce_before), 'N', 'T', null, null, null, null, null, null, null) $$,
  'P0001', 'CERTIFICATE_REVOKED', 'a revoked certificate cannot be changed');
reset role;
select is(
  (select new_values ->> 'revoke_reason' from public.audit_log where table_name = 'certificates' order by id desc limit 1),
  'Test revocation', 'revoking is in the audit log too');

select * from finish();
rollback;
