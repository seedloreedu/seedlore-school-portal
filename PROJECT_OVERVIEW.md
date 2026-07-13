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
- Super Admin global school access was repaired after the initial setup revoked the
  private RLS-helper permissions. The verification query now returns `true` for both
  private-schema usage and `has_platform_role` execution.
- The frontend is connected to Supabase project `uqidwotiiapdxhoqeldc`.
- Role-appropriate filters are implemented across Dashboard, Schools, People & Access,
  Batches, Nominations, Session Delivery and Student Progress.
- Deployment of the `invite-school-user` Edge Function was explained, but its successful
  hosted deployment has not yet been explicitly confirmed in conversation.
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
the trusted terminal environment. It defaults demo passwords to `testsuperbase`; this is
testing-only and must be replaced before production.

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
- Trainers obtain operational scope through assigned batches.

Important RPCs:

- `public.my_portal_context()`
- `public.school_dashboard(...)`
- `public.approve_and_enroll_nomination(...)`
- `public.create_school_with_classes(...)`
- `public.delete_empty_school(uuid)`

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
| Assign teacher classes/batches | Yes | Yes | No | No | No | No |
| Create/edit batch | Yes | Yes | No | No | No | No |
| Archive/delete batch | Yes | No | No | No | No | No |
| View batches | All | All | Assigned | No | Assigned | No |
| Submit nomination | No | No | No | No | Assigned | No |
| Approve and enroll | Yes | Yes | No | No | Assigned | No |
| Complete sessions | Yes | Yes | Assigned | No | No | No |
| Record attendance | Yes | Yes | Assigned | No | No | No |
| View sensitive student progress | Yes | Yes | Assigned | No | Assigned | No |

### Super Admin

Global across all schools. Can create, update, archive and conditionally delete schools;
manage school access; assign teachers; manage batches; review/enroll nominations; and
perform privileged deletion operations. A school with operational history must be
archived rather than permanently deleted.

### Admin

Global across all schools. Can update schools, invite and assign school users, manage
teacher class/batch scope, create/edit batches, review/enroll nominations and oversee
delivery. Cannot create or delete schools and has fewer platform-role/deletion powers.

### Trainer

Scoped to assigned batches. Can view assigned schools/batches and enrolled students,
complete sessions, record attendance and maintain permitted progress/notes. Cannot
manage users or submit teacher nominations.

### School Management

Currently dashboard-only for its own active school membership. It receives aggregate
visibility and not general sensitive student access. Future operational powers require a
separate product decision.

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
directly between batches.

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

## Edge Function deployment

Function source:

```text
supabase/functions/invite-school-user/index.ts
```

It validates the caller's JWT, requires Admin/Super Admin, safely uses the hosted secret
key, invites or links the Auth user, creates/updates the profile and creates the initial
school membership.

Run from a VS Code/PowerShell terminal in the project directory, not from SQL Editor:

```powershell
cd C:\Edtech\school-portal
npx supabase login
npx supabase functions deploy invite-school-user --project-ref uqidwotiiapdxhoqeldc
npx supabase functions list --project-ref uqidwotiiapdxhoqeldc
```

JWT verification must remain enabled. Do not deploy with `--no-verify-jwt`.

After deployment, verify the function appears in the Supabase Functions page and test
People & Access -> Invite school user with a real test email.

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

Hierarchy:

```text
School
|-- memberships and representatives
|-- academic periods
|-- classes and teacher assignments
|-- batches
|   |-- course and projects
|   |-- assigned teachers and trainers
|   |-- nominations, students and enrollments
|   |-- sessions and attendance
|   +-- student project progress
+-- aggregate dashboard, alerts and dashboard notes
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
`public.demo_account_manifest`. Current shared testing password: `testsuperbase`.

## Important source files

- `PROJECT_OVERVIEW.md` - current context and operational handoff
- `PROJECT_BRIEF.md` - longer product brief and historical decisions
- `README.md` - concise setup/deployment instructions
- `SEEDLORE_SUPABASE_SETUP.sql` - complete fresh-project database
- `SEEDLORE_INCREMENTAL_UPDATE_20260714.sql` - existing-project update
- `supabase/migrations/202607140001_restrict_school_creation.sql` - migration source
- `supabase/functions/invite-school-user/index.ts` - trusted invitation function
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

## Next work in priority order

1. Rerun the latest idempotent `SEEDLORE_INCREMENTAL_UPDATE_20260714.sql` so the hosted
   project receives the academic-period dashboard-filter policy.
2. Test all new filters with Super Admin, Admin, Teacher, Trainer, Management and Committee.
3. Deploy/list/test the invitation Edge Function if not already confirmed.
4. Execute an end-to-end role test matrix for Super Admin, Admin, Teacher, Trainer,
   Management and Committee Viewer.
5. Add automated RLS/integration tests for cross-school isolation, unassigned-user denial,
   capacity concurrency and Admin/Super Admin differences.
6. Add remaining authorized CRUD: periods/classes, catalog/projects, session rescheduling,
   trainer assignment, progress editing, trainer notes, alerts and membership suspension.
7. Prepare production Auth URLs, real domains, individual passwords, MFA, monitoring and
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
