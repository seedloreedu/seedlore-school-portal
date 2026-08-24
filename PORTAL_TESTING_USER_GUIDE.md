# Seedlore Schools Portal

## User Guide and Acceptance Testing Handbook

Document version: 1.0  
Prepared: 14 July 2026  
Audience: Seedlore administrators, school users, trainers and acceptance testers  
Status: Testing release

> This handbook is for controlled portal testing. Use only test accounts and test data.
> Do not enter real student personal data until Seedlore approves production use.

## 1. Purpose of this handbook

This handbook explains how to use the Seedlore Schools Portal and provides repeatable
acceptance tests for each user role. It covers login, navigation, dashboards, schools,
people and access, trainers, batches, nominations, session delivery, student progress,
student development observations, certificates, trainer schedules, the action centre and
dashboard PDF export.

The portal is role-based. A tester may see different menu items, schools, records and
buttons depending on the account used. A missing action is not automatically a defect;
first compare it with the role matrix in this guide.

## 2. Test information to complete before starting

| Item | Testing value |
|---|---|
| Portal URL | Supplied by the test coordinator |
| Test cycle | ______________________________ |
| Tester name | ______________________________ |
| Browser and version | ______________________________ |
| Device or screen size | ______________________________ |
| Supabase environment | Test / staging only |
| Date started | ______________________________ |

Recommended browsers are the latest stable versions of Chrome, Edge, Firefox or Safari.
Desktop testing should include at least one screen at 1280 pixels wide or more. Also test
one tablet/mobile width to confirm the responsive navigation.

## 3. Test accounts

Use the account assigned by the test coordinator. Passwords must be shared separately and
must not be written into this document or a defect screenshot.

| Role | Example test account | Primary scope |
|---|---|---|
| Super Admin | superadmin@seedlore.demo | All schools and all privileged administration |
| Seedlore Admin | admin@seedlore.demo | All schools, excluding Super Admin-only actions |
| Trainer | trainer1@seedlore.demo | Assigned schools and batches |
| School Management | management.patha@school.demo | Own school reporting and shared outcomes |
| School Teacher | teacher1.patha@school.demo | Assigned school, classes and batches |
| Committee Viewer | committee.patha@school.demo | Own school aggregate reporting |

Additional demo identities exist for a second school and for multiple teachers/trainers.
They may be used to test cross-school isolation and assignment limits.

## 4. Role and permission summary

| Capability | Super Admin | Admin | Trainer | Management | Teacher | Committee |
|---|---|---|---|---|---|---|
| Select any school | Yes | Yes | Assigned only | Own school | Own school | Own school |
| Create a school | Yes | No | No | No | No | No |
| Edit a school | Yes | Yes | No | No | No | No |
| Delete/archive a school | Yes | No | No | No | No | No |
| Invite and assign school users | Yes | Yes | No | No | No | No |
| Create/edit trainer identity | Yes | No | No | No | No | No |
| Assign trainer to schools | Yes | Yes | No | No | No | No |
| Create/edit batches | Yes | Yes | No | No | No | No |
| Submit nominations | No | No | No | No | Assigned | No |
| Approve and enroll nominations | Yes | Yes | No | No | Assigned | No |
| Complete sessions/attendance | Yes | Yes | Assigned | No | No | No |
| Add development observations | No | No | Assigned | No | No | No |
| Recommend certificate status | Yes | Yes | Assigned | No | No | No |
| Issue or confirm certificate | Yes | Yes | No | No | No | No |
| View action centre | Yes | Yes | Assigned | Own school | Own school | Own school |
| View trainer calendar | Yes | Yes | Assigned | No | No | No |
| Download filtered dashboard PDF | Yes | Yes | Assigned | Own school | Own school | Own school |

Database Row Level Security is the final authority. The interface may hide unavailable
actions, but unauthorized direct requests must also fail.

## 5. Signing in and navigating

1. Open the portal URL in a supported browser.
2. Enter the assigned email address and test password.
3. Select **Sign in**.
4. Confirm that the portal opens at **Dashboard** and shows the correct name and role.
5. If a school selector is available, choose the school required for the test.
6. Use the left navigation to change pages. On a small screen, open the menu first.
7. Use **Sign out** when changing roles. Do not reuse a tab with another tester's session.

Expected result: only pages permitted for the signed-in role appear. Global administrators
can change schools. School-scoped users can see only authorized schools.

If login fails, first verify the email, password, internet connection and test URL. Report
the exact on-screen message without including the password.

## 6. Common portal controls

