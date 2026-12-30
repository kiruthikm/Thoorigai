-- ══════════════════════════════════════════════════════════════════════════
-- Migration: a student can be on hold, or dropped (decisions 2026-12-10 and 2026-12-30)
--
--   On hold: the student takes a gap and means to come back. Staff can set it and end it.
--   Dropped: the student left. Admins and moderators set it, and take a student back.
--
--   While a student is away (either one):
--   - attendance cannot be marked for those days. An absence already marked in them becomes Exempt, which
--     percentages leave out; a day they attended refuses the start date instead.
--   - no certificate can be issued.
--   - what they still owe is not counted as pending. On-hold balances are added up on their own.
--
--   When they return, the end date moves so they get the class days they had left when they stopped: the same
--   number of class days, counted from the day they are back, skipping their days off and closed days. This also
--   holds for an end date typed in by hand. An automatic end date worked out again later (new class days, a new
--   course length, a holiday) keeps the time away added.
--
--   Added:
--     students.study_status, away_since, expected_return_on    written only by the functions below
--     public.student_breaks                                    every time away, one open at most
--     hold_student, change_student_hold, drop_student, return_student
--     batch_end_after_break, batch_end_after_breaks
--
--   This is kept on the student, who has one course. It moves to enrolments when a second course can be added.
--
-- Rollback:
--   drop trigger _120_guard_away on public.attendance;
--   drop trigger _120_guard_away on public.certificates;
--   run tg__students__set_batch_end and tg__courses__sync_batch_end again from 20261221120000,
--     refresh_automatic_batch_ends from 20270102120000, and both dashboard summaries from 20261211120000;
--   drop function public.hold_student(integer, date, date, text), public.change_student_hold(integer, date, text),
--     public.drop_student(integer, date, text), public.return_student(integer, date),
--     public.tg__attendance__guard_away(), public.tg__certificates__guard_away(),
--     public.batch_end_after_breaks(uuid, date, date, smallint[]),
--     public.batch_end_after_break(date, date, date, smallint[]), public.start_student_break(uuid, text, date, date, text);
--   drop table public.student_breaks;
--   alter table public.students drop column study_status, drop column away_since, drop column expected_return_on;
-- ══════════════════════════════════════════════════════════════════════════

-- ── Where the student stands ─────────────────────────────────────────────────
alter table public.students
  add column study_status text not null default 'active'
    constraint students_study_status_check check (study_status in ('active', 'on_hold', 'dropped')),
  add column away_since date,
  add column expected_return_on date,
  add constraint students_away_since_matches check ((study_status = 'active') = (away_since is null)),
  add constraint students_expected_return_matches check (expected_return_on is null or study_status = 'on_hold');

comment on column public.students.study_status is
  'active, on_hold or dropped. Set through hold_student(), drop_student() and return_student(). Not the fee status, which is students.status.';

-- Readable like the rest of the record; there is no update grant, so only the functions below change them.
grant select (study_status, away_since, expected_return_on) on public.students to authenticated;

create index students_away_idx on public.students (study_status) where study_status <> 'active';

create table public.student_breaks (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students (id) on delete cascade,
  kind text not null check (kind in ('on_hold', 'dropped')),
  -- The first day away.
  started_on date not null check (started_on >= date '2020-01-01'),
  expected_return_on date,
  -- The first day back (or the day a hold became a drop-out); null while away.
  ended_on date,
  reason text not null default '' check (char_length(reason) <= 500),
  created_by uuid references public.profiles (id) on delete set null,
  ended_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint student_breaks_dates check (ended_on is null or ended_on >= started_on),
  constraint student_breaks_expected check (
    expected_return_on is null or (kind = 'on_hold' and expected_return_on > started_on)
  )
);

comment on table public.student_breaks is
  'Times a student was on hold or dropped. Written only through hold_student(), change_student_hold(), drop_student() and return_student().';

create index student_breaks_student_idx on public.student_breaks (student_id, started_on);
create unique index student_breaks_one_open on public.student_breaks (student_id) where ended_on is null;
create index student_breaks_created_by_idx on public.student_breaks (created_by) where created_by is not null;
create index student_breaks_ended_by_idx on public.student_breaks (ended_by) where ended_by is not null;

