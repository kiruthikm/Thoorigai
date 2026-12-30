-- ══════════════════════════════════════════════════════════════════════════
-- Migration: refunds for students who dropped out (2026-12-30)
--
--   refunds        one row per refund: its own number (REF00000001), the money given back, how and why
--   refund_items   which invoices the money is taken from, with the GST taken back on each
--
--   * Admins and moderators record a refund, for a student who dropped out, when no class was held for them: no
--     attendance is marked before the first day away. Any amount up to what they paid.
--   * The money comes off the newest invoice first. Each part takes back GST by its own invoice's rule and rate;
--     giving back the rest of an invoice takes back exactly the GST that is left on it, so nothing is lost to rounding.
--   * An invoice keeps its number, amount and GST. students.paid becomes payments less refunds, and revenue and GST
--     totals go down on the day of the refund (earlier months do not change).
--   * Only an admin can cancel a refund recorded by mistake. It keeps its number and stops counting.
--   * An invoice with a refund cannot be cancelled until the refund is.
--   * A refund receipt has a verification code like an invoice; a refunded invoice says so on its public page.
--
-- Amounts are paise. refunds.amount is in the same terms as payments.amount (what counts toward the fee);
-- grand_total is the money handed back. They differ only for old payments that had GST added on top.
--
-- Rollback (cancel or keep a copy of any refunds first; students.paid goes back up):
--   run sync_student_paid_from_ledger again from 20261124120000, admin_cancel_payment from 20261212120000, both
--     dashboard summaries from 20270105120000, public_verify_document from 20261205120000, public_verify_invoice from
--     20261230120000 and the student_ledger_mismatches view from 20261118120000;
--   drop function public.refund_student(text, text, integer, bigint, date, text, text, text, text),
--     public.cancel_refund(uuid, text), public.public_verify_refund(text);
--   drop table public.refund_items, public.refunds;  drop sequence public.refund_seq;
--   delete from public.verifiable_documents where doc_type = 'refund' and restore its doc_type check;
--   then run select public.sync_student_paid_from_ledger(id) from public.students;
-- ══════════════════════════════════════════════════════════════════════════

-- ── Tables ───────────────────────────────────────────────────────────────────
create sequence public.refund_seq;
revoke all on sequence public.refund_seq from public, anon, authenticated;

create table public.refunds (
  id uuid primary key default gen_random_uuid(),
  number text not null unique default 'REF' || lpad(nextval('public.refund_seq')::text, 8, '0'),
  student_id uuid not null references public.students (id) on delete restrict,
  amount bigint not null check (amount > 0),
  taxable_value bigint not null check (taxable_value >= 0),
  cgst bigint not null check (cgst >= 0),
  sgst bigint not null check (sgst >= 0),
  grand_total bigint generated always as (taxable_value + cgst + sgst) stored,
  refund_date date not null check (refund_date >= date '2020-01-01'),
  method text not null check (method in ('UPI', 'Bank Transfer', 'Cash', 'Card', 'Cheque', 'Other')),
  transaction_id text check (char_length(transaction_id) between 1 and 100),
  reason text not null check (char_length(btrim(reason)) between 3 and 500),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  cancelled_at timestamptz,
  cancelled_by uuid references public.profiles (id) on delete set null,
  cancel_reason text,
  constraint refunds_cancel_reason_required
    check (cancelled_at is null or length(btrim(coalesce(cancel_reason, ''))) between 3 and 500)
);

comment on table public.refunds is
  'Money given back to students who dropped out. Written only through refund_student() and cancel_refund().';
comment on column public.refunds.amount is 'Paise taken off what the student has paid (the terms of payments.amount).';
comment on column public.refunds.grand_total is 'Paise handed back, GST included.';

create index refunds_student_idx on public.refunds (student_id);
create index refunds_live_date_idx on public.refunds (refund_date) where cancelled_at is null;
create index refunds_created_by_idx on public.refunds (created_by) where created_by is not null;
create index refunds_cancelled_by_idx on public.refunds (cancelled_by) where cancelled_by is not null;

