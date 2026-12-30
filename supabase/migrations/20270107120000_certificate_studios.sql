-- ══════════════════════════════════════════════════════════════════════════
-- Migration: certificate studios (2026-12-30)
--
-- Each course belongs to a studio (Learning, Product or Marketing) and is either a course or an internship.
-- A certificate keeps its own copy of both when it is issued, with the duration and the name printed on it,
-- so a later change to the course never rewrites a certificate. Certificates issued before this migration
-- have none of these (studio is null) and are drawn exactly as they were.
--
-- New certificate numbers carry the studio: TAI-LS-2027-0001, TAI-PS-…, TAI-MS-… . One sequence serves all
-- three, so numbers stay unique. Numbers already issued do not change.
--
-- Rollback: recreate issue_certificate from 20261206120000_role_hierarchy.sql and public_verify_document from
-- 20270106120000_refunds.sql, then drop the new columns on certificates and courses.
-- ══════════════════════════════════════════════════════════════════════════

-- ── 1. Courses ──────────────────────────────────────────────────────────────

alter table public.courses
  add column studio text not null default 'learning'
    constraint courses_studio_check check (studio in ('learning', 'product', 'marketing')),
  add column program_type text not null default 'course'
    constraint courses_program_type_check check (program_type in ('course', 'internship')),
  add column certificate_name text
    constraint courses_certificate_name_check check (char_length(certificate_name) <= 160);

comment on column public.courses.certificate_name is
  'The name printed on certificates when it differs from the course name.';

-- Signed-in users read courses column by column (the fee is withheld).
grant select (studio, program_type, certificate_name) on public.courses to authenticated;

-- Internships are the Product Studio; everything else stays in the Learning Studio.
update public.courses as c
   set studio = 'product', program_type = 'internship'
 where c.name ilike '%intern%'
    or exists (
      select 1 from public.course_categories as cc
       where cc.id = c.category_id and cc.name ilike '%intern%'
    );

-- ── 2. Certificates ─────────────────────────────────────────────────────────

alter table public.certificates
  add column studio text
    constraint certificates_studio_check check (studio in ('learning', 'product', 'marketing')),
  add column program_type text
    constraint certificates_program_type_check check (program_type in ('course', 'internship')),
  add column course_title text
    constraint certificates_course_title_check check (char_length(course_title) <= 160),
  add column duration_label text
    constraint certificates_duration_label_check check (char_length(duration_label) <= 30),
  add constraint certificates_studio_with_type check ((studio is null) = (program_type is null));

-- ── 3. Issuing ──────────────────────────────────────────────────────────────
-- Same as 20261206120000_role_hierarchy, plus the studio details. The two new arguments have defaults, so the
-- app version already deployed keeps working until the new one is live.

drop function public.issue_certificate(integer, date, date, date, text[], text, text, text, text);