alter table public.student_breaks enable row level security;
revoke all on public.student_breaks from anon, authenticated;
grant select on public.student_breaks to authenticated;
grant all on public.student_breaks to service_role;

-- Whoever can read the student can read their breaks (the students policies apply inside the subquery).
create policy "Student breaks select policy" on public.student_breaks
  for select to authenticated
  using (exists (select 1 from public.students s where s.id = student_breaks.student_id));
create policy require_mfa on public.student_breaks as restrictive for all to authenticated
  using ((select guard.mfa_satisfied())) with check ((select guard.mfa_satisfied()));

create trigger _200_set_updated_at before update on public.student_breaks
  for each row execute function public.tg__set_updated_at();
create trigger audit_student_breaks_trigger
  after insert or update or delete on public.student_breaks
  for each row execute function public.audit_log_trigger_function();

-- ── The end date after time away ─────────────────────────────────────────────
-- The class days left from the first day away up to the end date, counted again from the day the student is back.
-- An end date before the break has nothing left to move.
create function public.batch_end_after_break(p_away_from date, p_back_on date, p_end date, p_class_days smallint[])
returns date
language sql
stable
security definer
set search_path = ''
as $function$
  with days_left as (
    select count(*) as n
      from generate_series(0, p_end - p_away_from) as g(i)
     where (coalesce(cardinality(p_class_days), 0) = 0
            or extract(isodow from p_away_from + g.i)::smallint = any (p_class_days))
       and not public.classes_closed_on(p_away_from + g.i)
  ),
  after_return as (
    select p_back_on + g.i as day, row_number() over (order by g.i) as n
      -- Room for the days left plus the longest closure the calendar allows.
      from generate_series(0, 2 * greatest(p_end - p_away_from, 0) + 400) as g(i)
     where (coalesce(cardinality(p_class_days), 0) = 0
            or extract(isodow from p_back_on + g.i)::smallint = any (p_class_days))
       and not public.classes_closed_on(p_back_on + g.i)
  )
  select case
    when p_end is null or p_back_on <= p_away_from or p_end < p_away_from then p_end
    else coalesce((select a.day from after_return a join days_left d on a.n = d.n), p_end)
  end;
$function$;

comment on function public.batch_end_after_break(date, date, date, smallint[]) is
  'An end date moved so the student gets, from the day they are back, the class days they had left when they stopped.';
revoke all on function public.batch_end_after_break(date, date, date, smallint[]) from public, anon, authenticated;
grant execute on function public.batch_end_after_break(date, date, date, smallint[]) to service_role;

-- The same for every finished break since the batch started, oldest first.
create function public.batch_end_after_breaks(p_student_id uuid, p_start date, p_end date, p_class_days smallint[])
returns date
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_break record;
  v_end date := p_end;
begin
  if p_start is null or p_end is null then return p_end; end if;
  for v_break in
    select greatest(b.started_on, p_start) as away_from, b.ended_on
      from public.student_breaks b
     where b.student_id = p_student_id and b.ended_on > greatest(b.started_on, p_start)
     order by b.started_on, b.created_at
  loop
    v_end := public.batch_end_after_break(v_break.away_from, v_break.ended_on, v_end, p_class_days);
  end loop;
  return v_end;
end
$function$;

revoke all on function public.batch_end_after_breaks(uuid, date, date, smallint[]) from public, anon, authenticated;
grant execute on function public.batch_end_after_breaks(uuid, date, date, smallint[]) to service_role;

