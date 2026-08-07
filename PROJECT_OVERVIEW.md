# Seedlore Schools Portal - Current Project Overview

Last updated: 14 July 2026

## Handoff status

This file is the current-context handoff for the project in `C:\Edtech\school-portal`.
Read it before making further changes. `PROJECT_BRIEF.md` contains the longer product
brief, while this document records the implemented system, deployment state, security
rules, known fixes and next actions.

Current milestone status:

- The React/Supabase portal is implemented and the latest production build passed.
- The complete database setup ran successfully in Supabase.
- The 14 July incremental database update was prepared for existing installations.
- Features 1-7 are implemented in the database and frontend: trainer administration,
  trainer-school scope, certificate tracking, student development observations, the
  action centre, filtered dashboard PDF export and trainer schedule conflict detection.
- Super Admin global school access was repaired after the initial setup revoked the
  private RLS-helper permissions. The verification query now returns `true` for both
  private-schema usage and `has_platform_role` execution.
- The frontend is connected to Supabase project `uqidwotiiapdxhoqeldc`.
- Role-appropriate filters are implemented across all operational and reporting pages.
- The project is stored at
  `https://github.com/seedloreedu/seedlore-school-portal` on the `main` branch.
- Netlify deployment is in progress for the `seedlorescholls` site. The Vite environment
  variables and the expected Netlify secret-scanning exclusion were documented.
- Deployment of the `invite-school-user` and `manage-trainer` Edge Functions was
  explained, but successful hosted deployment has not yet been explicitly confirmed.
- Full end-to-end role testing is still required before production use.

## Product purpose

Seedlore Schools Portal manages Seedlore's school programme lifecycle. A school is the
primary tenant and security boundary.

The intended flow is:

1. A Seedlore Super Admin creates a school.
2. Admin or Super Admin maintains school details.
3. Admin or Super Admin invites school representatives and teachers and assigns them to
   a particular school.
4. Teachers are assigned to classes and batches in that school.
5. Admin or Super Admin creates courses, projects and batches and assigns teachers and
   trainers.
6. An assigned teacher nominates students into an assigned batch.
7. Authorized users review and enroll eligible nominations.
8. Trainers deliver sessions, record attendance and maintain project progress.
9. School Management and Committee Viewers consume aggregate dashboards without general
   access to sensitive student rows.
10. Admin and Super Admin oversee all schools without requiring school memberships.

## Technology

- React 18
- Vite 6
- Supabase JavaScript client 2.57.4
- Supabase PostgreSQL and Auth
- PostgreSQL Row Level Security and security-definer RPCs
- Supabase Edge Functions
- Lucide React icons
- Custom responsive CSS

Local development URL: `http://localhost:5173`

## Supabase project and frontend environment

Project reference:

```text
uqidwotiiapdxhoqeldc
```

Project URL:

```text
https://uqidwotiiapdxhoqeldc.supabase.co
```

Required `.env.local` values:

```env
VITE_SUPABASE_URL=https://uqidwotiiapdxhoqeldc.supabase.co
VITE_SUPABASE_ANON_KEY=your-publishable-or-legacy-anon-key
```

Never put a Supabase secret key or service-role key in `.env.local`, source-controlled
files or any `VITE_` variable. Browser code must use only the publishable/anon key.

## Local commands

Run these from `C:\Edtech\school-portal`:

```powershell
npm install
npm run dev
npm run build
npm run preview
```

The demo Auth provisioning command is:

```powershell
npm run provision:demo-users
```

That command requires `SUPABASE_SECRET_KEY` or legacy `SUPABASE_SERVICE_ROLE_KEY` only in
the trusted terminal environment. Demo credentials are testing-only, must be distributed
separately to testers and must be replaced before production.

## Database installation and update paths

### Fresh Supabase project

Run `SEEDLORE_SUPABASE_SETUP.sql` in Supabase Dashboard -> SQL Editor.

It installs:

- application enums and 23 public application tables;
- constraints and cross-school validation triggers;
- private authorization helpers;
- RLS policies;
- audit capture;
- transactional enrollment and capacity enforcement;
- dashboard and portal RPCs;
- demo schools, users' profiles, classes, batches, students, sessions and progress;
- setup-validation and demo-account views.

### Existing project that already ran the main setup