create function public.issue_certificate(
  p_student_register_id integer,
  p_issue_date date,
  p_start_date date,
  p_end_date date,
  p_skills text[],
  p_director_name text,
  p_trainer_name text,
  p_custom_note text,
  p_verification_code text,
  p_course_title text default null,
  p_duration text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_student public.students%rowtype;
  v_certificate public.certificates%rowtype;
  v_issue date := coalesce(p_issue_date, public.india_today());
  v_studio text;
  v_program_type text;
  v_certificate_name text;
begin
  if (select auth.uid()) is null or not exists (
    select 1 from public.profiles p
     where p.id = (select auth.uid()) and p.role in ('admin', 'moderator') and p.disabled_at is null
  ) then raise exception 'Only admins and moderators can issue certificates' using errcode = '42501'; end if;
  if p_start_date is not null and p_end_date is not null and p_start_date > p_end_date then
    raise exception 'CERTIFICATE_DATES_INVALID' using errcode = '22023';
  end if;
  if v_issue > public.india_today() then
    raise exception 'CERTIFICATE_DATES_INVALID' using errcode = '22023';
  end if;

  select * into v_student from public.students where register_id = p_student_register_id for update;
  if not found then raise exception 'STUDENT_NOT_FOUND' using errcode = 'P0002'; end if;
  if v_student.total <= 0 or v_student.paid < v_student.total then
    raise exception 'FEES_OUTSTANDING' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.certificates c
     where c.student_id = v_student.id
       and lower(btrim(c.course_name)) = lower(btrim(v_student.course))
       and c.revoked_at is null
  ) then
    raise exception 'CERTIFICATE_EXISTS' using errcode = '23505';
  end if;

  select co.studio, co.program_type, nullif(btrim(co.certificate_name), '')
    into v_studio, v_program_type, v_certificate_name
    from public.courses as co
   where lower(btrim(co.name)) = lower(btrim(v_student.course));

  insert into public.certificates (
    certificate_id, student_id, student_register_id, course_name, student_name,
    start_date, end_date, issue_date, skills, director_name, trainer_name, custom_note,
    studio, program_type, course_title, duration_label
  ) values (
    'TAI-' || case v_studio when 'product' then 'PS' when 'marketing' then 'MS' else 'LS' end
      || '-' || to_char(v_issue, 'YYYY') || '-' || lpad(nextval('public.certificate_seq')::text, 4, '0'),
    v_student.id, v_student.register_id, v_student.course, v_student.name,
    p_start_date, p_end_date, v_issue, coalesce(p_skills, array[]::text[]),
    nullif(btrim(p_director_name), ''), nullif(btrim(p_trainer_name), ''), nullif(btrim(p_custom_note), ''),
    -- A student whose course is no longer in the catalogue gets the ordinary course certificate.
    coalesce(v_studio, 'learning'), coalesce(v_program_type, 'course'),
    coalesce(nullif(btrim(p_course_title), ''), v_certificate_name, v_student.course),
    nullif(btrim(p_duration), '')
  ) returning * into v_certificate;

  insert into public.verifiable_documents (doc_type, reference_id, verification_code, status)
  values ('certificate', v_certificate.id::text, p_verification_code, 'active');

  return jsonb_build_object('certificate', to_jsonb(v_certificate), 'verification_code', p_verification_code);
end
$function$;

revoke all on function public.issue_certificate(integer, date, date, date, text[], text, text, text, text, text, text)
  from public, anon;
grant execute on function public.issue_certificate(integer, date, date, date, text[], text, text, text, text, text, text)
  to authenticated, service_role;

-- ── 4. Public verification ──────────────────────────────────────────────────
-- Same as 20270106120000_refunds, plus three columns at the end (so the deployed app keeps reading the others).
-- A certificate answers with the name printed on it.

drop function public.public_verify_document(text);

create function public.public_verify_document(p_code text)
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
  trainer_name text,
  studio text,
  program_type text,
  duration_label text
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
      null::date, null::date, null::text[], null::bigint, null::text, null::text, null::text, null::text, null::text,
      null::text;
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
      null::date, null::date, null::text[], null::bigint, null::text, null::text, null::text, null::text, null::text,
      null::text;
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
      coalesce(c.course_title, c.course_name),
      c.issue_date,
      null::text,
      c.certificate_id,
      c.start_date,
      c.end_date,
      coalesce(c.skills, '{}'::text[]),
      null::bigint,
      v_issuer,
      nullif(btrim(c.director_name), ''),
      nullif(btrim(c.trainer_name), ''),
      c.studio,
      c.program_type,
      c.duration_label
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
      null::text,
      null::text,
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
      null::text,
      null::text,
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
      null::date, null::date, null::text[], null::bigint, null::text, null::text, null::text, null::text, null::text,
      null::text;
    return;
  end if;
end;
$$;

comment on function public.public_verify_document(text) is
  'The only public path to credential data: exact match on the random verification code.';

revoke all on function public.public_verify_document(text) from public, anon, authenticated;
grant execute on function public.public_verify_document(text) to anon, authenticated;