create table public.refund_items (
  refund_id uuid not null references public.refunds (id) on delete cascade,
  payment_id text not null references public.payments (id) on delete restrict,
  amount bigint not null check (amount > 0),
  taxable_value bigint not null check (taxable_value >= 0),
  cgst bigint not null check (cgst >= 0),
  sgst bigint not null check (sgst >= 0),
  gst_rate numeric not null check (gst_rate between 0 and 100),
  primary key (refund_id, payment_id)
);

comment on table public.refund_items is 'The invoices a refund is taken from, and the GST taken back on each.';
create index refund_items_payment_idx on public.refund_items (payment_id);

alter table public.refunds enable row level security;
alter table public.refund_items enable row level security;
revoke all on public.refunds, public.refund_items from anon, authenticated;
grant select on public.refunds, public.refund_items to authenticated;
grant all on public.refunds, public.refund_items to service_role;

-- The same readers as payments: staff never see fees.
create policy "Refunds select policy" on public.refunds
  for select to authenticated using ((select public.is_current_user_manager()));
create policy "Refund items select policy" on public.refund_items
  for select to authenticated using ((select public.is_current_user_manager()));
create policy require_mfa on public.refunds as restrictive for all to authenticated
  using ((select guard.mfa_satisfied())) with check ((select guard.mfa_satisfied()));
create policy require_mfa on public.refund_items as restrictive for all to authenticated
  using ((select guard.mfa_satisfied())) with check ((select guard.mfa_satisfied()));

create trigger audit_refunds_trigger
  after insert or update or delete on public.refunds
  for each row execute function public.audit_log_trigger_function();

alter table public.verifiable_documents drop constraint verifiable_documents_doc_type_check;
alter table public.verifiable_documents add constraint verifiable_documents_doc_type_check
  check (doc_type in ('certificate', 'invoice', 'refund'));