Run `SEEDLORE_INCREMENTAL_UPDATE_20260714.sql` once in Supabase SQL Editor.

It implements:

- Super Admin-only school creation;
- atomic school, academic-period and initial-class onboarding;
- audit-safe school deletion;
- checked deletion of empty/onboarding schools.

The matching migration source is also at
`supabase/migrations/202607140001_restrict_school_creation.sql`.

After the incremental update, run `SEEDLORE_FEATURES_1_TO_7_UPDATE_20260714.sql` once.
It installs:

- trainer profiles and school-level trainer availability;
- certificate eligibility, recommendation, issue and receipt tracking;
- trainer-authored student strengths and development observations;
- action-centre and restricted student-outcome RPCs;
- trainer calendar data and schedule-conflict support;
- supporting validation triggers, RLS, audit triggers and selective helper grants.

The trainer-school seed statement explicitly casts `active` to
`public.account_status`; this is required by PostgreSQL when the insert source is a
`SELECT` expression.

## Critical RLS helper permission repair

The original setup contains blanket revokes such as:

```sql
revoke all on schema private from public, anon, authenticated;
revoke all on all functions in schema private from public, anon, authenticated;
```

RLS policies directly call private helper functions, so removing `authenticated` access
caused every protected table query to fail with errors such as:

```text
permission denied for function has_platform_role
```

The deployed project was repaired by granting authenticated users schema usage and
execution only on the RLS authorization helpers. The user confirmed both diagnostic
results are now `true`.

Use this verification query if the error returns:

```sql
select
  has_schema_privilege('authenticated','private','USAGE')
    as private_schema_access,
  has_function_privilege(
    'authenticated',
    'private.has_platform_role(public.app_role[])',
    'EXECUTE'
  ) as platform_role_access;
```

Both values must be `true`. The required repair is:

```sql
begin;

grant usage on schema private to authenticated;
grant execute on function private.current_profile_id() to authenticated;
grant execute on function private.has_platform_role(public.app_role[]) to authenticated;
grant execute on function private.has_school_role(uuid, public.app_role[]) to authenticated;
grant execute on function private.is_assigned_teacher_for_class(uuid) to authenticated;
grant execute on function private.is_assigned_teacher_for_batch(uuid) to authenticated;
grant execute on function private.is_assigned_trainer_for_batch(uuid) to authenticated;
grant execute on function private.can_access_school_dashboard(uuid) to authenticated;
grant execute on function private.can_operate_batch(uuid) to authenticated;

revoke all on schema private from anon;
revoke all on all functions in schema private from anon;

commit;
```

Do not execute another blanket revoke against `authenticated` after this block. If the
complete setup is rerun, the selective grants must be applied again at the very end.
The `private` schema must remain absent from Supabase's exposed API schema list.

## Authentication and identity model

- Supabase Auth owns sign-in identities.
- `public.profiles` owns portal identity data.
- `profiles.auth_user_id` links a profile to `auth.users.id`.
- Matching-email logic links pre-seeded profiles when Auth users are created.
- Platform roles live in `platform_roles`.
- School-scoped roles live in `school_memberships`.
- Admin and Super Admin are global and do not need memberships in individual schools.
- Teachers, Management and Committee Viewers require an active membership in the school.
- Trainers obtain school visibility through active trainer-school assignments and
  operational scope through assigned batches.

Important RPCs:

- `public.my_portal_context()`
- `public.school_dashboard(...)`
- `public.approve_and_enroll_nomination(...)`
- `public.create_school_with_classes(...)`
- `public.delete_empty_school(uuid)`
- `public.delete_or_archive_trainer(uuid)`
- `public.school_action_center(uuid)`
- `public.school_student_outcomes(uuid)`

## Roles and current capability matrix

