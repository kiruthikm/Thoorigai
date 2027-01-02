# Database migrations

SQL in `supabase/migrations/` is the schema source of truth. Use forward-only migrations and review all RLS policies, grants, triggers, and constraints before applying changes.

## Observed remote status

The latest migration push transcript supplied by the project owner reported a successful cloud push through `20260929024205_date_range_reports.sql`. That is historical user-provided evidence, not a live database check. This checkout contains 30 later migrations that were added after that transcript and should be treated as pending until `supabase migration list --linked` confirms otherwise:

- `20260929092557_provision_course_materials_storage.sql`
- `20260929114233_observability_readiness_and_audit_correlation.sql`
- `20260929133609_scale_cursor_indexes.sql`
- `20260929145735_grant_server_cache_reads.sql`
- `20260930031537_fix_auth_user_profile_trigger.sql`
- `20260930104500_disable_self_registration_pending_profile_role.sql`
- `20260930113000_create_brand_settings.sql`
- `20260930123000_create_course_categories.sql`
- `20260930140000_consolidate_trainer_into_staff.sql`
- `20260930150000_update_brand_urls_to_vercel.sql`
- `20261001140000_create_invite_codes.sql`
- `20261001150000_create_skill_tags.sql`
- `20261001160000_create_notifications.sql`
- `20261001170000_add_payment_type_and_instance.sql`
- `20261002120000_fix_public_verify_document_reference_lookup.sql`
- `20261003121800_comprehensive_audit_logging.sql`
- `20261003184500_add_user_contact_details_and_metadata.sql`
- `20261004100000_add_google_forms_to_assessments.sql`
- `20261005150000_fix_service_role_profile_role_checks.sql`
- `20261010110000_attendance_exempt_status.sql`
- `20261117100000_security_phase0_hardening.sql`
- `20261117110000_fix_profiles_policy_recursion.sql`
- `20261118100000_phase1_permissions.sql`
- `20261118110000_fix_register_id_sequence.sql`
- `20261118120000_payment_ledger_source_of_truth.sql`
- `20261118130000_payment_tax_and_idempotency.sql`
- `20261118140000_disable_users_instead_of_delete.sql`
- `20261118150000_course_integrity.sql`
- `20261119100000_enforce_course_assignments.sql`
- `20261119110000_drop_deprecated_payment_overloads.sql`

The older migration files include corrections made before the reported push. Do not edit any migration already recorded in the shared project's migration history; add a new migration instead. Never use `migration repair` to hide a schema mismatch without a reviewed recovery plan.

## Multi-factor enforcement

`20261223120000_mfa_enforcement.sql` adds a `require_mfa` policy to every table and a Data API request check. Any later table in `public` needs the same policy; the database tests fail without it.

## Signature images

`20261225120000_signatories.sql` holds the signatures printed on invoices and certificates for people who do not sign in. Admins and moderators can read them; nothing signed in can write the table directly. Admins add, replace and remove them in Settings > Signatures (the row for that person) (see `20261229120000_signatory_admin.sql` below). The images are not kept in the repository.

`20261228120000_user_signatures.sql` holds the signatures team members save themselves (User settings > Signature), one per account; admins review them in Settings > Signatures. They are written only by `save_my_signature`, `approve_signature` and `remove_signature`: an admin's goes live at once, anyone else's waits for an admin, who also chooses the documents (invoice, certificate, attendance log sheet) it may appear on. The photo is cleaned in the browser and never uploaded; the server re-checks and rebuilds the PNG (`lib/security/png.ts`). `GET /api/signatures` merges the approved ones with the older `signatories` rows, and an account signature replaces an older one of the same name for the same document. The `signatories` table stays for people without an account.

`20261229120000_signatory_admin.sql` adds `save_signatory` and `remove_signatory`, the only way a signed-in user changes `signatories`. Both need an active admin with a recent sign-in code, take one lock per person, and write an audit row that never holds the image. A person is a name (case and extra spaces ignored); each document they sign (invoice, certificate) is one row, so the two switches in the screen add or delete rows, and a new picture replaces it on every row. `PUT/DELETE /api/admin/signatories` rebuild the PNG with `lib/security/png.ts` before calling them. This replaced `scripts/upload-signatures.mjs`, which loaded rows with the server key.

## Payments made in more than one way

`20261230120000_split_payments.sql` lets one payment be made in several ways (6,000 as 3,000 cash and 3,000 by GPay): one payment, one invoice, one instalment, with GST worked out on the whole amount. The ways of paying are rows in `payment_parts` (method, amount in paise, optional reference). Admins and moderators read them like payments; nothing signed in writes them, only `record_payment` does.

