-- ══════════════════════════════════════════════════════════════════════════
-- Migration: an issued certificate can be corrected (2027-01-02)
--
-- Until now the only way to fix a typed name, a date or a skill on an issued certificate was to revoke it and
-- issue another under a new number. The edit form stayed open after issuing but nothing saved it.
--
--   1. update_certificate changes what is printed: the name, the course title, the length, the dates, the skills
--      and the signatories. The number, the student, the enrolled course, the studio and the verification code
--      never change, so a QR code that is already printed keeps working. Admins only, like revoking.
--   2. Every change to a certificate is written to the audit log with the old and new values.
--
-- No data changes. Rollback:
--   drop trigger audit_certificates_trigger on public.certificates;
--   drop function public.update_certificate(uuid, text, text, text, date, date, date, text[], text, text);
-- ══════════════════════════════════════════════════════════════════════════

create function public.update_certificate(
  p_certificate_uuid uuid,
  p_student_name text,
  p_course_title text,
  p_duration text,
  p_start_date date,
  p_end_date date,
  p_issue_date date,
  p_skills text[],
  p_director_name text,
  p_trainer_name text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_certificate public.certificates%rowtype;
  v_name text := nullif(btrim(p_student_name), '');
  v_title text := nullif(btrim(p_course_title), '');
  v_issue date;
begin
  if (select auth.uid()) is null or not exists (
    select 1 from public.profiles p
     where p.id = (select auth.uid()) and p.role = 'admin' and p.disabled_at is null
  ) then raise exception 'Only admins can change an issued certificate' using errcode = '42501'; end if;

  if v_name is null or v_title is null then
    raise exception 'CERTIFICATE_NAME_REQUIRED' using errcode = '22023';
  end if;

  select * into v_certificate from public.certificates where id = p_certificate_uuid for update;
  if not found then raise exception 'CERTIFICATE_NOT_FOUND' using errcode = 'P0002'; end if;
  if v_certificate.revoked_at is not null then
    raise exception 'CERTIFICATE_REVOKED' using errcode = 'P0001';
  end if;

  v_issue := coalesce(p_issue_date, v_certificate.issue_date);
  if (p_start_date is not null and p_end_date is not null and p_start_date > p_end_date)
     or v_issue > public.india_today() then
    raise exception 'CERTIFICATE_DATES_INVALID' using errcode = '22023';
  end if;

  update public.certificates c
     set student_name = v_name,
         -- A certificate from before printed names keeps none while its name is still the course name.
         course_title = case when c.course_title is null and v_title = c.course_name then null else v_title end,
         duration_label = nullif(btrim(p_duration), ''),
         start_date = p_start_date,
         end_date = p_end_date,
         issue_date = v_issue,
         skills = coalesce(p_skills, array[]::text[]),
         director_name = nullif(btrim(p_director_name), ''),
         trainer_name = nullif(btrim(p_trainer_name), '')
   where c.id = v_certificate.id
  returning * into v_certificate;

  return to_jsonb(v_certificate);
end
$function$;

comment on function public.update_certificate(uuid, text, text, text, date, date, date, text[], text, text) is
  'Corrects what an issued certificate prints (admins only). The number, student and verification code never change.';

revoke all on function public.update_certificate(uuid, text, text, text, date, date, date, text[], text, text)
  from public, anon;
grant execute on function public.update_certificate(uuid, text, text, text, date, date, date, text[], text, text)
  to authenticated;

-- Corrections and revocations, and any fix made by hand in the SQL editor. Saving without a change writes nothing.
create trigger audit_certificates_trigger
  after update on public.certificates
  for each row when (old.* is distinct from new.*)
  execute function public.audit_log_trigger_function();
