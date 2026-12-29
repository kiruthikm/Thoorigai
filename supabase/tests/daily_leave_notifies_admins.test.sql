-- Tests for 20270104120000_daily_leave_notifies_admins: who hears about leave marked in Daily updates, and when.
begin;
select plan(11);

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data, aud, role)
values
  ('00000000-0000-4000-8000-0000000007a1', 'dl-admin@example.test', '{"role":"admin"}', '{"full_name":"DL Admin"}', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000007a2', 'dl-admin2@example.test', '{"role":"admin"}', '{"full_name":"DL Admin Two"}', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000007a3', 'dl-gone@example.test', '{"role":"admin"}', '{"full_name":"DL Gone"}', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000007b1', 'dl-mod@example.test', '{"role":"moderator"}', '{"full_name":"DL Mod"}', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000007c1', 'dl-staff@example.test', '{"role":"staff"}', '{"full_name":"DL Staff"}', 'authenticated', 'authenticated');
update public.profiles set disabled_at = now() where id = '00000000-0000-4000-8000-0000000007a3';

create temp view dl_notes as
  select n.user_id, n.title, n.message, n.link, d.user_id as about, d.work_date
    from public.notifications n join public.daily_updates d on d.id::text = n.entity_id
   where n.entity_type = 'daily_leave' and n.user_id::text like '00000000-0000-4000-8000-0000000007%';

-- ── Staff marks today as leave through the app's own function ────────────────
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000007c1","role":"authenticated"}', true);
select lives_ok($$ select public.save_daily_update(public.current_india_date(), 'leave', '') $$, 'staff mark today as leave');
reset role;
select is((select array_agg(user_id::text order by user_id) from dl_notes),
  array['00000000-0000-4000-8000-0000000007a1', '00000000-0000-4000-8000-0000000007a2'],
  'each active admin is told; moderators, disabled admins and the person are not');
select is((select distinct title from dl_notes), 'On leave: DL Staff', 'the title names the person');
select is((select distinct link from dl_notes), '/daily-updates?view=team&date=' || public.current_india_date()::text,
  'it opens that day');

set local role authenticated;
select public.save_daily_update(public.current_india_date(), 'leave', '');
reset role;
select is((select count(*)::int from dl_notes), 2, 'saving the same leave again tells nobody twice');

set local role authenticated;
select public.save_daily_update(public.current_india_date(), 'posted', 'Came in after all');
reset role;
select is((select count(*)::int from dl_notes), 0, 'an ordinary update takes the notice back');

set local role authenticated;
select public.save_daily_update(public.current_india_date(), 'leave', '');
reset role;
select is((select count(*)::int from dl_notes), 2, 'marking it as leave again tells them again');

set local role authenticated;
select public.save_daily_update(public.current_india_date() - 1, 'posted', 'Took the batch');
reset role;
select is((select count(*)::int from dl_notes), 2, 'an ordinary update tells nobody');

-- ── An admin's own leave ─────────────────────────────────────────────────────
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000007a1","role":"authenticated"}', true);
select public.save_daily_update(public.current_india_date(), 'leave', '');
reset role;
select is((select array_agg(user_id::text) from dl_notes where about = '00000000-0000-4000-8000-0000000007a1'),
  array['00000000-0000-4000-8000-0000000007a2'], 'an admin on leave is told to the other admins only');

-- ── Leave the calendar already has ───────────────────────────────────────────
select set_config('request.jwt.claims', '', true);
insert into public.calendar_events (kind, title, start_date, end_date, user_id)
values ('leave', 'On leave', public.current_india_date() - 1, public.current_india_date(), '00000000-0000-4000-8000-0000000007b1');
insert into public.daily_updates (user_id, work_date, status)
values ('00000000-0000-4000-8000-0000000007b1', public.current_india_date(), 'leave');
select is((select count(*)::int from dl_notes where about = '00000000-0000-4000-8000-0000000007b1'), 0,
  'leave already on the calendar is not announced again');

select ok(not has_function_privilege('authenticated', 'public.notify_daily_leave()', 'execute'),
  'signed-in users cannot call the function themselves');

select * from finish();
rollback;