- Every payment has at least one part and its parts add up to its amount. The check runs when the transaction commits (a deferred constraint trigger), so no write path can break it. A payment written without parts (the seed files, a manual insert) gets its single part from a trigger, and correcting a one-part payment's method, amount or reference by hand corrects its part too. Correcting a payment with several parts means correcting its parts in the same transaction.
- `payments.method` is the method for one part and `Split` for several. `payments.transaction_id` is the reference for one part and empty for a split; each part keeps its own. Read the parts, not these two columns, to report on how money was received.
- `record_payment` and `record_payment_idempotent` take an optional `p_parts` list (`[{"method": "Cash", "amount": 300000, "transaction_id": null}, ...]`, paise, 1 to 5 parts, the same method may appear twice). The old signatures are replaced, not kept beside the new ones, because PostgREST cannot choose between overloads that differ by a defaulted argument; builds that send no parts keep working. The app only sends `p_parts` for a split payment.
- Cancelling an invoice cancels the whole payment. Its parts stay.
- Enrolment with a first payment made in several ways: `create_student_with_payment` passes `p_student->'payment_parts'` (same shape as above) to `record_payment`; without it the first payment is one method as before.
- The public verify page (`public_verify_invoice`) returns each part's position, method and amount in `payment.payment_parts`, never its reference, so the printed copy lists the ways of paying without publishing UTR numbers.
- Where the app reads them: every payment select embeds `payment_parts` (`PAYMENT_PARTS_SELECT` in `lib/server-data.ts`), `paymentFromRow` turns them into `Payment.parts`, and `lib/payment-parts.ts` is the one place that turns a payment into its parts, a label ("Cash + UPI") or the lines printed on an invoice. The reports chart adds each part to its own method.
- The migration copied every existing payment into one part (exact copies, no audit rows). To undo it, follow the rollback notes at the top of the file.

## Team calendar

`20261231120000_team_calendar.sql` adds the team calendar (public holidays, closures, leave, events). It changes nothing that already exists: reminders, attendance and batch end dates still ignore it until the next two migrations.

- `calendar_events` holds the entries; `calendar_weekly_off` holds the weekly off (one row, Sunday every week). Both have row security on, the `require_mfa` policy and no direct access for anyone signed in. The events table also has the audit trigger and the `updated_at` trigger.
- `get_calendar(from, to)` is the only read. It is for team members, takes at most 400 days, and returns the weekly off, the events, the leave people marked in Daily updates (the day and the person, never what they wrote) and the batch starts and ends from `enrolments`, limited to the courses the caller can see. A leave note is returned only to a manager or the person it is about.
- `save_calendar_event` and `delete_calendar_event` need an admin or moderator with a confirmed sign-in code. Leave is always titled "On leave" and needs an active team member; a half day is only for a holiday or closure and never closes classes; the same kind, name, day and person twice is refused.
- Rollback notes are at the top of the file. Nothing depends on the tables until the app that reads them ships, so dropping them is safe before then.
- Apply it in the SQL editor and add its row to the migration history before merging the app: the readiness check (`/api/ready`) expects this version.

## Working-day rule

`20270101120000_working_day_rule.sql` makes the daily-update reminder follow the team calendar and gives the app one read for the days off. It changes no tables.

- `is_working_day(date)` is the one rule: not a weekly off (`calendar_weekly_off`; Sunday, with every Saturday a working day) and not a whole-day holiday or closure. A half day, an event and one person's leave do not count. It is for the database's own jobs: signed-in users cannot call it.
- `get_working_calendar(from, to)` is for team members and takes at most 62 days. It returns the days off (each with its reason and, for a holiday or closure, its name) and one row per person per day of leave on the calendar, leaving out disabled and removed accounts.
- `send_daily_update_reminders` now sends nothing on a day off and skips anyone the calendar has on leave that day. The cron job is unchanged (Monday to Saturday at 18:00 India time); the function decides.
- Rollback notes are at the top of the file: drop the two new functions and run the old `send_daily_update_reminders` from `20261208120000_daily_update_reminders.sql`.
- Apply it in the SQL editor and add its row to the migration history before merging the app (`/api/ready` expects this version). The reminder is run by pg_cron, not by the app, so it follows the new rule as soon as the migration is applied; with no holidays or leave on the calendar it behaves exactly as before.

## Classes follow the calendar

`20270102120000_classes_follow_calendar.sql` makes student classes follow the days the calendar closes them. It changes no tables.

