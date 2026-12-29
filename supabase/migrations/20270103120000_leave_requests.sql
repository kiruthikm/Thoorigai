-- ══════════════════════════════════════════════════════════════════════════
-- Migration: leave requests (decision 2026-12-28)
--
--   Anyone on the team asks for leave; only an admin approves it, turns it down or comments on it.
--   An approved request becomes a leave entry on the calendar, so the reminder, the week grids and the
--   dashboard follow it as they already follow leave.
--
--   Because approving is for admins only, putting someone's leave on the calendar directly is now for admins
--   only too. Moderators keep holidays, closures and events. Leave marked in Daily updates is unchanged.
--
--   Added:
--     public.leave_requests                                  the requests
--     public.request_leave(from, to, reason)                 any team member, for themselves
--     public.cancel_leave_request(id)                        the person, while it is waiting
--     public.decide_leave_request(id, decision, comment)     admins: approved, rejected or comment
--     public.get_leave_requests()                            an admin reads all; everyone else their own
--     two triggers on calendar_events: leave is for admins, and an entry's request follows it
--
-- Rollback:
--   drop trigger _050_leave_admin_only_insert on public.calendar_events;  (and _update, _delete)
--   drop trigger _060_sync_leave_request on public.calendar_events;
--   drop function public.calendar_leave_admin_only(), public.sync_leave_request(), public.get_leave_requests(),
--     public.decide_leave_request(uuid, text, text), public.cancel_leave_request(uuid), public.request_leave(date, date, text);
--   drop table public.leave_requests;
-- ══════════════════════════════════════════════════════════════════════════

create table public.leave_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  start_date date not null,
  end_date date not null,
  reason text not null default '' check (char_length(reason) <= 500),
  -- cancelled: withdrawn by the person, or its calendar entry was removed after approval.
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  -- What an admin wrote back.
  comment text not null default '' check (char_length(comment) <= 500),
  decided_by uuid references public.profiles (id) on delete set null,
  decided_at timestamptz,
  -- The leave entry an approval put on the calendar.
  calendar_event_id uuid references public.calendar_events (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint leave_requests_dates check (end_date >= start_date and end_date - start_date <= 366)
);

comment on table public.leave_requests is
  'Leave people ask for. Read through get_leave_requests(); written only through request_leave(), cancel_leave_request() and decide_leave_request().';

create index leave_requests_user_idx on public.leave_requests (user_id, start_date);
create index leave_requests_pending_idx on public.leave_requests (start_date) where status = 'pending';
create index leave_requests_decided_by_idx on public.leave_requests (decided_by) where decided_by is not null;
create unique index leave_requests_event_idx on public.leave_requests (calendar_event_id) where calendar_event_id is not null;

alter table public.leave_requests enable row level security;
revoke all on public.leave_requests from anon, authenticated;
grant all on public.leave_requests to service_role;
create policy require_mfa on public.leave_requests as restrictive for all to authenticated
  using ((select guard.mfa_satisfied())) with check ((select guard.mfa_satisfied()));

create trigger _200_set_updated_at before update on public.leave_requests
  for each row execute function public.tg__set_updated_at();
create trigger audit_leave_requests_trigger
  after insert or update or delete on public.leave_requests
  for each row execute function public.audit_log_trigger_function();

-- ── Ask ──────────────────────────────────────────────────────────────────────
create or replace function public.request_leave(p_start_date date, p_end_date date default null, p_reason text default '')
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_uid uuid := (select auth.uid());
  v_today date := public.current_india_date();
  v_end date := coalesce(p_end_date, p_start_date);
  v_reason text := pg_catalog.btrim(coalesce(p_reason, ''));
  v_row public.leave_requests;