| Capability | Super Admin | Admin | Trainer | Management | Teacher | Committee |
|---|---:|---:|---:|---:|---:|---:|
| Global all-school selector | Yes | Yes | No | No | No | No |
| View permitted dashboard | Yes | Yes | Assigned | Own school | Own school | Own school |
| Create school | Yes | No | No | No | No | No |
| Update school | Yes | Yes | No | No | No | No |
| Archive/delete school | Yes | No | No | No | No | No |
| Invite school user | Yes | Yes | No | No | No | No |
| Assign school roles | Yes | Yes | No | No | No | No |
| Manage trainer identity | Yes | No | No | No | No | No |
| Assign trainer to school | Yes | Yes | No | No | No | No |
| Assign teacher classes/batches | Yes | Yes | No | No | No | No |
| Create/edit batch | Yes | Yes | No | No | No | No |
| Archive/delete batch | Yes | No | No | No | No | No |
| View batches | All | All | Assigned | No | Assigned | No |
| Submit nomination | No | No | No | No | Assigned | No |
| Approve and enroll | Yes | Yes | No | No | Assigned | No |
| Complete sessions | Yes | Yes | Assigned | No | No | No |
| Record attendance | Yes | Yes | Assigned | No | No | No |
| View sensitive student progress | Yes | Yes | Assigned | No | Assigned | No |
| Add development observation | No | No | Assigned | No | No | No |
| View shared development observations | Yes | Yes | Assigned | Own school | Assigned | No |
| Recommend certificate | Yes | Yes | Assigned | No | No | No |
| Issue/confirm certificate | Yes | Yes | No | No | No | No |
| View action centre | Yes | Yes | Assigned | Own school | Own school | Own school |
| View trainer calendar | Yes | Yes | Assigned | No | No | No |
| Export filtered dashboard to PDF | Yes | Yes | Assigned | Own school | Own school | Own school |

### Super Admin

Global across all schools. Can create, update, archive and conditionally delete schools;
manage school access; create/edit/remove or archive trainers; assign trainers to schools;
assign teachers; manage batches; review/enroll nominations; issue certificates; and
perform privileged deletion operations. A school or trainer with operational history is
archived rather than permanently deleted.

### Admin

Global across all schools. Can update schools, invite and assign school users, manage
teacher class/batch scope, assign existing trainers to schools, create/edit batches,
review/enroll nominations, issue certificates and oversee delivery. Cannot create or
delete schools or manage trainer identities.

### Trainer

Receives school availability through trainer-school assignment and delivery authority
through assigned batches. Can view assigned schools/batches and enrolled students,
complete sessions, record attendance, add development observations and recommend
certificate status. Cannot issue certificates, manage users or submit nominations.

### School Management

Can view its school dashboard, action centre, shared student development observations and
certificate status. It does not receive general sensitive student-table access or edit
capabilities. Future operational powers require a separate product decision.

### School Teacher

Requires all of the following:

```text
active school membership
  -> active teacher-class assignment
    -> batch-teacher assignment
      -> permitted batch visibility and nomination access
```

An assigned teacher can submit nominations and can approve/enroll eligible nominations
under the current checked workflow. A class allows at most three active teachers.

### Committee Viewer

Read-only aggregate dashboard access for its own school. It cannot modify records or
read general sensitive student data.

## Implemented frontend

### Authentication and application shell

- Email/password login and persistent Supabase sessions
- Global context for Admin and Super Admin
- School selector for global or scoped users
- Role-aware navigation and actions
- Responsive sidebar for desktop/tablet/mobile
- Sign-out and configuration guards

`src/context/AuthContext.jsx` loads `my_portal_context()`. Global administrators then
load all active schools directly from `schools`; other roles derive available schools
from memberships or trainer assignments.

### Dashboard

`src/pages/DashboardPage.jsx` calls `school_dashboard(...)` and displays live summaries,
batch progress, attendance, delivery hours, session progress, project tracking, alerts
and dashboard-visible trainer notes. The UI currently exposes school, grade and batch
filters. Academic-period and date-range controls now pass through to the RPC. Batch
options are retained independently from the filtered response so users can switch
directly between batches. **Download PDF** opens the browser print dialog and produces an
A4 portrait report containing the current school, academic-period, grade, batch and date
filters. Users select **Save as PDF** in the print destination.

### Cross-page filters

- Schools: search, active/archived, programme status and academic year
- People & Access: search, school, role, Auth state and account status
- Batches: search, status, grade, course, academic period, programme dates and, for
  Admin/Super Admin, assigned teacher and trainer
- Nominations: student search, batch, grade, nomination status, consent and submission dates
- Session Delivery: topic, batch, quick reporting period, status and date range
- Student Progress: student search, batch, grade, enrollment state and project state

These list filters operate only on rows already authorized by RLS. They improve navigation
but never replace database authorization.

### Schools

- Super Admin can create a school, current academic period and selected Class 6-12 rows
  atomically.
