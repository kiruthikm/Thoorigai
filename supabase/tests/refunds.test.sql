-- Tests for 20270106120000_refunds: who may refund whom, that every rupee and paisa of GST is accounted for, and that
-- balances, totals and public pages follow.
begin;
select plan(52);

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data, aud, role)
values
  ('00000000-0000-4000-8000-0000000009a1', 'rf-admin@example.test', '{"role":"admin"}', '{"full_name":"RF Admin"}', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000009b1', 'rf-mod@example.test', '{"role":"moderator"}', '{"full_name":"RF Mod"}', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000009c1', 'rf-staff@example.test', '{"role":"staff"}', '{"full_name":"RF Staff"}', 'authenticated', 'authenticated');
update public.gst_settings set enabled = true, rate = 18 where id = 'default';
insert into public.courses (id, name, fee, gst_inclusive, duration) values ('rf-course', 'RF Course', 1200000, true, '3 Months');

create temp table rf on commit drop as select public.india_today() - 20 as started;
grant select on rf to authenticated;
insert into public.students (register_id, name, course, batch, batch_start_date, total, paid, phone)
select n, 'RF Student ' || n, 'RF Course', 'RF', (select started from rf), 1200000, 0, '90000000' || n
  from unnest(array[8901, 8902, 8903, 8904]) as n;

create function pg_temp.act_as(p text) returns void language sql as
  $$ select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true) $$;
create function pg_temp.pay(p_reg int, p_amount bigint, p_days_ago int, p_code text) returns jsonb language sql as
  $$ select public.record_payment_idempotent('rf-' || p_code, encode(sha256(p_code::bytea), 'hex'), p_reg, p_amount, 'UPI',
       public.india_today() - p_days_ago, null, null, null, p_code) $$;
create function pg_temp.refund(p_reg int, p_amount bigint, p_code text, p_date date default null, p_reason text default 'Moved to another city',
  p_method text default 'UPI') returns jsonb language sql as
  $$ select public.refund_student('rf-' || p_code, encode(sha256(p_code::bytea), 'hex'), p_reg, p_amount, p_date, p_method, ' UTR1 ',
       p_reason, p_code) $$;
create function pg_temp.paid(p_reg int) returns bigint language sql security definer as
  $$ select paid from public.students where register_id = p_reg $$;

set local role authenticated;
select pg_temp.act_as('00000000-0000-4000-8000-0000000009a1');
create temp table before_all on commit drop as select public.get_dashboard_summary() as s,
  public.get_dashboard_summary_for_period(public.india_today(), public.india_today()) as today;
select pg_temp.pay(8901, 300000, 12, 'rf-pay-0001');
select pg_temp.pay(8901, 300000, 8, 'rf-pay-0002');
select pg_temp.pay(8901, 300001, 4, 'rf-pay-0003');
select pg_temp.pay(8902, 100000, 5, 'rf-pay-0004');
select pg_temp.pay(8903, 100000, 5, 'rf-pay-0005');

-- ── Who, and when ────────────────────────────────────────────────────────────
select throws_ok($$ select pg_temp.refund(8901, 1000, 'rf-ref-x001') $$, 'P0001', 'REFUND_NOT_DROPPED',
  'an active student cannot be refunded');
select lives_ok($$ select public.drop_student(8901, public.india_today() - 3, 'Left the city') $$, 'the student drops out');
select lives_ok($$ select public.hold_student(8902, public.india_today(), null, '') $$, 'another goes on hold');
select throws_ok($$ select pg_temp.refund(8902, 1000, 'rf-ref-x002') $$, 'P0001', 'REFUND_NOT_DROPPED',
  'a student on hold cannot be refunded');
reset role;
insert into public.attendance (student_id, course_id, session_date, status)
select s.id, 'rf-course', (select started from rf) + d, st
  from public.students s, (values (1, 'Absent'), (2, 'Exempt')) as v(d, st) where s.register_id = 8903;
set local role authenticated;
select lives_ok($$ select public.drop_student(8903, public.india_today() - 1, 'Changed their mind') $$, 'a third drops out after classes');
select throws_ok($$ select pg_temp.refund(8903, 1000, 'rf-ref-x003') $$, 'P0001', 'REFUND_CLASSES_HELD: 2 classes were held',
  'no refund once classes were held, even when they missed them');
