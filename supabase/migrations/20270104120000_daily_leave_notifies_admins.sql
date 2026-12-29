-- ══════════════════════════════════════════════════════════════════════════
-- Migration: admins are told when someone marks a day as leave in Daily updates (decision 2026-12-28)
--
--   "On leave today" stays without approval, for a sick day. Each admin now gets a notification when someone uses it.
--   Nothing is sent when the calendar already has that person on leave that day (an admin approved or added it), and
--   the notice is taken back when the day becomes an ordinary update again.
--
-- Rollback:
--   drop trigger _300_notify_daily_leave_ins on public.daily_updates;
--   drop trigger _300_notify_daily_leave_upd on public.daily_updates;
--   drop function public.notify_daily_leave();
-- ══════════════════════════════════════════════════════════════════════════

create or replace function public.notify_daily_leave()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_name text;
begin
  if new.status <> 'leave' then
    delete from public.notifications where entity_type = 'daily_leave' and entity_id = new.id::text;
    return null;
  end if;

  if exists (
    select 1 from public.calendar_events e
     where e.kind = 'leave' and e.user_id = new.user_id and new.work_date between e.start_date and e.end_date
  ) then
    return null;
  end if;

  v_name := coalesce((select nullif(pg_catalog.btrim(full_name), '') from public.profiles where id = new.user_id), 'A team member');
  -- Each admin is told by name: a message to the admin role would reach moderators too.
  insert into public.notifications (recipient_role, user_id, title, message, type, link, entity_type, entity_id)
  select 'all', a.id, 'On leave: ' || v_name,
         v_name || ' marked ' || pg_catalog.to_char(new.work_date, 'Dy FMDD Mon') || ' as leave in Daily updates.',
         'info', '/daily-updates?view=team&date=' || new.work_date::text, 'daily_leave', new.id::text
    from public.profiles a
   where a.role = 'admin' and a.disabled_at is null and a.removed_at is null and a.id <> new.user_id;
  return null;
end
$function$;

comment on function public.notify_daily_leave() is
  'Tells each other admin when someone marks a day as leave in Daily updates, unless the calendar already has it.';
revoke all on function public.notify_daily_leave() from public, anon, authenticated;

create trigger _300_notify_daily_leave_ins after insert on public.daily_updates
  for each row when (new.status = 'leave') execute function public.notify_daily_leave();
create trigger _300_notify_daily_leave_upd after update of status on public.daily_updates
  for each row when (new.status is distinct from old.status) execute function public.notify_daily_leave();
