begin;
select plan(3);

insert into public.courses (id, name, fee, gst_inclusive) values ('crc-a', 'CRC data analytics', 100000, true);
insert into public.students (name, phone, course, batch, total, paid)
values ('CRC Student', '9000000921', 'CRC data analytics', 'B1', 90000, 0);

select lives_ok($$ update public.courses set name = 'CRC Data Analytics' where id = 'crc-a' $$,
  'a course can be renamed in capitals only');
select is((select course from public.students where name = 'CRC Student'), 'CRC Data Analytics',
  'the student takes the new spelling');
select is((select total from public.students where name = 'CRC Student'), 90000::bigint,
  'and keeps the agreed fee');

select * from finish();
rollback;