select throws_ok($$ select pg_temp.refund(8901, 0, 'rf-ref-x004') $$, '22023', 'REFUND_AMOUNT_INVALID', 'nothing is not a refund');
select throws_ok($$ select pg_temp.refund(8901, 900002, 'rf-ref-x005') $$, 'P0001', 'REFUND_EXCEEDS_PAID',
  'no more than they paid');
select throws_ok($$ select pg_temp.refund(8901, 1000, 'rf-ref-x006', null, ' x ') $$, '22023', 'REFUND_REASON_REQUIRED', 'a reason is needed');
select throws_ok($$ select pg_temp.refund(8901, 1000, 'rf-ref-x007', public.india_today() + 1) $$, '22023', 'REFUND_DATE_IN_FUTURE',
  'not in the future');
select throws_ok($$ select pg_temp.refund(8901, 1000, 'rf-ref-x008', public.india_today() - 5) $$, '22023', 'REFUND_BEFORE_PAYMENT',
  'not before the money came in');
select throws_ok($$ select pg_temp.refund(8901, 1000, 'rf-ref-x009', null, 'Left the city', 'Split') $$, '22023', 'INVALID_PAYMENT_METHOD',
  'one real way of paying');
select throws_ok($$ select pg_temp.refund(999999, 1000, 'rf-ref-x010') $$, 'P0002', 'STUDENT_NOT_FOUND', 'an unknown student');
select pg_temp.act_as('00000000-0000-4000-8000-0000000009c1');
select throws_ok($$ select pg_temp.refund(8901, 1000, 'rf-ref-x011') $$, '42501', null, 'staff cannot refund');

-- ── A part refund by a moderator, across two invoices ────────────────────────
select pg_temp.act_as('00000000-0000-4000-8000-0000000009b1');
select lives_ok($$ select pg_temp.refund(8901, 500001, 'rf-ref-0001') $$, 'a moderator refunds 5,000.01 of 9,000.01');
select is(pg_temp.paid(8901), 400000::bigint, 'paid is payments less the refund');
select matches((select number from public.refunds order by created_at desc limit 1), '^REF[0-9]{8}$', 'it has its own number');
select is(
  (select array_agg(d.verification_code || ' ' || i.amount order by p.payment_date desc)
     from public.refund_items i join public.payments p on p.id = i.payment_id
     join public.verifiable_documents d on d.doc_type = 'invoice' and d.reference_id = p.id),
  array['rf-pay-0003 300001', 'rf-pay-0002 200000'], 'the newest invoice is used up first');
select is(
  (select (i.cgst, i.sgst, i.taxable_value) = (p.cgst, p.sgst, p.taxable_value)
     from public.refund_items i join public.payments p on p.id = i.payment_id where i.amount = 300001), true,
  'a whole invoice gives back exactly its own GST');
select is((select (cgst, sgst, taxable_value)::text from public.refund_items where amount = 200000), '(15254,15254,169492)',
  'a part takes 18% GST out of 2,000');
select is((select grand_total from public.refunds order by created_at desc limit 1), 500001::bigint, 'the money handed back adds up');
select is((select transaction_id from public.refunds order by created_at desc limit 1), 'UTR1', 'the reference is trimmed');
select is((pg_temp.refund(8901, 500001, 'rf-ref-0001') ->> 'student_name'), 'RF Student 8901', 'sending it twice answers the same');
select is((select count(*)::int from public.refunds), 1, 'and records one refund');
select throws_ok($$ select pg_temp.refund(8901, 400001, 'rf-ref-x012') $$, 'P0001', 'REFUND_EXCEEDS_PAID', 'only what is left can follow');
select throws_ok($$ insert into public.refunds (student_id, amount, taxable_value, cgst, sgst, refund_date, method, reason)
  select id, 1, 1, 0, 0, public.india_today(), 'Cash', 'by hand' from public.students where register_id = 8901 $$, '42501', null,
  'nobody signed in writes the table');

-- ── The rest ─────────────────────────────────────────────────────────────────
select lives_ok($$ select pg_temp.refund(8901, 400000, 'rf-ref-0002') $$, 'the rest is refunded');
select is(pg_temp.paid(8901), 0::bigint, 'nothing is paid any more');
select is(
  (select count(*)::int from public.payments p join public.students s on s.id = p.student_id
    where s.register_id = 8901 and (p.amount, p.cgst, p.sgst) <> (
      select sum(i.amount)::bigint, sum(i.cgst)::bigint, sum(i.sgst)::bigint from public.refund_items i where i.payment_id = p.id)),
  0, 'across both refunds every invoice gave back exactly its amount and GST');