- Admin and Super Admin can edit school operating/onboarding data.
- Super Admin can archive or delete an empty/onboarding school.
- Historical schools are archived instead of deleted.

### People & Access

- Admin/Super Admin can view profiles, Auth-link state, roles and school assignments.
- They can invite a school user through the Edge Function.
- They can assign Management, Teacher or Committee Viewer to a particular school.
- Teacher scope includes selected classes and eligible batches.
- Changing a teacher to another role releases old class capacity and batch links.
- A person may technically hold memberships in more than one school.

### Batches

- Admin/Super Admin can create and edit batches.
- The editor configures school class/period, course, code, capacity, dates, weekly
  schedule, sessions, class teachers, lead trainer and course projects.
- Only teachers assigned to the selected class are eligible for the batch.
- Super Admin can archive/delete batches.

### Nominations and enrollment

- An assigned teacher can submit a student nomination into an assigned eligible batch.
- Admin/Super Admin and the assigned teacher can approve/enroll when consent, status and
  capacity permit it.
- The checked enrollment RPC creates or links the student, locks/checks batch capacity,
  creates enrollment, updates nomination status and initializes project progress.
- Admin/Super Admin do not impersonate teachers to submit nominations; database
  validation requires the nominating Teacher membership.

### Delivery, attendance and progress

- Assigned trainers and platform admins can complete sessions and record attendance.
- Teachers can view assigned sessions but cannot record attendance.
- Authorized Admin, Trainer and Teacher users can view permitted enrollment and project
  progress data.
- Management and Committee remain excluded from general sensitive student rows.

### Trainers

- Super Admin can add and edit trainer identity, code, contact details, expertise,
  qualifications, availability, joining date and status through `manage-trainer`.
- Admin and Super Admin can assign an existing trainer to one or more active schools.
- A trainer must be actively available to a school before being assigned to one of its
  batches.
- Removing a trainer with operational history archives the trainer and ends active school
  assignments; an unused trainer may be deleted.

### Certificates

- Authorized users can search by student, batch or certificate number and filter status.
- Trainers may record eligibility, recommendation or withholding details.
- Only Admin and Super Admin may issue a certificate or confirm receipt.
- Issue/receipt states require the corresponding certificate number, actor and timestamps.

### Student development

- Assigned trainers can add dated observations containing strengths, development areas
  and recommendations.
- Visibility can be School staff, Dashboard or Seedlore only.
- Assigned teachers and School Management see only observations shared with school staff
  or the dashboard; platform administrators and authorized trainers have broader access.

### Action centre

The action centre ranks authorized follow-up items by severity and links users to the
relevant page. Items can include unresolved alerts, nominations requiring review or
consent, overdue sessions, batches without trainers and certificates awaiting issue.

### Trainer calendar

Admin, Super Admin and Trainer roles can review scheduled trainer sessions, filter by
trainer/date and see overlapping assignments flagged as conflicts. This is a review and
conflict-detection view; session rescheduling remains outside the current screen.

## Edge Function deployment

Function sources:

```text
supabase/functions/invite-school-user/index.ts
supabase/functions/manage-trainer/index.ts
```

Both validate the caller's JWT and use hosted server credentials rather than browser
credentials. `invite-school-user` requires Admin/Super Admin and invites or links the Auth
user, creates/updates the profile and creates the initial school membership.
`manage-trainer` requires Super Admin and manages the Auth/profile/platform-role/trainer
identity transaction required by the Trainers screen.

Run from a VS Code/PowerShell terminal in the project directory, not from SQL Editor:

```powershell
cd C:\Edtech\school-portal
npx supabase login
npx supabase functions deploy invite-school-user --project-ref uqidwotiiapdxhoqeldc
npx supabase functions deploy manage-trainer --project-ref uqidwotiiapdxhoqeldc
npx supabase functions list --project-ref uqidwotiiapdxhoqeldc
```

JWT verification must remain enabled. Do not deploy with `--no-verify-jwt`.

After deployment, verify both functions appear in Supabase and test People & Access ->
Invite school user and Trainers -> Add trainer with controlled test addresses.

## GitHub and Netlify deployment

Repository:

```text
https://github.com/seedloreedu/seedlore-school-portal
```

Netlify build configuration:

```text
Build command: npm run build
Publish directory: dist
```

