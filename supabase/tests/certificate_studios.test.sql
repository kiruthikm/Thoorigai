begin;
select plan(11);

insert into public.courses (id, name, fee, duration, description, studio, program_type, certificate_name, gst_inclusive) values
  ('CRS-STUDIO-1', 'ST Intern Gen-AI', 100000, '4 weeks', '', 'product', 'internship', 'Generative AI', true),
  ('CRS-STUDIO-2', 'ST Plain Course', 100000, '3 Months', '', 'learning', 'course', null, true);

insert into public.students (id, name, phone, course, batch, total, paid) values
  ('00000000-0000-4000-8000-00000000d001', 'ST Intern', '9000000011', 'ST Intern Gen-AI', 'B1', 100000, 0),
  ('00000000-0000-4000-8000-00000000d002', 'ST Student', '9000000012', 'ST Plain Course', 'B1', 100000, 0);

insert into auth.users (id, email, raw_app_meta_data)
values ('00000000-0000-4000-8000-00000000d0ad', 'st-admin@example.test', '{"role":"admin"}');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000d0ad","role":"authenticated"}', true);

select lives_ok($$ select public.record_payment_idempotent('st-pay-1', repeat('5', 64),
  (select register_id from public.students where name = 'ST Intern'), 100000, 'UPI', current_date, null, null, null, 'studio-pay-0001') $$,
  'the intern pays in full');
select lives_ok($$ select public.record_payment_idempotent('st-pay-2', repeat('6', 64),
  (select register_id from public.students where name = 'ST Student'), 100000, 'UPI', current_date, null, null, null, 'studio-pay-0002') $$,
  'the student pays in full');

select lives_ok($$ select public.issue_certificate(
  (select register_id from public.students where name = 'ST Intern'),
  date '2026-11-30', date '2026-11-01', date '2026-11-29', array['SQL'], null, null, null, 'studio-intern-0001',
  null, '4-week') $$, 'an internship certificate is issued');

select lives_ok($$ select public.issue_certificate(
  (select register_id from public.students where name = 'ST Student'),
  date '2026-11-30', null, null, array['SQL'], null, null, null, 'studio-course-0001') $$,
  'the deployed app, which sends neither name nor duration, can still issue');

reset role;

select matches(
  (select certificate_id from public.certificates where student_name = 'ST Intern'),
  '^TAI-PS-2026-\d{4,}$', 'a Product Studio number carries PS');

select matches(
  (select certificate_id from public.certificates where student_name = 'ST Student'),
  '^TAI-LS-2026-\d{4,}$', 'a Learning Studio number carries LS');

select is(
  (select concat_ws('|', course_name, course_title, studio, program_type, duration_label)
     from public.certificates where student_name = 'ST Intern'),
  'ST Intern Gen-AI|Generative AI|product|internship|4-week',
  'the certificate keeps its own studio, type, printed name and duration');

update public.courses set studio = 'marketing', certificate_name = 'Something else' where id = 'CRS-STUDIO-1';

select is(
  (select concat_ws('|', course_name, studio, program_type, duration_label)
     from public.public_verify_document('studio-intern-0001')),
  'Generative AI|product|internship|4-week',
  'changing the course later changes nothing on a certificate already issued');

select is(
  (select concat_ws('|', course_name, studio, program_type, coalesce(duration_label, 'none'))
     from public.public_verify_document('studio-course-0001')),
  'ST Plain Course|learning|course|none',
  'with no certificate name, the course name is printed');

select throws_ok($$ update public.certificates set program_type = null where student_name = 'ST Intern' $$,
  '23514', null, 'a studio and a type are always set together');

select throws_ok($$ update public.courses set studio = 'design' where id = 'CRS-STUDIO-1' $$,
  '23514', null, 'only the three studios exist');

select * from finish();
rollback;