reset role;
select is((select count(*)::int from public.student_ledger_mismatches), 0, 'every balance matches the ledger');
select is((select e.paid from public.enrolments e join public.students s on s.id = e.student_id where s.register_id = 8901), 0::bigint,
  'the enrolment follows');
set local role authenticated;

-- ── Totals ───────────────────────────────────────────────────────────────────
select pg_temp.act_as('00000000-0000-4000-8000-0000000009a1');
select is((public.get_dashboard_summary() ->> 'revenuePaise')::bigint - (select (s ->> 'revenuePaise')::bigint from before_all),
  200000::bigint, 'revenue is what was kept');
select is((public.get_dashboard_summary() ->> 'gstCollectedPaise')::bigint - (select (s ->> 'gstCollectedPaise')::bigint from before_all),
  (select sum(p.cgst + p.sgst)::bigint from public.payments p join public.students s on s.id = p.student_id where s.register_id in (8902, 8903)),
  'so is GST');
select is((public.get_dashboard_summary_for_period(public.india_today(), public.india_today()) ->> 'revenuePaise')::bigint
  - (select (today ->> 'revenuePaise')::bigint from before_all), -900001::bigint, 'a refund counts on the day it was given');
select is((public.get_dashboard_summary_for_period(public.india_today() - 12, public.india_today() - 12) ->> 'revenuePaise')::bigint >= 300000, true,
  'the day of the payment keeps its amount');

-- ── Staff see none of it ─────────────────────────────────────────────────────
select pg_temp.act_as('00000000-0000-4000-8000-0000000009c1');
select is((select count(*)::int from public.refunds), 0, 'staff see no refunds');
select is((select count(*)::int from public.refund_items), 0, 'nor their invoices');

-- ── Public pages ─────────────────────────────────────────────────────────────
reset role;
set local role anon;
select is((select document_type || ' ' || amount_paise from public.public_verify_document('rf-ref-0001')), 'refund 500001', 'a receipt verifies');
select is(jsonb_array_length(public.public_verify_refund('rf-ref-0001') #> '{refund,refund_items}'), 2, 'with the invoices it came from');
select is(public.public_verify_refund('rf-ref-0001')::text like '%Moved to another city%', false, 'but not the reason');
select is((public.public_verify_invoice('rf-pay-0002') ->> 'refunded')::bigint, 300000::bigint, 'a refunded invoice says so');
select is((public.public_verify_invoice('rf-pay-0005') ->> 'refunded')::bigint, 0::bigint, 'any other says nothing');
select is(public.public_verify_refund('rf-pay-0002'), null, 'an invoice code is not a refund');
reset role;

-- ── Undoing ──────────────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.act_as('00000000-0000-4000-8000-0000000009b1');
select throws_ok($$ select public.cancel_refund((select id from public.refunds where amount = 400000), 'Typed twice') $$, '42501', null,
  'a moderator cannot cancel a refund');
select pg_temp.act_as('00000000-0000-4000-8000-0000000009a1');
select throws_like($$ select public.admin_cancel_payment((select payment_id from public.refund_items where amount = 300001), 'Typed twice') $$,
  'PAYMENT_REFUNDED%', 'a refunded invoice cannot be cancelled');
select lives_ok($$ select public.cancel_refund((select id from public.refunds where amount = 400000), 'Typed twice') $$, 'an admin cancels a refund');
select is(pg_temp.paid(8901), 400000::bigint, 'the money counts as paid again');
select throws_ok($$ select public.cancel_refund((select id from public.refunds where amount = 400000), 'Typed twice') $$, 'P0001',
  'REFUND_ALREADY_CANCELLED', 'once');
select is((select status from public.public_verify_document('rf-ref-0002')), 'Invalid', 'the receipt stops verifying');

-- ── Coming back ──────────────────────────────────────────────────────────────
select lives_ok($$ select public.return_student(8901, public.india_today()) $$, 'the student comes back');
select lives_ok($$ select pg_temp.pay(8901, 800000, 0, 'rf-pay-0006') $$, 'and pays what is owed again');
select throws_ok($$ select public.cancel_refund((select id from public.refunds where amount = 500001), 'Typed twice') $$, 'P0001',
  'REFUND_CANCEL_EXCEEDS_FEE', 'the old refund then stays: they would have paid more than the fee');

select * from finish();
rollback;