Required Netlify environment keys are `VITE_SUPABASE_URL` and
`VITE_SUPABASE_ANON_KEY`. Both are browser-public Supabase client configuration. Never
use a service-role, `sb_secret_...`, database password or JWT secret in a `VITE_` key.

Because Vite intentionally embeds these two values into the browser bundle, Netlify
secret scanning may flag them. Keep scanning enabled and configure:

```text
SECRETS_SCAN_OMIT_KEYS=VITE_SUPABASE_URL,VITE_SUPABASE_ANON_KEY
```

After the final Netlify URL is confirmed, configure it as the Supabase Auth Site URL and
add the matching `/**` redirect URL. Hash-based routing means no Netlify SPA rewrite is
currently required.

## Data model

Main tables:

- `profiles`, `platform_roles`
- `schools`, `school_memberships`
- `academic_periods`, `school_classes`, `teacher_class_assignments`
- `courses`, `projects`
- `batches`, `batch_teachers`, `batch_trainers`, `batch_projects`
- `student_nominations`, `students`, `batch_enrollments`
- `sessions`, `session_trainers`, `attendance_records`
- `student_project_progress`, `trainer_notes`, `alerts`, `audit_events`
- `trainers`, `trainer_school_assignments`
- `student_certificates`, `student_development_notes`

Hierarchy:

```text
School
|-- memberships and representatives
|-- trainer availability assignments
|-- academic periods
|-- classes and teacher assignments
|-- batches
|   |-- course and projects
|   |-- assigned teachers and trainers
|   |-- nominations, students and enrollments
|   |-- sessions and attendance
|   |-- student project progress and development observations
|   +-- certificate status
+-- aggregate dashboard, action centre, alerts and dashboard notes
```

## Security invariants

Security is enforced in PostgreSQL, not merely by hiding frontend controls.

1. RLS is enabled/forced on application tables.
2. Anonymous users have no application-table access.
3. Platform role determines global capability.
4. School membership determines tenant scope for school users.
5. Teacher class and batch assignments determine nomination scope.
6. Trainer batch assignments determine delivery scope.
7. Sensitive student data is excluded from Management/Committee access.
8. Cross-school triggers reject mismatched relationships.
9. Enrollment capacity is checked transactionally.
10. Application audit events are immutable.
11. Service-role/secret keys never enter the browser bundle.
12. Private helper functions receive only the selective permissions required by RLS.
13. Trainers must be school-authorized before batch assignment.
14. Certificate issuance and receipt are restricted to platform administrators.
15. Development-note visibility is enforced in database policies and outcome RPCs.

Core rule:

> Role determines what a person may do; school membership and class/batch assignment
> determine where they may do it.

## Demo dataset and users

The setup creates:

- two schools: Patha Bhavan Dankuni and Sunrise International Academy;
- Class 6-12 for each school;
- eight active and five planning batches;
- five enrolled demo students per active batch;
- sixteen planned sessions per active batch, with the first five completed;
- six Robotics and AI course projects;
- demo attendance, project progress, alerts and trainer notes.

Demo platform users include:

- `superadmin@seedlore.demo`
- `admin@seedlore.demo`
- `trainer1@seedlore.demo`
- `trainer2@seedlore.demo`

School Management, Committee and three Teacher profiles are included for each demo
school. Their full list is in `scripts/provision-demo-users.mjs` and the database view
`public.demo_account_manifest`. The test coordinator supplies passwords separately; they
must not be stored in testing handbooks or defect reports.

## Important source files