begin
  if v_uid is null or not public.is_current_user_team_member() then
    raise exception using errcode = '42501', message = 'Only team members ask for leave.';
  end if;
  if not (select guard.mfa_satisfied()) then
    raise exception using errcode = '42501', message = 'Confirm your sign-in code first';
  end if;
  -- A sick day is often claimed afterwards, so the last 30 days are open too.
  if p_start_date is null or p_start_date < v_today - 30 or p_start_date > v_today + 366 then
    raise exception using errcode = '22023', message = 'LEAVE_DATES: leave starts between 30 days ago and a year from now.';
  end if;
  if v_end < p_start_date or v_end - p_start_date > 59 then
    raise exception using errcode = '22023', message = 'LEAVE_DATES: the last day cannot be before the first, and one request covers at most 60 days.';
  end if;
  if pg_catalog.char_length(v_reason) > 500 then
    raise exception using errcode = '22023', message = 'LEAVE_REASON: a reason is up to 500 characters.';
  end if;

  -- One person's requests are taken one at a time, so two taps on the button cannot both pass the check below.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('leave_requests:' || v_uid::text, 0));
  if exists (
    select 1 from public.leave_requests r
     where r.user_id = v_uid and r.status in ('pending', 'approved')
       and r.start_date <= v_end and r.end_date >= p_start_date
  ) or exists (
    select 1 from public.calendar_events e
     where e.kind = 'leave' and e.user_id = v_uid and e.start_date <= v_end and e.end_date >= p_start_date
  ) then
    raise exception using errcode = '23505', message = 'LEAVE_OVERLAP: you already have leave, or a request waiting, on some of those days.';
  end if;

  insert into public.leave_requests (user_id, start_date, end_date, reason)
  values (v_uid, p_start_date, v_end, v_reason)
  returning * into v_row;

  -- Each admin is told by name: a message to the admin role would reach moderators too.
  insert into public.notifications (recipient_role, user_id, title, message, type, link, entity_type, entity_id)
  select 'all', a.id, 'Leave request',
         coalesce(nullif(pg_catalog.btrim(me.full_name), ''), 'A team member') || ' asks for leave: '
           || pg_catalog.to_char(p_start_date, 'FMDD Mon YYYY')
           || case when v_end > p_start_date then ' to ' || pg_catalog.to_char(v_end, 'FMDD Mon YYYY') else '' end || '.',
         'info', '/calendar/leave', 'leave_request', v_row.id::text
    from public.profiles a
    join public.profiles me on me.id = v_uid
   where a.role = 'admin' and a.disabled_at is null and a.removed_at is null and a.id <> v_uid;

  return jsonb_build_object('id', v_row.id);
end
$function$;

-- ── Withdraw ─────────────────────────────────────────────────────────────────
create or replace function public.cancel_leave_request(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null or not public.is_current_user_team_member() then
    raise exception using errcode = '42501', message = 'Only team members ask for leave.';
  end if;
  if not (select guard.mfa_satisfied()) then
    raise exception using errcode = '42501', message = 'Confirm your sign-in code first';
  end if;
  update public.leave_requests set status = 'cancelled'
   where id = p_id and user_id = v_uid and status = 'pending';
  if not found then
    raise exception using errcode = 'P0002', message = 'LEAVE_NOT_FOUND: that request is not waiting for an answer any more.';
  end if;
end
$function$;

-- ── Answer ───────────────────────────────────────────────────────────────────
-- 'approved' and 'rejected' answer a waiting request; 'comment' only writes back and works at any time.
create or replace function public.decide_leave_request(p_id uuid, p_decision text, p_comment text default '')
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_uid uuid := (select auth.uid());
  v_comment text := pg_catalog.btrim(coalesce(p_comment, ''));
  v_row public.leave_requests;
  v_event uuid;
begin
  if v_uid is null or not public.is_current_user_admin() then
    raise exception using errcode = '42501', message = 'Only admins answer leave requests.';
  end if;
  if not (select guard.mfa_satisfied()) then
    raise exception using errcode = '42501', message = 'Confirm your sign-in code first';
  end if;
  if p_decision is null or p_decision not in ('approved', 'rejected', 'comment') then
    raise exception using errcode = '22023', message = 'LEAVE_DECISION: approve it, reject it or comment on it.';
  end if;
  if pg_catalog.char_length(v_comment) > 500 then
    raise exception using errcode = '22023', message = 'LEAVE_COMMENT: a comment is up to 500 characters.';
  end if;
  if p_decision = 'comment' and v_comment = '' then
    raise exception using errcode = '22023', message = 'LEAVE_COMMENT: write a comment first.';
  end if;

  select * into v_row from public.leave_requests where id = p_id for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'LEAVE_NOT_FOUND: that request was not found.';
  end if;
  if p_decision <> 'comment' and v_row.status <> 'pending' then
    raise exception using errcode = '23505', message = 'LEAVE_DECIDED: that request has already been answered or withdrawn.';
  end if;

  if p_decision = 'approved' then
    begin
      insert into public.calendar_events (kind, title, start_date, end_date, user_id, note, created_by)
      values ('leave', 'On leave', v_row.start_date, v_row.end_date, v_row.user_id, v_row.reason, v_uid)
      returning id into v_event;
    exception when unique_violation then
      raise exception using errcode = '23505', message = 'LEAVE_OVERLAP: that person already has leave on the calendar from that day.';
    end;
  end if;

  update public.leave_requests
     set status = case when p_decision = 'comment' then status else p_decision end,
         -- An answer without a comment keeps what was written before.
         comment = case when v_comment = '' then comment else v_comment end,
         decided_by = case when p_decision = 'comment' then decided_by else v_uid end,
         decided_at = case when p_decision = 'comment' then decided_at else now() end,
         calendar_event_id = coalesce(v_event, calendar_event_id)
   where id = p_id;

  if v_row.user_id <> v_uid then
    insert into public.notifications (recipient_role, user_id, title, message, type, link, entity_type, entity_id)
    values ('all', v_row.user_id,
      case p_decision when 'approved' then 'Leave approved' when 'rejected' then 'Leave not approved' else 'Comment on your leave request' end,
      pg_catalog.to_char(v_row.start_date, 'FMDD Mon YYYY')
        || case when v_row.end_date > v_row.start_date then ' to ' || pg_catalog.to_char(v_row.end_date, 'FMDD Mon YYYY') else '' end
        || case when v_comment = '' then '.' else ': ' || v_comment end,
      case p_decision when 'approved' then 'success' when 'rejected' then 'warning' else 'info' end,
      '/calendar/leave', 'leave_request', p_id::text);
  end if;
end
$function$;

-- ── Read ─────────────────────────────────────────────────────────────────────
-- What is waiting first, soonest leave first; then the latest answers. At most 200.
create or replace function public.get_leave_requests()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_uid uuid := (select auth.uid());
  v_admin boolean;
begin
  if v_uid is null or not public.is_current_user_team_member() then
    raise exception using errcode = '42501', message = 'Only team members read leave requests.';
  end if;
  v_admin := public.is_current_user_admin();
  return coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'id', x.id, 'userId', x.user_id, 'personName', x.person, 'startDate', x.start_date, 'endDate', x.end_date,
        'reason', x.reason, 'status', x.status, 'comment', x.comment, 'decidedBy', x.decider, 'createdAt', x.created_at
      )
      order by x.waiting desc, case when x.waiting then x.start_date end, x.updated_at desc, x.id
    )
      from (
        select r.*, r.status = 'pending' as waiting,
               coalesce(nullif(btrim(p.full_name), ''), 'Team member') as person,
               nullif(btrim(d.full_name), '') as decider
          from public.leave_requests r
          join public.profiles p on p.id = r.user_id and p.disabled_at is null and p.removed_at is null
          left join public.profiles d on d.id = r.decided_by
         where v_admin or r.user_id = v_uid
         order by (r.status = 'pending') desc, r.updated_at desc
         limit 200
      ) x
  ), '[]'::jsonb);