- **School selector:** changes the active school and refreshes school-scoped information.
- **Search:** matches the visible page's supported fields, such as names, codes or emails.
- **Filters:** narrow already-authorized rows; they do not grant access to hidden data.
- **Clear filters:** resets filters on that page.
- **Refresh:** reloads the latest permitted data from Supabase.
- **Status badge:** shows the current workflow state.
- **Modal form:** complete required fields, save, and confirm the modal closes successfully.
- **Empty state:** a valid result when no authorized records match the selected context.

When testing filters, note the count before and after changing a filter. Clearing filters
should restore the original authorized result set.

## 7. Dashboard and PDF report

The Dashboard summarizes delivery, batches, students, attendance, hours, session progress,
project tracking, alerts and dashboard-visible observations for the selected school.

### Use the dashboard

1. Select a school if the account has more than one.
2. Select an academic period, grade or batch as required.
3. Optionally set **From** and **To** dates.
4. Confirm that metric cards, batch summaries, alerts and charts/tables refresh.
5. Change one filter at a time and check that the displayed scope changes consistently.
6. Select **Refresh** to reload the same filter selection.

### Download the current dashboard as PDF

1. Set the required school and filters.
2. Select **Download PDF**.
3. In the browser print dialog, choose **Save as PDF**.
4. Keep orientation as **Portrait** and paper size as **A4** where available.
5. Save the file and open it.

Expected result: the PDF header identifies the school, generation time and active filters.
It contains the dashboard currently displayed and does not contain the sidebar, top bar or
filter controls.

## 8. Schools

Visible to Admin and Super Admin. Creation and deletion are Super Admin-only.

### Create a school as Super Admin

1. Open **Schools** and select **Add school**.
2. Enter a unique school code, school name, campus and academic-year information.
3. Enter valid academic-period start and end dates.
4. Select at least one grade from Class 6 through Class 12.
5. Complete optional contact, capacity, operational-date and onboarding fields.
6. Save the school.

Expected result: the school, its current academic period and Section A classes for the
selected grades are created together. If any required step fails, no partial school should
remain.

### Edit, archive or delete

- Admin and Super Admin may edit school operational information.
- Only Super Admin may archive or request deletion.
- An empty/onboarding school may be deleted after confirmation.
- A school with batches, students or nominations must be archived instead of deleted.

## 9. People and access

Visible to Admin and Super Admin.

### Invite a school user

1. Select the target school.
2. Open **People & access** and select the invitation action.
3. Enter the person's name, email, phone if required and school role.
4. For a teacher, select eligible classes and batches.
5. Submit the invitation.

Expected result: the profile and school membership are created or linked safely. A teacher
receives only selected class/batch scope. The secure invitation Edge Function must be
deployed for this workflow.

### Update an assignment

1. Search for the user.
2. Open the access assignment control.
3. Change the school role or teacher class/batch selection.
4. Save and sign in as that user to verify the resulting scope.

Expected result: removed assignments no longer provide access. A class must not exceed
three active teachers.

## 10. Trainers

Visible to Admin and Super Admin.

### Add or edit a trainer

Only Super Admin performs this workflow.

1. Open **Trainers** and select **Add trainer**.
2. Enter name, email, trainer code and status.
3. Add phone, joining date, expertise, qualifications and availability notes as needed.
4. Save and confirm the trainer appears in the list.
5. Edit the trainer and verify the changes persist.

The `manage-trainer` Edge Function must be deployed. Trainer codes must be unique and use
the accepted uppercase letters, numbers, underscore or hyphen format.

### Assign a trainer to schools

1. Select **Assign** beside a trainer.
2. Select one or more active schools.
3. Save assignments.
4. Confirm the school codes appear in the trainer row.

Expected result: only school-authorized trainers become eligible for that school's batch
assignments. Admin may assign an existing trainer but cannot create/edit/remove identity.

### Remove a trainer

Only Super Admin may remove. A trainer with operational history is archived and active
school assignments end. A trainer without history may be deleted.

## 11. Batches

Admin and Super Admin create and edit batches. Teachers and trainers see only assigned
batches.

1. Select a school and open **Batches**.
2. Use search/status/grade/course/period/date filters to find a batch.
3. Select the create or edit action.
4. Choose class and academic period, then enter course, batch code, capacity and dates.
5. Configure weekly schedule and session information.
6. Select eligible class teachers, a school-authorized trainer and course projects.
7. Save and verify the batch row.

Expected result: teachers are limited to those assigned to the selected class. Trainers
are limited to those actively assigned to the school. Cross-school relationships must be
rejected.

## 12. Nominations and enrollment

### Submit a nomination as an assigned teacher

1. Sign in as a Teacher assigned to the target class and batch.
2. Open **Nominations** and select **New nomination**.
3. Choose the batch and enter student name and phone number.
4. Set consent status and optionally enter strengths, development areas and notes.
5. Submit.

