# Student flows

1. Open **Students** to search and page through student records.
2. Use **New student** to enter student details. Admins enter the fee and may take an initial payment (one atomic transaction). Staff enrol at the course fee, which the database sets; they do not see or enter fees. The course must exist, and its stored name is used.
3. Open a student to review their profile, attendance and scores. Admins also see payments, invoice links and the certificate route.
4. **Edit** changes a student's details: staff for students in their own courses, admins and moderators for anyone. Only admins change the fee, and it cannot drop below what has been paid. Moving a student to another course requires an existing course.
   - **Names:** a dot typed where a space belongs is tidied to a space when a student is registered or edited ("JOHN SAMUEL.J" is saved as "JOHN SAMUEL J", "JAISHNAVI P.M" as "JAISHNAVI P M"). Only a dot joining a word to a single-letter initial is changed. Initials written the usual way ("A.K. KUMAR", "S. SIVA") and everything else are saved as typed. The rule is `tidyPersonName` in `lib/person-name.ts`, applied by the shared student schema. A certificate keeps the name it was issued with, so editing a student's name does not change an issued certificate.
5. **Delete** (admins only) removes a student with no invoices or certificates, along with their attendance and scores. A student with invoices must stay on record; cancel the invoices instead.
6. **Hold or drop out** (staff see **Put on hold**) is for a student who stops coming. The day chosen is the first day away: today, an earlier day, or tomorrow. It is refused if they were marked present on or after it, or if they hold a certificate; absences already marked from that day become Exempt.
   - **On hold** is a gap. A return date is optional: on that day the admin dashboard lists the student under "Needs attention", and they stay on hold until someone chooses **Resume**. Staff can hold and resume students of their own courses.
   - **Dropped out** means they left. Only admins and moderators can record it or bring the student back, and a reason is required.
   - While away, attendance is not counted and no certificate can be issued. Payments can still be recorded.
   - **Resume** counts the class days they had left from the day they are back, so the batch end date moves by the class days missed, skipping closed days. A hand-set end date moves the same way and stays hand-set.
   - The student list keeps students on hold with the running batches and labels them; students who dropped out appear only under the **Dropped out** and **All students** filters.
   - What students on hold owe is shown as "on hold" next to the outstanding balance, on the dashboard and in reports. The unpaid fee of a student who dropped out stays on their record but is not counted anywhere as owed.
   - **Refund** appears for admins and moderators on a student who dropped out and has paid, when no class was held for them: no attendance is marked before their first day away (any mark counts, Exempt too). Otherwise the page says how many classes were held. The full paid amount is filled in and can be lowered; a reason and a fresh sign-in code are needed. It opens a [refund receipt](invoices.md). A student who comes back owes the refunded amount again.
   - Each time away is a row in `student_breaks`, written only by `hold_student`, `change_student_hold`, `drop_student` and `return_student`.

CSV import with dry-run and row-level errors, export, and duplicate-phone warnings are not connected yet.