-- The three places that work an automatic end date out: only the last step of each changes.
create or replace function public.tg__students__set_batch_end()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_duration text;
begin
  -- A course's new length is carried to its students by tg__courses__sync_batch_end below.
  if coalesce(current_setting('app.batch_end_auto', true), '') = 'on' then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.batch_end_date is not null then
      new.batch_end_manual := true;
      return new;
    end if;
  elsif new.batch_end_date is distinct from old.batch_end_date and new.batch_end_date is not null then
    -- Someone chose a date.
    new.batch_end_manual := true;
    return new;
  elsif new.batch_end_date is null and old.batch_end_date is not null then
    -- Cleared: back to automatic.
    new.batch_end_manual := false;
  elsif new.batch_start_date is not distinct from old.batch_start_date
        and lower(btrim(new.course)) is not distinct from lower(btrim(old.course)) then
    -- Only the class days may have changed: they move an automatic date, never a hand-set one.
    if new.class_days is not distinct from old.class_days or new.batch_end_manual then
      return new;
    end if;
  else
    -- The start date or the course changed on its own: a new batch, so a new date.
    new.batch_end_manual := false;
  end if;

  select c.duration into v_duration
    from public.courses c
   where lower(btrim(c.name)) = lower(btrim(new.course))
   order by c.id
   limit 1;
  new.batch_end_date := public.batch_end_after_breaks(
    new.id, new.batch_start_date,
    public.batch_end_for(new.batch_start_date, v_duration, new.class_days), new.class_days
  );
  return new;
end
$function$;

create or replace function public.tg__courses__sync_batch_end()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if new.duration is distinct from old.duration then
    perform set_config('app.batch_end_auto', 'on', true);
    update public.students s
       set batch_end_date = public.batch_end_after_breaks(
             s.id, s.batch_start_date,
             public.batch_end_for(s.batch_start_date, new.duration, s.class_days), s.class_days
           )
     where not s.batch_end_manual
       and lower(btrim(s.course)) = lower(btrim(new.name));
    perform set_config('app.batch_end_auto', 'off', true);
  end if;
  return null;
end
$function$;

create or replace function public.refresh_automatic_batch_ends()
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_changed integer;
begin
  perform set_config('app.batch_end_auto', 'on', true);
  update public.students s
     set batch_end_date = n.end_date
    from (
      select s2.id,
             public.batch_end_after_breaks(
               s2.id, s2.batch_start_date,
               public.batch_end_for(
                 s2.batch_start_date,
                 (select c.duration from public.courses c where lower(btrim(c.name)) = lower(btrim(s2.course)) order by c.id limit 1),
                 s2.class_days
               ),
               s2.class_days
             ) as end_date
        from public.students s2
       where not s2.batch_end_manual
         and s2.batch_end_date >= public.india_today()
    ) n
   where s.id = n.id
     and n.end_date is not null
     and n.end_date is distinct from s.batch_end_date;
  get diagnostics v_changed = row_count;
  perform set_config('app.batch_end_auto', 'off', true);
  return v_changed;
end
$function$;

-- ── Starting and ending time away ────────────────────────────────────────────
-- The checks and changes a hold and a drop-out share. The caller has checked who is asking and locked the student.
create function public.start_student_break(
  p_student_id uuid, p_kind text, p_started_on date, p_expected_return_on date, p_reason text
) returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_attended date;
begin
  -- Tomorrow is allowed: someone who came today can say their time away starts the next day.
  if p_started_on is null or p_started_on > public.india_today() + 1 or p_started_on < date '2020-01-01' then
    raise exception 'BREAK_DATE_INVALID' using errcode = '22023';
  end if;
  if exists (select 1 from public.certificates c where c.student_id = p_student_id and c.revoked_at is null) then
    raise exception 'CERTIFICATE_ISSUED: the student holds a certificate' using errcode = 'P0001';
  end if;
  if exists (
    -- A break undone before its first day covers no day, so it is in nobody's way.
    select 1 from public.student_breaks b
     where b.student_id = p_student_id and b.ended_on > p_started_on and b.ended_on > b.started_on
  ) then
    raise exception 'BREAK_OVERLAP' using errcode = 'P0001';
  end if;
  select max(a.session_date) into v_attended
    from public.attendance a
   where a.student_id = p_student_id and a.session_date >= p_started_on and a.status in ('Present', 'Late');
  if v_attended is not null then
    raise exception 'BREAK_ATTENDED: %', v_attended using errcode = 'P0001';
  end if;

  -- Marked absent before anyone recorded that they had stopped coming.
  update public.attendance a set status = 'Exempt'
   where a.student_id = p_student_id and a.session_date >= p_started_on and a.status = 'Absent';

  insert into public.student_breaks (student_id, kind, started_on, expected_return_on, reason, created_by)
  values (p_student_id, p_kind, p_started_on, p_expected_return_on, btrim(coalesce(p_reason, '')), (select auth.uid()));
  update public.students
     set study_status = p_kind, away_since = p_started_on, expected_return_on = p_expected_return_on
   where id = p_student_id;