-- ── What a student has paid is payments less refunds ─────────────────────────
create or replace function public.sync_student_paid_from_ledger(p_student_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_student_id is null then return; end if;
  perform set_config('app.ledger_sync', 'on', true);
  update public.students s
     set paid = l.total_paid
    from (
      select (
        coalesce((select sum(p.amount) from public.payments p
                   where p.student_id = p_student_id and p.cancelled_at is null), 0)
        - coalesce((select sum(r.amount) from public.refunds r
                     where r.student_id = p_student_id and r.cancelled_at is null), 0)
      )::bigint as total_paid
    ) l
   where s.id = p_student_id
     and s.paid is distinct from l.total_paid;
  perform set_config('app.ledger_sync', 'off', true);
end
$$;
revoke all on function public.sync_student_paid_from_ledger(uuid) from public, anon, authenticated;

create trigger _900_sync_student_paid
  after insert or delete or update of amount, student_id, cancelled_at on public.refunds
  for each row execute function public.tg__payments__sync_student_paid();

create or replace view public.student_ledger_mismatches
with (security_invoker = true) as
select s.id, s.register_id, s.total, s.paid, s.status,
       (coalesce(l.paid, 0) - coalesce(b.refunded, 0))::bigint as ledger_paid
  from public.students s
  left join (
    select student_id, sum(amount) as paid from public.payments where cancelled_at is null group by student_id
  ) l on l.student_id = s.id
  left join (
    select student_id, sum(amount) as refunded from public.refunds where cancelled_at is null group by student_id
  ) b on b.student_id = s.id
 where s.paid <> coalesce(l.paid, 0) - coalesce(b.refunded, 0)
    or s.status <> case when s.paid >= s.total then 'Fully Paid' else 'Pending' end;
revoke all on public.student_ledger_mismatches from public, anon, authenticated;

-- ── Recording a refund ───────────────────────────────────────────────────────
create function public.refund_student(
  p_idempotency_key text, p_request_hash text, p_register_id integer, p_amount bigint, p_refund_date date,
  p_method text, p_transaction_id text, p_reason text, p_verification_code text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_response jsonb;
  v_student public.students%rowtype;
  v_refund public.refunds%rowtype;
  v_date date := coalesce(p_refund_date, public.india_today());
  v_method text := public.normalize_payment_method(p_method);
  v_reason text := btrim(coalesce(p_reason, ''));
  v_reference text := nullif(btrim(coalesce(p_transaction_id, '')), '');
  v_classes integer;
  v_left bigint := p_amount;
  v_take bigint;
  v_cgst bigint;
  v_sgst bigint;
  v_items jsonb := '[]'::jsonb;
  v_row record;
begin
  if v_actor is null or not exists (
    select 1 from public.profiles p where p.id = v_actor and p.role in ('admin', 'moderator') and p.disabled_at is null
  ) then
    raise exception 'Only admins and moderators can record refunds' using errcode = '42501';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'REFUND_AMOUNT_INVALID' using errcode = '22023';
  end if;
  if length(v_reason) < 3 or length(v_reason) > 500 then
    raise exception 'REFUND_REASON_REQUIRED' using errcode = '22023';
  end if;
  if v_method is null then
    raise exception 'INVALID_PAYMENT_METHOD' using errcode = '22023';
  end if;
  if length(v_reference) > 100 then
    raise exception 'REFUND_REFERENCE_TOO_LONG' using errcode = '22023';
  end if;
  if v_date > public.india_today() then
    raise exception 'REFUND_DATE_IN_FUTURE' using errcode = '22023';
  end if;

  v_response := public.idempotency_begin(v_actor, p_idempotency_key, p_request_hash);
  if v_response is not null then return v_response; end if;

  -- Same lock order as record_payment and admin_cancel_payment: the student row first.
  select * into v_student from public.students s where s.register_id = p_register_id for update;
  if not found then raise exception 'STUDENT_NOT_FOUND' using errcode = 'P0002'; end if;
  if v_student.study_status <> 'dropped' then
    raise exception 'REFUND_NOT_DROPPED' using errcode = 'P0001';
  end if;
  -- A class was held for them if attendance was marked, whatever the mark, before their first day away.
  select count(distinct a.session_date)::integer into v_classes
    from public.attendance a
   where a.student_id = v_student.id and a.session_date < v_student.away_since;
  if v_classes > 0 then
    raise exception 'REFUND_CLASSES_HELD: % classes were held', v_classes using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.certificates c where c.student_id = v_student.id and c.revoked_at is null
  ) then
    raise exception 'CERTIFICATE_ISSUED' using errcode = 'P0001';
  end if;
  if p_amount > v_student.paid then
    raise exception 'REFUND_EXCEEDS_PAID' using errcode = 'P0001';
  end if;

  for v_row in
    select p.id, p.payment_date, p.gst_rate, p.gst_inclusive,
           p.amount - coalesce(done.amount, 0) as amount_left,
           p.cgst - coalesce(done.cgst, 0) as cgst_left,
           p.sgst - coalesce(done.sgst, 0) as sgst_left
      from public.payments p
      left join lateral (
        select sum(i.amount) as amount, sum(i.cgst) as cgst, sum(i.sgst) as sgst
          from public.refund_items i
          join public.refunds r on r.id = i.refund_id
         where i.payment_id = p.id and r.cancelled_at is null
      ) done on true
     where p.student_id = v_student.id and p.cancelled_at is null
     order by p.payment_date desc, p.instance_number desc nulls last, p.created_at desc, p.id desc
  loop
    exit when v_left = 0;
    v_take := least(v_left, v_row.amount_left);
    continue when v_take <= 0;
    if v_date < v_row.payment_date then
      raise exception 'REFUND_BEFORE_PAYMENT' using errcode = '22023';
    end if;
    if v_take = v_row.amount_left then
      v_cgst := v_row.cgst_left;
      v_sgst := v_row.sgst_left;
    else
      select least(t.cgst, v_row.cgst_left), least(t.sgst, v_row.sgst_left) into v_cgst, v_sgst
        from public.compute_payment_tax(v_take, coalesce(v_row.gst_rate, 0), v_row.gst_inclusive) t;
    end if;
    v_items := v_items || jsonb_build_object(
      'payment_id', v_row.id, 'amount', v_take, 'cgst', v_cgst, 'sgst', v_sgst,
      'taxable_value', case when v_row.gst_inclusive then v_take - v_cgst - v_sgst else v_take end,
      'gst_rate', coalesce(v_row.gst_rate, 0)
    );
    v_left := v_left - v_take;
  end loop;
  -- paid is payments less refunds, so the invoices always cover it.
  if v_left > 0 then
    raise exception 'REFUND_EXCEEDS_PAID' using errcode = 'P0001';
  end if;

  insert into public.refunds (
    student_id, amount, taxable_value, cgst, sgst, refund_date, method, transaction_id, reason, created_by
  )
  select v_student.id, p_amount, sum(x.taxable_value), sum(x.cgst), sum(x.sgst), v_date, v_method, v_reference,
         v_reason, v_actor
    from jsonb_to_recordset(v_items) as x(taxable_value bigint, cgst bigint, sgst bigint)
  returning * into v_refund;

  insert into public.refund_items (refund_id, payment_id, amount, taxable_value, cgst, sgst, gst_rate)
  select v_refund.id, x.payment_id, x.amount, x.taxable_value, x.cgst, x.sgst, x.gst_rate
    from jsonb_to_recordset(v_items)
      as x(payment_id text, amount bigint, taxable_value bigint, cgst bigint, sgst bigint, gst_rate numeric);

  insert into public.verifiable_documents (doc_type, reference_id, verification_code, status)
  values ('refund', v_refund.id::text, p_verification_code, 'active');

  v_response := jsonb_build_object('refund', to_jsonb(v_refund), 'student_name', v_student.name);
  perform public.idempotency_finish(v_actor, p_idempotency_key, v_response);
  return v_response;
end
$function$;

comment on function public.refund_student(text, text, integer, bigint, date, text, text, text, text) is
  'Records money given back to a student who dropped out before any class was held. Admins and moderators.';
revoke all on function public.refund_student(text, text, integer, bigint, date, text, text, text, text) from public, anon;
grant execute on function public.refund_student(text, text, integer, bigint, date, text, text, text, text)
  to authenticated;

create function public.cancel_refund(p_refund_id uuid, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_reason text := btrim(coalesce(p_reason, ''));
  v_student public.students%rowtype;
  v_refund public.refunds%rowtype;
begin
  if v_actor is null or not exists (
    select 1 from public.profiles p where p.id = v_actor and p.role = 'admin' and p.disabled_at is null
  ) then
    raise exception 'Only admins can cancel refunds' using errcode = '42501';
  end if;
  if length(v_reason) < 3 or length(v_reason) > 500 then
    raise exception 'CANCEL_REASON_REQUIRED' using errcode = '22023';
  end if;

  select s.* into v_student from public.students s
    join public.refunds r on r.student_id = s.id
   where r.id = p_refund_id for update of s;
  if not found then raise exception 'REFUND_NOT_FOUND' using errcode = 'P0002'; end if;
  select * into v_refund from public.refunds r where r.id = p_refund_id for update;
  if v_refund.cancelled_at is not null then
    raise exception 'REFUND_ALREADY_CANCELLED' using errcode = 'P0001';
  end if;
  -- They came back and paid again: counting this money too would be more than the fee.
  if v_student.paid + v_refund.amount > v_student.total then
    raise exception 'REFUND_CANCEL_EXCEEDS_FEE' using errcode = 'P0001';
  end if;

  update public.refunds
     set cancelled_at = now(), cancelled_by = v_actor, cancel_reason = v_reason
   where id = p_refund_id
  returning * into v_refund;
  update public.verifiable_documents
     set status = 'revoked', revoked_at = coalesce(revoked_at, now())
   where doc_type = 'refund' and reference_id = p_refund_id::text;

  return jsonb_build_object('refund', to_jsonb(v_refund));
end
$function$;

revoke all on function public.cancel_refund(uuid, text) from public, anon;
grant execute on function public.cancel_refund(uuid, text) to authenticated;

-- ── An invoice with a refund stays ───────────────────────────────────────────
-- Same as 20261212120000_cancel_guard_and_course_fee, plus the refund check.
create or replace function public.admin_cancel_payment(p_payment_id text, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_reason text := btrim(coalesce(p_reason, ''));
  v_student_id uuid;
  v_payment public.payments%rowtype;
begin
  if v_actor is null or not exists (
    select 1 from public.profiles p where p.id = v_actor and p.role = 'admin' and p.disabled_at is null
  ) then
    raise exception 'Only admins can cancel payments' using errcode = '42501';
  end if;
  if length(v_reason) < 3 or length(v_reason) > 500 then
    raise exception 'CANCEL_REASON_REQUIRED' using errcode = '22023';
  end if;

  select p.student_id into v_student_id from public.payments p where p.id = p_payment_id;
  if not found then raise exception 'PAYMENT_NOT_FOUND' using errcode = 'P0002'; end if;
  -- Same lock order as record_payment and issue_certificate: the student row first.
  perform 1 from public.students s where s.id = v_student_id for update;
  select * into v_payment from public.payments p where p.id = p_payment_id for update;
  if v_payment.cancelled_at is not null then
    raise exception 'PAYMENT_ALREADY_CANCELLED' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.certificates c where c.student_id = v_student_id and c.revoked_at is null
  ) then
    raise exception 'CERTIFICATE_ISSUED: revoke the student''s certificate before cancelling a payment'
      using errcode = 'P0001';
  end if;

  if exists (
    select 1 from public.refund_items i join public.refunds r on r.id = i.refund_id
     where i.payment_id = p_payment_id and r.cancelled_at is null
  ) then
    raise exception 'PAYMENT_REFUNDED: cancel the refund first' using errcode = 'P0001';
  end if;

  update public.payments
     set cancelled_at = now(), cancelled_by = v_actor, cancel_reason = v_reason
   where id = p_payment_id
  returning * into v_payment;

  update public.verifiable_documents
     set status = 'revoked', revoked_at = coalesce(revoked_at, now())
   where doc_type = 'invoice' and reference_id = p_payment_id;

  return jsonb_build_object('payment', to_jsonb(v_payment));
end
$function$;

-- ── Dashboard totals ─────────────────────────────────────────────────────────
-- Same as 20270105120000_student_hold_and_dropout, with refunds taken off revenue and GST.
create or replace function public.get_dashboard_summary()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $function$
  with viewer as (select (select public.is_current_user_manager()) as manager),
  visible as (
    select s.course, s.total, s.paid, s.study_status from public.students s
     where s.study_status <> 'dropped' and (select public.can_access_course_name(s.course))
  )
  select pg_catalog.jsonb_build_object(
    'studentCount', (select count(*) from visible),
    'revenuePaise', case when (select manager from viewer) then
      (select coalesce(sum(amount), 0) from public.payments where cancelled_at is null)
      - (select coalesce(sum(amount), 0) from public.refunds where cancelled_at is null) else 0 end,
    'gstCollectedPaise', case when (select manager from viewer) then
      (select coalesce(sum(cgst + sgst), 0) from public.payments where cancelled_at is null)
      - (select coalesce(sum(cgst + sgst), 0) from public.refunds where cancelled_at is null) else 0 end,
    'outstandingPaise', case when (select manager from viewer) then
      (select coalesce(sum(total - paid), 0) from visible where study_status = 'active') else 0 end,
    'onHoldPaise', case when (select manager from viewer) then
      (select coalesce(sum(total - paid), 0) from visible where study_status = 'on_hold') else 0 end,
    'eligibleCount', case when (select manager from viewer) then
      (select count(*) from visible where study_status = 'active' and total > 0 and paid >= total) else 0 end,
    'monthlyRevenuePaise', case when (select manager from viewer) then
      (select coalesce(sum(amount), 0) from public.payments
        where cancelled_at is null and payment_date >= date_trunc('month', public.india_today())::date)
      - (select coalesce(sum(amount), 0) from public.refunds
          where cancelled_at is null and refund_date >= date_trunc('month', public.india_today())::date) else 0 end,
    'courseMix', (
      select coalesce(pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object('course', course, 'studentCount', student_count)
        order by student_count desc, course
      ), '[]'::jsonb)
      from (select course, count(*) as student_count from visible group by course) as course_totals
    )
  );
$function$;

create or replace function public.get_dashboard_summary_for_period(p_start_date date, p_end_date date)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $function$
  with viewer as (select (select public.is_current_user_manager()) as manager),
  enrolled as (
    select s.course, s.total, s.paid, s.study_status from public.students s
     where (s.created_at at time zone 'Asia/Kolkata')::date between p_start_date and p_end_date
       and (select public.can_access_course_name(s.course))
  ),
  period_payments as (
    select p.amount, p.cgst, p.sgst from public.payments p
     where p.cancelled_at is null and p.payment_date between p_start_date and p_end_date
       and (select manager from viewer)
    union all
    -- A refund counts against the day it was given, as a minus.
    select -r.amount, -r.cgst, -r.sgst from public.refunds r
     where r.cancelled_at is null and r.refund_date between p_start_date and p_end_date
       and (select manager from viewer)
  )
  select pg_catalog.jsonb_build_object(
    'studentCount', (select count(*) from enrolled),
    'revenuePaise', (select coalesce(sum(amount), 0) from period_payments),
    'gstCollectedPaise', (select coalesce(sum(cgst + sgst), 0) from period_payments),
    'outstandingPaise', case when (select manager from viewer) then
      (select coalesce(sum(total - paid), 0) from enrolled where study_status = 'active') else 0 end,
    'onHoldPaise', case when (select manager from viewer) then
      (select coalesce(sum(total - paid), 0) from enrolled where study_status = 'on_hold') else 0 end,
    'eligibleCount', case when (select manager from viewer) then
      (select count(*) from enrolled where study_status = 'active' and total > 0 and paid >= total) else 0 end,
    'monthlyRevenuePaise', (select coalesce(sum(amount), 0) from period_payments),
    'courseMix', (
      select coalesce(pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object('course', course, 'studentCount', student_count)
        order by student_count desc, course
      ), '[]'::jsonb)
      from (select course, count(*) as student_count from enrolled group by course) as course_totals
    )
  );