- `PROJECT_OVERVIEW.md` - current context and operational handoff
- `PROJECT_BRIEF.md` - longer product brief and historical decisions
- `README.md` - concise setup/deployment instructions
- `SEEDLORE_SUPABASE_SETUP.sql` - complete fresh-project database
- `SEEDLORE_INCREMENTAL_UPDATE_20260714.sql` - existing-project update
- `SEEDLORE_FEATURES_1_TO_7_UPDATE_20260714.sql` - feature 1-7 database update
- `supabase/migrations/202607140001_restrict_school_creation.sql` - migration source
- `supabase/functions/invite-school-user/index.ts` - trusted invitation function
- `supabase/functions/manage-trainer/index.ts` - trusted trainer identity function
- `scripts/provision-demo-users.mjs` - trusted demo Auth provisioning
- `src/App.jsx` - authentication gate and hash routing
- `src/context/AuthContext.jsx` - session, role and school context
- `src/components/AppShell.jsx` - navigation and school selector
- `src/components/SchoolEditorModal.jsx` - school create/edit
- `src/components/InviteSchoolUserModal.jsx` - invitation UI
- `src/components/AccessAssignmentModal.jsx` - school/class/batch assignment
- `src/components/BatchEditorModal.jsx` - batch create/edit/assignments
- `src/pages/DashboardPage.jsx` - dashboard
- `src/pages/ResourcePages.jsx` - school, people, batch, nomination, session and progress pages
- `src/pages/AdvancedPages.jsx` - trainers, certificates, development, actions and calendar
- `PORTAL_TESTING_USER_GUIDE.md` - editable tester/user-guide source
- `Seedlore_Schools_Portal_Testing_User_Guide.docx` - tester-ready Word guide
- `scripts/generate-user-guide-docx.py` - dependency-free Word guide generator
- `src/lib/supabase.js` - browser client
- `src/styles/` - responsive component/page styling

## Confirmed versus still unconfirmed

Confirmed:

- SQL setup completed successfully after earlier SQL type/ambiguity corrections.
- Frontend points to the intended Supabase project.
- Super Admin Auth/profile link works because `my_portal_context()` loads the role.
- RLS private-helper privileges now return `true`/`true` in Supabase SQL Editor.
- Local production build passed after the latest UI milestone.
- The production build also passed after implementing the complete filter milestone.
- Features 1-7 frontend and SQL sources are present in the repository.
- Dashboard export is configured for A4 portrait and respects the active filters.
- GitHub remote is configured for `seedloreedu/seedlore-school-portal`.

Still to verify explicitly:

- Super Admin sees both active schools after refreshing following the permission repair.
- Every role sees only its intended pages/data after the repair.
- Management/Committee can load academic-period filter labels after the latest incremental
  SQL policy block is applied.
- `invite-school-user` is deployed and works end-to-end.
- New school creation, edit, archive and safe delete against hosted Supabase.
- Admin school edit without create/delete controls.
- Teacher assignment and nomination workflow against hosted Supabase.
- Batch creation/edit and trainer assignment against hosted Supabase.
- Attendance and project progress role restrictions.
- `manage-trainer` deployment and trainer create/edit/archive workflow.
- Feature 1-7 SQL execution against the hosted project after the enum-cast correction.
- Certificate, development-note, action-centre and calendar workflows for every role.
- Final Netlify deployment, environment variables, Supabase Auth redirect and login.

## Next work in priority order

1. Confirm the incremental and feature 1-7 SQL updates completed on hosted Supabase.
2. Deploy/list/test both Edge Functions if not already confirmed.
3. Complete Netlify deployment and configure Supabase Auth production URLs.
4. Execute the tester guide and end-to-end role matrix for Super Admin, Admin, Teacher, Trainer,
   Management and Committee Viewer.
5. Record defects, screenshots and role/account used for each failed scenario.
6. Add automated RLS/integration tests for cross-school isolation, unassigned-user denial,
   capacity concurrency and Admin/Super Admin differences.
7. Add remaining authorized CRUD: periods/classes, catalog/projects, session rescheduling,
   progress editing, alerts and membership suspension.
8. Prepare real identities, individual passwords, MFA, monitoring and
   backups.

## Open product decisions

- Whether student number means contact phone or school roll/admission number
- Whether School Management may invite teachers
- Final ownership of nomination approval
- Which individual student fields Management may see
- Whether projects later support teams
- Final archive/delete rules for each entity
- Rules for ordinary users who belong to multiple schools
- Whether selecting a teacher class should automatically select all eligible batches

## Rules for the next context

1. Continue the existing implementation; do not recreate the project.
2. Inspect this overview, `PROJECT_BRIEF.md`, `README.md` and relevant source before edits.
3. Treat PostgreSQL RLS as the authorization boundary.
4. Keep Admin/Super Admin global; do not create fake school memberships for them.
5. Require active school/class/batch scope for Teacher nomination access.
6. Keep Committee Viewer read-only and protect sensitive student data.
7. Never use a service-role/secret key in frontend code.
8. Preserve the selective private-helper grants needed by RLS.
9. Run `npm run build` after application changes.
10. Record hosted deployment/testing results here as they are confirmed.