Expected result: the nomination appears with Submitted status and the signed-in teacher
as nominator. An unassigned teacher must not be able to nominate into the batch.

### Approve and enroll

1. Locate a nomination using student, batch, grade, nomination, consent or date filters.
2. Ensure consent is **Received** or **Not required**.
3. Select **Approve & enroll**.

Expected result: the system checks capacity atomically, creates or links the student,
creates the enrollment, updates nomination status and initializes project progress. A full
batch or pending consent must block enrollment.

## 13. Session delivery and attendance

### Complete a session

1. Sign in as an assigned Trainer, Admin or Super Admin.
2. Open **Session delivery**.
3. Filter by batch, status, quick view or date.
4. Select **Mark complete** for a planned session.

Expected result: status changes to Completed and the session becomes eligible for
attendance recording.

### Record attendance

1. Select **Take attendance** for a planned session, or **Edit attendance** for a completed session.
2. Record each enrolled student's attendance using the available controls.
3. Save and reopen the attendance record.

Expected result: saved attendance remains visible and affects authorized dashboard
metrics. Teachers may view assigned sessions but cannot record attendance.

## 14. Student progress

1. Open **Student progress**.
2. Search by student name/phone or filter by batch, grade, enrollment and project state.
3. Review the enrollment state and completed-project count.
4. Use **Needs attention** to find in-progress, submitted or improvement-required work.

Expected result: only authorized student rows appear. School Management and Committee
Viewer must not receive this general sensitive-student page.

## 15. Student development

### Add an observation as Trainer

1. Open **Student development** and locate an assigned student.
2. Select **Add observation**.
3. Enter the observation date and at least one of strengths, development areas or
   recommendation.
4. Choose visibility:
   - **School staff:** shared with authorized school staff.
   - **Dashboard:** shared with authorized staff and eligible for dashboard use.
   - **Seedlore only:** restricted to authorized Seedlore/trainer access.
5. Save.

Expected result: the observation appears in date order with the trainer's name. Teacher
and Management visibility must respect the selected sharing level.

## 16. Certificates

### Trainer recommendation

1. Sign in as an assigned Trainer and open **Certificates**.
2. Locate a student and select **Update**.
3. Record attendance percentage, dates, notes and an allowed status such as Eligible,
   Recommended or Withheld.
4. Save.

Expected result: the recommendation is saved. A trainer cannot set Issued/Received or add
issuer/receipt confirmation fields.

### Admin issue and receipt confirmation

1. Sign in as Admin or Super Admin.
2. Open the same student certificate.
3. Select **Issued**, enter a unique certificate number and delivery method, then save.
4. When receipt is confirmed, update status to **Received**.

Expected result: issue and receipt actor/timestamps are stored. Issued/Received must fail
if mandatory certificate information is missing.

## 17. Trainer calendar

Visible to Admin, Super Admin and Trainer.

1. Select a school and open **Trainer calendar**.
2. Filter by trainer or exact date.
3. Review date/time, duration, batch, session and status.
4. Look for an **Overlap** conflict badge.

Expected result: sessions for the same trainer with intersecting time ranges are flagged.
The calendar is currently a review screen; resolve scheduling changes through the
appropriate administrative workflow outside this screen.

## 18. Action centre

1. Open **Action centre**.
2. Filter by Critical, Warning or Info.
3. Review the title, message, priority and date.
4. Select an item and confirm it opens the relevant portal page.

Possible items include unresolved alerts, consent/review nominations, overdue sessions,
batches without a trainer and certificates awaiting issue. Role authorization determines
which items are included.

## 19. Required role-based acceptance tests

### Super Admin

- Can select every active school.
- Can create/edit/archive or safely delete a school.
- Can invite users and manage teacher scope.
- Can create/edit/remove trainers and assign their schools.
- Can create/edit/archive batches.
- Can approve enrollment, manage delivery and issue certificates.
- Can view the action centre/calendar and export the filtered dashboard.

### Admin

- Can select every active school and edit, but not create/delete, schools.
- Can invite school users and assign existing trainers to schools.
- Cannot add/edit/remove trainer identity.
- Can manage batches, enrollment, delivery and certificates.
- Cannot see Super Admin-only destructive controls.

### Trainer

- Sees only authorized schools and assigned batches.
- Can complete assigned sessions and record attendance.
- Can add development observations for assigned enrollments.
- Can recommend but cannot issue certificates.
- Can review the trainer calendar and relevant action items.

### School Management

- Sees only its own school.
- Can view dashboard, shared development observations, certificate status and action items.
- Cannot manage schools, people, trainers, batches, nominations or delivery.
- Cannot access the general sensitive Student progress page.

### School Teacher