$function$;

-- ── Public verification ──────────────────────────────────────────────────────
-- Same as 20261205120000_public_verify_signatories, plus refund receipts.
create or replace function public.public_verify_document(p_code text)
returns table (
  status text,
  document_type text,
  student_name text,
  course_name text,
  issue_date date,
  invoice_number text,
  credential_id text,
  start_date date,
  end_date date,
  skills text[],
  amount_paise bigint,
  issuer_name text,
  director_name text,
  trainer_name text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_code text := btrim(coalesce(p_code, ''));
  v_document record;
  v_issuer text;
begin
  -- Codes are URL-safe base64 (A-Z a-z 0-9 _ -). Reject anything else before touching tables.
  if v_code !~ '^[A-Za-z0-9_-]{6,128}$' then
    return query select 'Invalid'::text, null::text, null::text, null::text, null::date, null::text, null::text,
      null::date, null::date, null::text[], null::bigint, null::text, null::text, null::text;
    return;
  end if;

  select vd.doc_type, vd.reference_id
    into v_document
  from public.verifiable_documents as vd
  where vd.verification_code = v_code
    and vd.status = 'active'
    and vd.revoked_at is null;

  if not found then
    return query select 'Invalid'::text, null::text, null::text, null::text, null::date, null::text, null::text,
      null::date, null::date, null::text[], null::bigint, null::text, null::text, null::text;
    return;
  end if;

  select coalesce(nullif(btrim(b.display_name), ''), 'ThoorigAI Infotech')
    into v_issuer
  from public.brand_settings as b
  where b.id = 'default';
  v_issuer := coalesce(v_issuer, 'ThoorigAI Infotech');

  if v_document.doc_type = 'certificate' then
    return query
    select
      'Valid'::text,
      'certificate'::text,
      c.student_name,
      c.course_name,
      c.issue_date,
      null::text,
      c.certificate_id,
      c.start_date,
      c.end_date,
      coalesce(c.skills, '{}'::text[]),
      null::bigint,
      v_issuer,
      nullif(btrim(c.director_name), ''),
      nullif(btrim(c.trainer_name), '')
    from public.certificates as c
    where c.id::text = v_document.reference_id
      and c.revoked_at is null
      and c.issue_date is not null;
  elsif v_document.doc_type = 'invoice' then
    return query
    select
      'Valid'::text,
      'invoice'::text,
      s.name,
      s.course,
      p.payment_date,
      p.invoice,
      p.invoice,
      null::date,
      null::date,
      '{}'::text[],
      coalesce(p.grand_total, p.amount)::bigint,
      v_issuer,
      null::text,
      null::text
    from public.payments as p
    join public.students as s on s.id = p.student_id
    where p.id::text = v_document.reference_id
      and p.cancelled_at is null
      and p.payment_date is not null;
  elsif v_document.doc_type = 'refund' then
    return query
    select
      'Valid'::text,
      'refund'::text,
      s.name,
      s.course,
      r.refund_date,
      r.number,
      r.number,
      null::date,
      null::date,
      '{}'::text[],
      r.grand_total,
      v_issuer,
      null::text,
      null::text
    from public.refunds as r
    join public.students as s on s.id = r.student_id
    where r.id::text = v_document.reference_id
      and r.cancelled_at is null;
  end if;

  -- The document points at a revoked certificate, a cancelled payment or a missing row: same answer as unknown.
  if not found then
    return query select 'Invalid'::text, null::text, null::text, null::text, null::date, null::text, null::text,
      null::date, null::date, null::text[], null::bigint, null::text, null::text, null::text;
    return;
  end if;
end;
$$;

-- Same as 20261230120000_split_payments, plus how much of the invoice was given back.
create or replace function public.public_verify_invoice(p_code text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with document as (
    select p.*
    from public.verifiable_documents as vd
    join public.payments as p on p.id::text = vd.reference_id
    where btrim(coalesce(p_code, '')) ~ '^[A-Za-z0-9_-]{6,128}$'
      and vd.verification_code = btrim(p_code)
      and vd.doc_type = 'invoice'
      and vd.status = 'active'
      and vd.revoked_at is null
      and p.cancelled_at is null
      and p.payment_date is not null
  )
  select jsonb_build_object(
    'payment', jsonb_build_object(
      'id', d.id, 'invoice', d.invoice, 'amount', d.amount, 'payment_date', d.payment_date, 'method', d.method,
      'transaction_id', d.transaction_id, 'payment_type', d.payment_type, 'gst_inclusive', d.gst_inclusive,
      'gst_rate', d.gst_rate, 'taxable_value', d.taxable_value, 'cgst', d.cgst, 'sgst', d.sgst,
      'grand_total', d.grand_total,
      'payment_parts', (
        select coalesce(jsonb_agg(
          jsonb_build_object('position', pp.position, 'method', pp.method, 'amount', pp.amount)
          order by pp.position
        ), '[]'::jsonb)
        from public.payment_parts as pp where pp.payment_id = d.id
      )
    ),
    'student', jsonb_build_object(
      'register_id', s.register_id, 'name', s.name, 'phone', s.phone, 'course', s.course
    ),
    -- What was still due after this payment: the fee less every live payment up to and including this one, in
    -- the order the signed-in invoice screen counts them.
    'balance_after', greatest(0, s.total - (
      select coalesce(sum(l.amount), 0)
      from public.payments as l
      where l.student_id = d.student_id
        and l.cancelled_at is null
        and (l.payment_date, coalesce(l.instance_number, 0), l.created_at, l.id::text)
          <= (d.payment_date, coalesce(d.instance_number, 0), d.created_at, d.id::text)
    ) + (
      -- Money given back before this payment was due again.
      select coalesce(sum(r.amount), 0) from public.refunds as r
      where r.student_id = d.student_id and r.cancelled_at is null and r.created_at < d.created_at
    )),
    'refunded', (
      select coalesce(sum(x.taxable_value + x.cgst + x.sgst), 0)
      from public.refund_items as x join public.refunds as r on r.id = x.refund_id
      where x.payment_id = d.id and r.cancelled_at is null
    ),
    'gstin', (select nullif(btrim(g.gstin), '') from public.gst_settings as g where g.id = 'default'),
    'current_gst_rate', coalesce(
      (select case when g.enabled then g.rate else 0 end from public.gst_settings as g where g.id = 'default'), 0
    )
  )
  from document as d
  join public.students as s on s.id = d.student_id;
$$;

-- The printed contents of one refund receipt, for anyone who holds its code. Null when the code does not verify.
create function public.public_verify_refund(p_code text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'refund', jsonb_build_object(
      'id', r.id, 'number', r.number, 'amount', r.amount, 'taxable_value', r.taxable_value, 'cgst', r.cgst,
      'sgst', r.sgst, 'grand_total', r.grand_total, 'refund_date', r.refund_date, 'method', r.method,
      'transaction_id', r.transaction_id,
      'refund_items', (
        select coalesce(jsonb_agg(
          jsonb_build_object(
            'amount', x.amount, 'taxable_value', x.taxable_value, 'cgst', x.cgst, 'sgst', x.sgst, 'gst_rate', x.gst_rate,
            'payments', jsonb_build_object('invoice', p.invoice, 'payment_date', p.payment_date)
          ) order by p.payment_date desc, p.instance_number desc nulls last, p.created_at desc, p.id desc
        ), '[]'::jsonb)
        from public.refund_items as x join public.payments as p on p.id = x.payment_id
        where x.refund_id = r.id
      )
    ),
    'student', jsonb_build_object(
      'register_id', s.register_id, 'name', s.name, 'phone', s.phone, 'course', s.course
    ),
    'gstin', (select nullif(btrim(g.gstin), '') from public.gst_settings as g where g.id = 'default')
  )
  from public.verifiable_documents as vd
  join public.refunds as r on r.id::text = vd.reference_id
  join public.students as s on s.id = r.student_id
  where btrim(coalesce(p_code, '')) ~ '^[A-Za-z0-9_-]{6,128}$'
    and vd.verification_code = btrim(p_code)
    and vd.doc_type = 'refund'
    and vd.status = 'active'
    and vd.revoked_at is null
    and r.cancelled_at is null;
$$;

comment on function public.public_verify_refund(text) is
  'The printed contents of one refund receipt, looked up by its exact verification code. The reason is not returned.';
revoke all on function public.public_verify_refund(text) from public, anon, authenticated;
grant execute on function public.public_verify_refund(text) to anon, authenticated;
