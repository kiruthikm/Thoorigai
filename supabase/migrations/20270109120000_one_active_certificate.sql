-- ══════════════════════════════════════════════════════════════════════════
-- Migration: a course rename cannot open the way to a second certificate (2026-12-30)
--
-- issue_certificate looked for an earlier certificate with the student's course name. A certificate keeps the
-- name it was issued with, so after a rename the check missed it and issued another. It now looks for any
-- active certificate of the student. Nothing else in the function changes, and no data changes.
--
-- Rollback: recreate issue_certificate as in 20270107120000_certificate_studios.
-- ══════════════════════════════════════════════════════════════════════════

create or replace function public.issue_certificate(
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
  -- Not matched by course name: renaming the course would let a second certificate through. An active
  -- certificate locks the student's course (_140_certificate_lock), so it is always for this course.
  if exists (
    select 1 from public.certificates c
     where c.student_id = v_student.id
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
