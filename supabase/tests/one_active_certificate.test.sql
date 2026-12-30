-- Regression tests for 20270109120000_one_active_certificate.
begin;
select plan(5);

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data, aud, role)
values
  ('00000000-0000-4000-8000-0000000009a1', 'oac-admin@example.test', '{"role":"admin"}', '{"full_name":"OAC Admin"}', 'authenticated', 'authenticated');

insert into public.courses (id, name, fee, gst_inclusive) values ('oac-a', 'OAC Data analytics', 100000, true);
insert into public.students (name, phone, course, batch, total, paid)
values ('OAC Student', '9000000931', 'OAC Data analytics', 'B1', 100000, 0);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000009a1","role":"authenticated"}', true);
select public.record_payment_idempotent('oac-pay-1', repeat('4', 64),
  (select register_id from public.students where name = 'OAC Student'), 100000, 'UPI', current_date, null, null, null, 'oac-code-0001');
select lives_ok($$ select public.issue_certificate((select register_id from public.students where name = 'OAC Student'),
  null, null, null, null, null, null, null, 'oac-code-0002') $$, 'the first certificate is issued');

select lives_ok($$ update public.courses set name = 'OAC Business Analytics' where id = 'oac-a' $$,
  'the course is renamed');
select throws_ok($$ select public.issue_certificate((select register_id from public.students where name = 'OAC Student'),
  null, null, null, null, null, null, null, 'oac-code-0003') $$,
  '23505', 'CERTIFICATE_EXISTS', 'the rename does not allow a second certificate');

select lives_ok($$ select public.admin_revoke_certificate(
  (select id from public.certificates where student_name = 'OAC Student'), 'Reissue under the new name') $$,
  'the admin revokes the certificate');
select lives_ok($$ select public.issue_certificate((select register_id from public.students where name = 'OAC Student'),
  null, null, null, null, null, null, null, 'oac-code-0004') $$, 'then a replacement can be issued');
reset role;

select * from finish();
rollback;