end
$function$;

revoke all on function public.start_student_break(uuid, text, date, date, text) from public, anon, authenticated;

create function public.hold_student(p_register_id integer, p_started_on date, p_expected_return_on date, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_student public.students%rowtype;
begin
  if (select auth.uid()) is null or not public.is_current_user_team_member() then
    raise exception 'Not authorized to put students on hold' using errcode = '42501';
  end if;
  select * into v_student from public.students where register_id = p_register_id for update;
  if not found then raise exception 'STUDENT_NOT_FOUND' using errcode = 'P0002'; end if;
  if not public.can_access_course_name(v_student.course) then
    raise exception 'You are not assigned to this course' using errcode = '42501';
  end if;
  if v_student.study_status <> 'active' then
    raise exception 'STUDENT_AWAY' using errcode = 'P0001';
  end if;
  if p_expected_return_on is not null and p_expected_return_on <= p_started_on then
    raise exception 'RETURN_DATE_INVALID' using errcode = '22023';
  end if;
  perform public.start_student_break(v_student.id, 'on_hold', p_started_on, p_expected_return_on, p_reason);
end
$function$;

create function public.change_student_hold(p_register_id integer, p_expected_return_on date, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_student public.students%rowtype;
begin
  if (select auth.uid()) is null or not public.is_current_user_team_member() then
    raise exception 'Not authorized to put students on hold' using errcode = '42501';
  end if;
  select * into v_student from public.students where register_id = p_register_id for update;
  if not found then raise exception 'STUDENT_NOT_FOUND' using errcode = 'P0002'; end if;
  if not public.can_access_course_name(v_student.course) then
    raise exception 'You are not assigned to this course' using errcode = '42501';
  end if;
  if v_student.study_status <> 'on_hold' then
    raise exception 'STUDENT_NOT_AWAY' using errcode = 'P0001';
  end if;
  if p_expected_return_on is not null and p_expected_return_on <= v_student.away_since then
    raise exception 'RETURN_DATE_INVALID' using errcode = '22023';
  end if;
  update public.student_breaks
     set expected_return_on = p_expected_return_on, reason = btrim(coalesce(p_reason, ''))
   where student_id = v_student.id and ended_on is null;
  update public.students set expected_return_on = p_expected_return_on where id = v_student.id;
end
$function$;

create function public.return_student(p_register_id integer, p_back_on date)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_student public.students%rowtype;
begin
  if (select auth.uid()) is null or not public.is_current_user_team_member() then
    raise exception 'Not authorized to resume students' using errcode = '42501';
  end if;
  select * into v_student from public.students where register_id = p_register_id for update;
  if not found then raise exception 'STUDENT_NOT_FOUND' using errcode = 'P0002'; end if;
  if not public.can_access_course_name(v_student.course)
     or (v_student.study_status = 'dropped' and not public.is_current_user_manager()) then
    raise exception 'Not authorized to resume this student' using errcode = '42501';
  end if;
  if v_student.study_status = 'active' then
    raise exception 'STUDENT_NOT_AWAY' using errcode = 'P0001';
  end if;
  if p_back_on is null or p_back_on < v_student.away_since
     or p_back_on > greatest(public.india_today(), v_student.away_since) then
    raise exception 'RETURN_DATE_INVALID' using errcode = '22023';
  end if;

  update public.student_breaks set ended_on = p_back_on, ended_by = (select auth.uid())
   where student_id = v_student.id and ended_on is null;
  -- Leaves the date hand-set or automatic, whichever it was.
  perform set_config('app.batch_end_auto', 'on', true);
  update public.students s
     set study_status = 'active', away_since = null, expected_return_on = null,
         batch_end_date = public.batch_end_after_break(
           greatest(v_student.away_since, coalesce(s.batch_start_date, v_student.away_since)), p_back_on,
           s.batch_end_date, s.class_days
         )
   where s.id = v_student.id;
  perform set_config('app.batch_end_auto', 'off', true);
end
$function$;

create function public.drop_student(p_register_id integer, p_started_on date, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_student public.students%rowtype;
begin
  if (select auth.uid()) is null or not public.is_current_user_manager() then
    raise exception 'Only admins and moderators can mark a student as dropped' using errcode = '42501';
  end if;
  if length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'BREAK_REASON_REQUIRED' using errcode = '22023';
  end if;
  select * into v_student from public.students where register_id = p_register_id for update;
  if not found then raise exception 'STUDENT_NOT_FOUND' using errcode = 'P0002'; end if;
  if v_student.study_status = 'dropped' then
    raise exception 'STUDENT_AWAY' using errcode = 'P0001';
  end if;
  -- A hold that turned into leaving: it ends the day the drop-out starts, so no day counts twice.
  if v_student.study_status = 'on_hold' then
    perform public.return_student(p_register_id, p_started_on);
  end if;
  perform public.start_student_break(v_student.id, 'dropped', p_started_on, null, p_reason);
end
$function$;

revoke all on function public.hold_student(integer, date, date, text) from public, anon;
revoke all on function public.change_student_hold(integer, date, text) from public, anon;
revoke all on function public.return_student(integer, date) from public, anon;
revoke all on function public.drop_student(integer, date, text) from public, anon;
grant execute on function public.hold_student(integer, date, date, text) to authenticated;
grant execute on function public.change_student_hold(integer, date, text) to authenticated;
grant execute on function public.return_student(integer, date) to authenticated;
grant execute on function public.drop_student(integer, date, text) to authenticated;

-- ── What cannot happen while away ────────────────────────────────────────────
-- Exempt stays possible: it says nothing about whether they came. People only, as for a closed day.
create function public.tg__attendance__guard_away()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if (select auth.uid()) is not null
     and new.status not in ('Exempt', 'Excused')
     and exists (
       select 1 from public.student_breaks b
        where b.student_id = new.student_id
          and new.session_date >= b.started_on
          and (b.ended_on is null or new.session_date < b.ended_on)
     )
  then
    raise exception using errcode = '22023',
      message = 'STUDENT_AWAY: the student was on hold or had dropped out on that day.';
  end if;
  return new;
end
$function$;

revoke all on function public.tg__attendance__guard_away() from public, anon, authenticated;
create trigger _120_guard_away before insert or update of status, session_date, student_id on public.attendance
  for each row execute function public.tg__attendance__guard_away();

create function public.tg__certificates__guard_away()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if exists (select 1 from public.students s where s.id = new.student_id and s.study_status <> 'active') then
    raise exception 'STUDENT_AWAY: resume the student before issuing a certificate' using errcode = 'P0001';
  end if;
  return new;
end
$function$;

revoke all on function public.tg__certificates__guard_away() from public, anon, authenticated;
create trigger _120_guard_away before insert on public.certificates
  for each row execute function public.tg__certificates__guard_away();

-- ── Dashboard totals ─────────────────────────────────────────────────────────
-- Pending fees count active students only; on-hold balances are a figure of their own. The student count and
-- course mix leave out students who dropped. A period's enrolments still count everyone who enrolled in it.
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
      (select coalesce(sum(amount), 0) from public.payments where cancelled_at is null) else 0 end,
    'gstCollectedPaise', case when (select manager from viewer) then
      (select coalesce(sum(cgst + sgst), 0) from public.payments where cancelled_at is null) else 0 end,
    'outstandingPaise', case when (select manager from viewer) then
      (select coalesce(sum(total - paid), 0) from visible where study_status = 'active') else 0 end,
    'onHoldPaise', case when (select manager from viewer) then
      (select coalesce(sum(total - paid), 0) from visible where study_status = 'on_hold') else 0 end,
    'eligibleCount', case when (select manager from viewer) then
      (select count(*) from visible where study_status = 'active' and total > 0 and paid >= total) else 0 end,
    'monthlyRevenuePaise', case when (select manager from viewer) then (
      select coalesce(sum(amount), 0) from public.payments
       where cancelled_at is null
         and payment_date >= date_trunc('month', public.india_today())::date
    ) else 0 end,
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