- `classes_closed_on(date)` is true when an entry with its "classes closed" switch on covers the day. The team's weekly off does not count: a student's class days say which weekdays they attend. It is for the database's own triggers (service role only).
- `get_class_closures(from, to)` is for team members and takes at most 2000 days. It returns each closed day with the name of the entry that closes it.
- `batch_end_for(start, duration, class_days)` now also skips closed days, so an automatic end date moves **earlier**, never later. It reads the calendar, so it is `stable` (it was `immutable`) and runs as its owner; signed-in users can no longer call it directly (nothing in the app did).
- `refresh_automatic_batch_ends()` works the automatic dates out again, only for students whose end date was not set by hand and is today or later. A date that cannot be worked out is left alone, and a change is an ordinary update of the student, so it is audited. Three row triggers on `calendar_events` call it when an entry that closes classes is added, removed, or has its days or that switch changed; renaming an entry or adding leave does nothing. The migration runs it once at the end: where no entry closes classes yet it changes nothing.
- A before-insert trigger on `attendance` refuses a new mark for a closed day unless the signed-in person is an admin (`CLASSES_CLOSED`, 22023). A mark that already exists can still be changed or cleared, and a session with no signed-in person (a script) is not held to it.
- Rollback notes are at the top of the file. End dates that already moved stay where they are; clear a hand-set date on the student, or edit the start date, to work one out again.
- Apply it in the SQL editor and add its row to the migration history before merging the app (`/api/ready` expects this version).

## Local development and CI

1. Use Node.js 22, pnpm 12.3.4, and Docker Desktop's Linux engine.
2. Start the local Supabase stack with `pnpm db:start`.
3. Reset and apply the complete migration history with `pnpm db:reset`.
4. Run `pnpm db:lint`, `pnpm db:test`, `pnpm db:types`, and `pnpm db:check-rls`.
5. Inspect generated type changes and migration status before committing.

The repository includes `supabase/config.toml`; `pnpm test:ci` uses only this local stack and never links or pushes the cloud project.

## Leave requests

`20270103120000_leave_requests.sql` lets everyone on the team ask for leave and only admins answer.

- `leave_requests` holds the requests. Row security is on with the `require_mfa` policy, nobody signed in reads or writes it directly, and it has the audit and `updated_at` triggers.
- `request_leave`, `cancel_leave_request` and `get_leave_requests` are for team members (their own requests; an admin reads all). `decide_leave_request` needs an admin with a confirmed sign-in code. Approving adds the leave entry to `calendar_events` in the same transaction.
- Triggers on `calendar_events` refuse a leave entry added, changed or removed by anyone but an admin (**moderators could before**), and keep a request in step with its entry. A script with no signed-in person is not held to it. Existing leave entries are not changed.
- Rollback notes are at the top of the file. Apply it in the SQL editor and add its row to the migration history before merging the app: the readiness check (`/api/ready`) expects this version.

## Daily leave notifies admins

`20270104120000_daily_leave_notifies_admins.sql` tells each other admin when someone marks a day as leave in Daily updates, through triggers on `daily_updates`. It adds no table and changes no existing data. Rollback notes are at the top of the file. Apply it and add its row to the migration history before merging the app: the readiness check (`/api/ready`) expects this version.

## Students on hold and dropped out

`20270105120000_student_hold_and_dropout.sql` adds `study_status`, `away_since` and `expected_return_on` to `students` and a `student_breaks` table for each time away. Every existing student starts as active; no other data changes.

- `student_breaks` can be read by anyone who can read the student. Nobody signed in writes to it or to the new columns directly: `hold_student`, `change_student_hold` and `return_student` are for the student's team, `drop_student` (and returning a dropped student) needs a manager. It has the `require_mfa` policy and the audit and `updated_at` triggers.
- Triggers refuse Present, Absent or Late for a day the student was away, and a certificate while they are away.
- Automatic batch end dates give back the class days missed, also when the calendar, the course length or the class days change later.
- `get_dashboard_summary` and `get_dashboard_summary_for_period` count only active students as owing and return `onHoldPaise`.
- Rollback notes are at the top of the file. Apply it and add its row to the migration history before merging the app: the readiness check (`/api/ready`) expects this version.

## Refunds

`20270106120000_refunds.sql` adds `refunds` (one row per refund, numbered REF00000001 onwards) and `refund_items` (the invoices the money is taken from, with the GST taken back on each). It changes no existing data.

