-- ══════════════════════════════════════════════════════════════════════════
-- Migration: a course rename that only changes capitals reaches students (2026-12-30)
--
-- The rename trigger compared names ignoring case, so renaming "Data analytics" to "Data Analytics" left every
-- student with the old spelling. Any change of spelling now follows through. Students are still matched ignoring
-- case and outer spaces, so a student saved with an older spelling is brought along too.
--
-- Rollback: recreate tg__courses__rename_on_students with the comparison on lower(btrim(name)).
-- ══════════════════════════════════════════════════════════════════════════

create or replace function public.tg__courses__rename_on_students()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if NEW.name is distinct from OLD.name then
    -- A rename keeps every enrolled student's fee (see tg__students__guard_changes).
    perform set_config('app.course_rename', 'on', true);
    update public.students
       set course = NEW.name
     where lower(btrim(course)) = lower(btrim(OLD.name));
    perform set_config('app.course_rename', '', true);
  end if;
  return null;
end $function$;