end
$function$;

revoke all on function public.request_leave(date, date, text) from public, anon;
revoke all on function public.cancel_leave_request(uuid) from public, anon;
revoke all on function public.decide_leave_request(uuid, text, text) from public, anon;
revoke all on function public.get_leave_requests() from public, anon;
grant execute on function public.request_leave(date, date, text) to authenticated, service_role;
grant execute on function public.cancel_leave_request(uuid) to authenticated, service_role;
grant execute on function public.decide_leave_request(uuid, text, text) to authenticated, service_role;
grant execute on function public.get_leave_requests() to authenticated, service_role;

-- ── Leave on the calendar is for admins ──────────────────────────────────────
-- Otherwise a moderator could give someone leave without the approval. A script with no signed-in person is not held to it.
create or replace function public.calendar_leave_admin_only()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if (select auth.uid()) is not null and not public.is_current_user_admin() then
    raise exception using errcode = '42501', message = 'LEAVE_ADMIN: only admins add, change or remove leave.';
  end if;
  return coalesce(new, old);
end
$function$;
revoke all on function public.calendar_leave_admin_only() from public, anon, authenticated;

create trigger _050_leave_admin_only_insert before insert on public.calendar_events
  for each row when (new.kind = 'leave') execute function public.calendar_leave_admin_only();
create trigger _050_leave_admin_only_update before update on public.calendar_events
  for each row when (new.kind = 'leave' or old.kind = 'leave') execute function public.calendar_leave_admin_only();
create trigger _050_leave_admin_only_delete before delete on public.calendar_events
  for each row when (old.kind = 'leave') execute function public.calendar_leave_admin_only();

-- ── A request follows its calendar entry ─────────────────────────────────────
-- New dates on the entry are new dates on the request; an entry removed, or made into something else, ends it.
create or replace function public.sync_leave_request()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if tg_op = 'UPDATE' and new.kind = 'leave' and new.user_id = old.user_id then
    update public.leave_requests set start_date = new.start_date, end_date = new.end_date
     where calendar_event_id = old.id and (start_date, end_date) is distinct from (new.start_date, new.end_date);
    return new;
  end if;
  update public.leave_requests set status = 'cancelled', calendar_event_id = null where calendar_event_id = old.id;
  return coalesce(new, old);
end
$function$;
revoke all on function public.sync_leave_request() from public, anon, authenticated;

create trigger _060_sync_leave_request before update or delete on public.calendar_events
  for each row when (old.kind = 'leave') execute function public.sync_leave_request();