- `refund_student` (admins and moderators) needs a student who dropped out and had no attendance marked before their first day away, and takes any amount up to what they paid, newest invoice first. `cancel_refund` (admins) undoes one recorded by mistake.
- `students.paid` is now payments less refunds. An invoice with a refund cannot be cancelled until the refund is.
- The dashboard summaries take refunds off revenue and GST on the day they were given; earlier periods keep their figures.
- Only admins and moderators read the tables; nobody signed in writes to them directly. Both have the `require_mfa` policy, and `refunds` has the audit trigger.
- `public_verify_document` and the new `public_verify_refund` answer for a receipt's code (without the reason), and `public_verify_invoice` returns how much of an invoice was refunded.
- Rollback notes are at the top of the file. Apply it and add its row to the migration history before merging the app: the readiness check (`/api/ready`) expects this version.

## Certificate studios

`20270107120000_certificate_studios.sql` adds `studio`, `program_type` and `certificate_name` to `courses`, and `studio`, `program_type`, `course_title` and `duration_label` to `certificates`.

- Existing courses with "intern" in their name or category become Product Studio internships; all others stay Learning Studio courses.
- Certificates already issued are not changed. New ones are numbered `TAI-LS-`, `TAI-PS-` or `TAI-MS-` from the same sequence.
- `issue_certificate` takes an optional printed name and duration, and `public_verify_document` returns three more columns at the end, so the version still deployed keeps working.
- Rollback notes are at the top of the file. Apply it and add its row to the migration history before merging the app: the readiness check (`/api/ready`) expects this version.

## Course renames that only change capitals

`20270108120000_course_rename_capitals.sql` replaces the rename trigger on `courses`, which ignored a change of capitals only and left students with the old spelling. It changes no data. Apply it and add its row to the migration history before merging the app: the readiness check (`/api/ready`) expects this version.

## One active certificate per student

`20270109120000_one_active_certificate.sql` replaces `issue_certificate`. It looked for an earlier certificate by course name, so renaming a course allowed a second one; it now looks for any active certificate of the student. It changes no data. Apply it and add its row to the migration history before merging the app: the readiness check (`/api/ready`) expects this version.

## Commits in Daily updates

`20270110120000_github_daily_updates.sql` adds `github_connections` (whose GitHub account is whose) and `github_commits` (the last 7 days, removed by the daily cron job `github-commit-cleanup`). It changes no existing data.

- Each person reads only their own rows, admins included, and there is no audit trigger, so the audit log does not show who connected.
- `link_github_account` and `record_github_push` are for the service role only; `disconnect_github` is for the signed-in person.
- Rollback notes are at the top of the file. Apply it and add its row to the migration history before merging the app: the readiness check (`/api/ready`) expects this version.

## Summaries of commits

`20270111120000_github_summaries.sql` adds `github_summaries` (a sentence per person, repository and day) and `github_connections.summaries` (yes, no, or empty until the person is asked). It changes no existing data: people who are already connected start with an empty answer, so nothing is written for them yet.

- Each person reads only their own summaries, admins included, and there is no audit trigger. The table has the `require_mfa` policy.
- `set_github_summaries` and `save_github_summaries` are for the signed-in person. Saying no deletes their summaries, and a summary is kept only after a yes and only for a repository and day they have commits in.
- The daily cron job `github-commit-cleanup` is replaced by one that also deletes summaries older than 7 days.
- Rollback notes are at the top of the file. Apply it and add its row to the migration history before merging the app: the readiness check (`/api/ready`) expects this version.

## Correcting an issued certificate

`20270112120000_certificate_edits.sql` adds `update_certificate`, the only way a signed-in user changes an issued certificate (active admins only), and an audit trigger for every update to `certificates`, which also records revocations. It changes no existing data. Rollback notes are at the top of the file. Apply it and add its row to the migration history before merging the app: the readiness check (`/api/ready`) expects this version.

## Before a remote push

1. Confirm the CLI is linked to the intended staging Supabase project and inspect `pnpm exec supabase migration list --linked`.
2. Ensure a recent backup/PITR restore point exists and has a named owner.
3. Run `pnpm exec supabase db push --linked --dry-run` and review every listed migration.
4. Apply pending migrations to staging, run database tests, inspect RLS/policy state, and exercise the application against staging.
5. Obtain the required reviewer approval before applying production migrations.
6. Apply forward-only fixes. See [rollback and forward-fix policy](operations/rollback.md).

Never run `pnpm exec supabase db push --linked` from a workstation until the linked project ref and exact pending list have been checked. Never put a database password, access token, or service-role key in source control, command history, or test output.