- Sees only its own school and assigned classes/batches.
- Can submit nominations only to assigned eligible batches.
- Can approve/enroll only when permitted by status, consent and capacity.
- Can view assigned delivery/progress and shared development/certificate information.
- Cannot record attendance or manage administration.

### Committee Viewer

- Sees only its own school's aggregate dashboard and action centre.
- Has no create, edit, approval, attendance or sensitive-student access.
- Can export the currently filtered dashboard to PDF.

## 20. Security and negative testing

Perform these tests only with controlled test data:

1. Change from one school to another as Admin and confirm data refreshes correctly.
2. Sign in as a school-scoped role and confirm another school's records never appear.
3. Copy a restricted page hash/URL, sign in as an unauthorized role and open it.
4. Confirm the portal redirects to Dashboard or denies the underlying request.
5. Verify an unassigned Teacher cannot nominate into another class/batch.
6. Verify an unassigned Trainer cannot deliver another batch or add observations.
7. Verify Trainer cannot issue/receive a certificate.
8. Verify Admin cannot create/delete schools or manage trainer identity.
9. Verify Management/Committee cannot retrieve general student phone/progress rows.
10. Verify a school or trainer with history is archived rather than hard-deleted.

Never test authorization using real student data. Do not attempt destructive database or
Supabase administration actions unless the test coordinator explicitly authorizes them.

## 21. Responsive and usability testing

- Test desktop, tablet and mobile widths.
- Confirm navigation opens/closes and no essential button is unreachable.
- Confirm tables remain readable or scroll without clipping actions.
- Confirm modal forms fit the viewport and can be closed.
- Test keyboard Tab navigation through login and at least one form.
- Confirm visible labels and errors explain the required correction.
- Confirm loading, empty and error states do not appear as frozen screens.
- Confirm PDF output is legible in A4 portrait.

## 22. Reporting a defect

Create one report per distinct problem and include:

| Field | Required information |
|---|---|
| Title | Short description of the failure |
| Date/time | Include timezone |
| Environment | Test URL and deployment identifier if available |
| Role/account | Role and test email; never include password |
| School/batch/student | Test identifiers needed to reproduce |
| Preconditions | State and assignments before starting |
| Steps | Exact numbered actions |
| Expected result | What this guide says should happen |
| Actual result | What happened, including exact error text |
| Evidence | Screenshot or short recording with personal data removed |
| Severity | Critical, High, Medium or Low |
| Reproducibility | Always, intermittent or once |

Severity guidance:

- **Critical:** security exposure, cross-school data leak, unrecoverable corruption or no
  one can sign in.
- **High:** primary workflow is blocked with no workaround.
- **Medium:** workflow works only with a workaround or produces incorrect non-critical data.
- **Low:** visual, wording or minor usability issue.

## 23. Test completion checklist

- [ ] All six roles can sign in and sign out.
- [ ] Each role sees only its permitted navigation.
- [ ] School and assignment isolation tests pass.
- [ ] School creation/edit/archive rules pass.
- [ ] User invitation and access-assignment tests pass.
- [ ] Trainer identity and school-assignment tests pass.
- [ ] Batch creation and assignment validation passes.
- [ ] Nomination, consent and capacity-safe enrollment passes.
- [ ] Session completion and attendance passes.
- [ ] Student progress restrictions pass.
- [ ] Development-note visibility passes.
- [ ] Certificate recommendation/issue/receipt restrictions pass.
- [ ] Trainer schedule overlap detection passes.
- [ ] Action-centre links and role filtering pass.
- [ ] Dashboard filters and A4 portrait PDF export pass.
- [ ] Desktop and mobile usability checks pass.
- [ ] All failures have reproducible defect reports.

## 24. Troubleshooting quick reference

| Symptom | First checks |
|---|---|
| Configuration required screen | Netlify/Vite Supabase URL and publishable-key variables |
| Login returns to localhost | Supabase Auth Site URL and redirect URLs |
| Permission denied for private helper | Selective authenticated grants from the SQL updates |
| Invite user fails | `invite-school-user` Edge Function deployment and caller role |
| Add trainer fails | `manage-trainer` Edge Function deployment and Super Admin role |
| Trainer unavailable in batch | Active trainer-school assignment for the selected school |
| Approve button disabled | Consent state, nomination state and batch capacity |
| No dashboard data | Selected school/period/grade/batch/date filters and role scope |
| Netlify secret scan fails | Omit only `VITE_SUPABASE_URL,VITE_SUPABASE_ANON_KEY` from key scanning |
| PDF opens print dialog | Expected; choose Save as PDF as the destination |

## 25. Sign-off

| Approval | Name | Date | Result/notes |
|---|---|---|---|
| Tester |  |  |  |
| Seedlore product owner |  |  |  |
| Technical owner |  |  |  |

End of handbook.
