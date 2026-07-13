# Seedlore Schools Portal - Project Brief and Implementation Handoff

Last updated: 14 July 2026

## Purpose

This is the source-of-truth handoff for the Seedlore Schools Portal at C:\Edtech\school-portal. It describes the product, current implementation, security model, recent changes and remaining work.

The portal is exclusively for schools. A school is the primary tenant and data-security boundary.

## Product objective

Support the complete school-programme lifecycle:

1. Seedlore creates and onboards schools.
2. Seedlore provisions representatives, teachers and trainers.
3. Admins associate school users with a school and role.
4. Teachers are assigned to classes and batches.
5. Admins configure courses, projects, batches, capacity, schedules and trainers.
6. Assigned teachers nominate students.
7. Authorized users approve nominations and create enrollments.
8. Trainers record delivery, attendance and project progress.
9. School Management and Committee Viewers use aggregated dashboards.
10. Seedlore Admin and Super Admin oversee all schools.

## Current technology

- React 18
- Vite
- Supabase JavaScript client
- Supabase PostgreSQL
- Supabase Auth
- PostgreSQL Row Level Security
- Custom responsive component and CSS system
- Lucide React icons

## Supabase project

Project reference: uqidwotiiapdxhoqeldc

Project URL:

~~~env
https://uqidwotiiapdxhoqeldc.supabase.co
~~~

Required frontend environment:

~~~env
VITE_SUPABASE_URL=https://uqidwotiiapdxhoqeldc.supabase.co
VITE_SUPABASE_ANON_KEY=your-publishable-key
~~~

The key may be a modern sb_publishable_ key or legacy anon key. Never place a secret or service-role key in a VITE variable.

## Implemented database

SEEDLORE_SUPABASE_SETUP.sql provides the complete initial database and demo setup:

- Enumerations and constraints
- 23 RLS-protected public tables
- Private authorization helpers
- Cross-school validation triggers
- Transactional enrollment capacity
- Audit-event capture
- Demo schools, profiles, classes, batches, students and delivery data
- Portal and dashboard RPCs
- Validation and demo-account views

Important RPCs:

- public.my_portal_context()
- public.school_dashboard(...)
- public.approve_and_enroll_nomination(...)

Authentication users are not inserted directly into auth.users by SQL. They are created through Supabase Auth Admin or scripts/provision-demo-users.mjs and linked to profiles by matching email.

## Implemented frontend

### Authentication and shell

- Email/password login
- Persistent sessions
- Friendly role display
- School selector
- Role-aware navigation
- Responsive desktop and mobile sidebar
- Sign out
- Supabase configuration guard

The shared password testsuperbase is for demo testing only and must be replaced before production.

### Dashboard

The dashboard uses public.school_dashboard(...) and shows live:

- Active and planned batches
- Enrolled students and capacity
- Planned and completed sessions
- Planned and delivered hours
- Attendance
- Project completion
- Batch progress
- Recent sessions
- Project tracker
- Alerts
- Dashboard-visible trainer notes

Current dashboard filters are school, academic period, grade, batch and date range.
Role-appropriate
filters were also added to Schools, People & Access, Batches, Nominations, Session Delivery
and Student Progress. These filters refine already RLS-authorized rows.

### Schools

The Schools page now provides role-aware tenant administration:

- Super Admin can create a school, its initial academic period and selected Class 6-12 records atomically.
- Admin and Super Admin can edit school onboarding and operating details.
- Super Admin can archive or permanently delete a school.
- Protected historical dependencies may prevent permanent deletion; archive is the safe alternative.
- Global Admin/Super Admin context displays All schools and an actionable error if the school list cannot load.

### People and Access

Admin and Super Admin can:

- View profiles and Auth-link status
- See platform roles
- See every active school role and school assignment
- Invite a school user through the trusted invite-school-user Edge Function
- Open Manage school access
- Assign Management, Teacher or Committee Viewer
- Select a particular school
- Assign a teacher to classes
- Assign a teacher to eligible batches
- Change a school role
- Release old class capacity and remove batch links when changing a Teacher to another role

Platform Admin and Super Admin are global roles and display All schools. They do not need school membership records.

Teacher authorization requires:

~~~text
Active school membership
  -> Active class assignment
    -> Batch assignment
      -> Authorized nomination and batch access
~~~

A class allows no more than three active teachers. Demo classes already have three. An Admin must remove an existing class assignment before adding a fourth teacher.

### Batches

The Batches page displays authorized batches, class, course, capacity, session plan, dates, status, teachers and trainers.

Admin and Super Admin can create and edit batches through the frontend. The editor configures class/academic period, course, code, capacity, nomination dates, programme dates, weekly schedule, session plan, assigned class teachers, lead trainer and course projects. Only teachers already assigned to the selected class are eligible. Super Admin also receives archive and delete actions.

### Nominations

An assigned School Teacher can:

1. Open Nominations.
2. Select New nomination.
3. Select an assigned eligible batch.
4. Enter minimal student and educational information.
5. Record consent status.
6. Submit the nomination.

Teacher, Admin and Super Admin can use Approve and enroll when consent and batch status permit it. The checked RPC creates or links the student, enforces capacity, creates the enrollment, updates nomination status and initializes project progress.

Admin and Super Admin review nominations but do not submit teacher nominations because database validation requires a School Teacher membership assigned to the batch.

### Session delivery and attendance

Trainer, Admin and Super Admin can:

- View sessions
- Mark planned sessions complete
- Record Present, Late, Absent or Excused attendance

Teachers can view sessions for assigned batches but cannot record delivery or attendance.

### Student progress

Authorized Admin, Trainer and Teacher users can view enrolled students and project completion summaries within their permitted school or batch scope.

School Management and Committee Viewer do not receive general sensitive student-row access.

## Current roles

### Seedlore Super Admin

Global across all schools:

- Switch between all schools
- View all dashboards
- Manage school-user assignments
- Assign teachers to classes and batches
- Review and enroll nominations
- View delivery and student progress
- Record attendance
- Perform privileged role and deletion operations permitted by RLS

No school membership is required.

### Seedlore Admin

Global across all schools:

- Switch between all schools
- View all dashboards
- Manage school-user assignments
- Assign teachers to classes and batches
- Review and enroll nominations
- Complete sessions and record attendance
- View authorized progress

Deletion and platform-role management are more restricted than Super Admin. No school membership is required.

### Seedlore Trainer

Assigned batches only:

- View assigned schools and batches
- View enrolled students
- Complete sessions
- Record attendance
- Update permitted progress and trainer notes

Cannot manage users, submit nominations or assign roles.

### School Management

Own active school membership only:

- View its school dashboard
- View aggregate alerts and dashboard notes

Current effective implementation is dashboard-only. Future management permissions remain to be decided.

### School Teacher

Own active school membership plus assigned classes and batches:

- View school dashboard
- View assigned batches and sessions
- Submit nominations
- View nomination results
- Approve and enroll eligible nominations
- View authorized student progress

Cannot create batches, manage access, record attendance or access another school.

### Committee Viewer

Own active school membership only:

- Read-only dashboard
- Aggregate progress, alerts and approved notes

Cannot create, edit, approve or delete records and cannot access sensitive student details.

School Management and Committee Viewer currently have similar effective dashboard permissions. The distinction is organizational; Committee must remain read-only while Management may gain approved operational permissions later.

## Current capability matrix

| Capability | Super Admin | Admin | Trainer | Management | Teacher | Committee |
|---|---:|---:|---:|---:|---:|---:|
| All-school selector | Yes | Yes | No | No | No | No |
| Assigned dashboard | Yes | Yes | Yes | Yes | Yes | Yes |
| Create schools | Yes | No | No | No | No | No |
| Update schools | Yes | Yes | No | No | No | No |
| Archive/delete schools | Yes | No | No | No | No | No |
| Invite school users | Yes | Yes | No | No | No | No |
| Manage school access | Yes | Yes | No | No | No | No |
| Assign teacher classes/batches | Yes | Yes | No | No | No | No |
| View batches | Yes | Yes | Assigned | No | Assigned | No |
| Add/edit batch in frontend | Yes | Yes | No | No | No | No |
| Submit nominations | No | No | No | No | Assigned | No |
| Approve and enroll | Yes | Yes | No | No | Assigned | No |
| Complete sessions | Yes | Yes | Assigned | No | No | No |
| Record attendance | Yes | Yes | Assigned | No | No | No |
| View student progress | Yes | Yes | Assigned | No | Assigned | No |

## Current data model

- profiles
- platform_roles
- schools
- school_memberships
- academic_periods
- school_classes
- teacher_class_assignments
- courses
- projects
- batches
- batch_teachers
- batch_trainers
- batch_projects
- student_nominations
- students
- batch_enrollments
- sessions
- session_trainers
- attendance_records
- student_project_progress
- trainer_notes
- alerts
- audit_events

School hierarchy:

~~~text
School
|-- School memberships and representatives
|-- Academic periods
|-- Classes and teacher-class assignments
|-- Batches
|   |-- Course and projects
|   |-- School teachers and Seedlore trainers
|   |-- Nominations and enrollments
|   |-- Sessions and attendance
|   +-- Student project progress
+-- Aggregated dashboard
~~~

A teacher can technically hold memberships in multiple schools. The current Admin assignment interface supports adding another school membership.

## Security rules

Security is enforced in PostgreSQL, not only through React navigation.

Implemented controls:

- Supabase Auth
- Separate platform roles and school memberships
- RLS enabled and forced on exposed tables
- No anonymous application-table access
- School-bound policies
- Teacher class/batch authorization
- Trainer batch authorization
- Sensitive student restrictions
- Transactional batch capacity
- Cross-school relationship triggers
- Immutable audit events
- Checked security-definer RPCs
- No browser service-role key

Core rule:

> Role determines what a person may do. School membership and class/batch assignment determine where they may do it.

## Demo scale

- Two schools
- Classes 6 through 12 per school
- Eight active batches
- Five planning batches
- Maximum 25 students per batch
- Five enrolled students per active batch
- Sixteen sessions per active batch
- First five sessions completed
- Six course projects
- Demo alerts and trainer notes

## Important files

- PROJECT_BRIEF.md - this source of truth
- README.md - setup and deployment
- SEEDLORE_SUPABASE_SETUP.sql - schema, security and seed data
- scripts/provision-demo-users.mjs - trusted demo Auth provisioning
- src/App.jsx - authentication and routing
- src/context/AuthContext.jsx - session, role and school context
- src/components/AppShell.jsx - navigation shell
- src/components/AccessAssignmentModal.jsx - school/class/batch assignment
- src/components/SchoolEditorModal.jsx - school create/edit onboarding
- src/components/BatchEditorModal.jsx - batch create/edit and assignments
- src/components/InviteSchoolUserModal.jsx - invitation frontend
- supabase/functions/invite-school-user/index.ts - trusted invitation function
- SEEDLORE_INCREMENTAL_UPDATE_20260714.sql - existing-project policy/RPC update
- src/pages/DashboardPage.jsx - live dashboard
- src/pages/ResourcePages.jsx - operational pages
- src/lib/supabase.js - Supabase browser client
- src/styles - component and page styles
- .env.example - environment template

## Local commands

~~~powershell
npm install
npm run dev
npm run build
npm run preview
~~~

Development URL: http://localhost:5173

The latest production build passes.

## Implemented features 1-7 (14 July 2026)

The former TODO bucket below is now implemented. Database changes live in
SEEDLORE_FEATURES_1_TO_7_UPDATE_20260714.sql; the trainer identity workflow also
requires the manage-trainer Edge Function.

### 1. Assign trainers to schools

Admin should be able to associate one or more trainers with a particular school before
those trainers are assigned to batches.

Implemented:

- Add a `trainer_school_assignments` join table with `trainer_id`, `school_id`, status,
  assignment dates and `assigned_by`.
- Admin and Super Admin may create/update school assignments.
- A trainer may be assigned to multiple schools.
- Batch trainer selection should show only trainers actively assigned to that school.
- School assignment grants school/programme visibility but not automatic permission to
  edit every batch; `batch_trainers` remains the delivery authorization boundary.
- Add cross-school triggers, RLS policies and audit events.

### 2. Dedicated trainer management

Super Admin should be able to add, edit, deactivate/archive and, where safe, delete
trainers from a dedicated Trainer administration page.

Implemented:

- Add a `trainers` table referencing `profiles.id`; do not duplicate Auth identity or
  credentials in the trainer table.
- Store trainer-specific fields such as trainer code, employment/engagement status,
  expertise, qualifications, availability, joining date and notes.
- Keep `platform_roles.role = 'seedlore_trainer'` as the authorization role.
- Creating a trainer should create/invite the Auth user, profile, trainer record and
  platform role through a trusted Edge Function or checked RPC.
- Prefer deactivate/archive over hard delete when the trainer has batches, sessions,
  attendance records, notes or other history.
- Only Super Admin may create/delete/deactivate trainer records; whether Admin may edit
  non-security trainer details remains a product decision.

### 3. Certificate completion and receipt tracking

Track which enrolled student completed the programme, became eligible for a certificate,
had a certificate issued and actually received it.

Implemented:

- Add a `student_certificates` table linked to `batch_enrollments`, with one certificate
  record per enrollment/programme.
- Suggested fields: eligibility status/date, completion date, certificate number,
  issued date, issued by, delivery method, received date, received confirmation, notes,
  file URL and audit timestamps.
- Define certificate eligibility from programme completion, attendance threshold and
  required project completion rather than using a manual checkbox alone.
- Trainer may recommend/mark completion; Admin/Super Admin should issue certificates;
  Teacher and Management may view school-authorized certificate status.
- Add dashboard counts for eligible, pending issue, issued and received.
- Preserve historical certificate records even if a student or batch is later archived.

### 4. Trainer-maintained student strengths and development areas

An assigned trainer should be able to update a student's strengths and areas needing
development. The assigned Teacher and School Management should be able to view them.

Implemented:

- Add an append-friendly `student_development_notes` or `student_assessments` table linked
  to enrollment, batch, optional session and author trainer.
- Store strengths, development areas, recommendation, observation date and visibility.
- Do not overwrite the original nomination assessment; preserve changes over time.
- Only an assigned trainer may create/update their assessment entries.
- Assigned teachers and the student's School Management may read school-visible entries.
- Committee Viewer must not receive individual assessment access.
- Admin/Super Admin retain oversight; every change should be audited.
- Decide whether teachers may comment/respond and whether sensitive trainer-only notes
  require a separate visibility level.

## Additional features delivered

5. **Action centre and notifications** - one place for pending consent, attendance risks,
   overdue progress updates, unassigned sessions and certificates awaiting issue.
6. **Current-filter dashboard PDF** - Download PDF opens the browser print dialog with
   an A4 portrait report using the active dashboard filters. Choose Save as PDF.
7. **Trainer calendar and conflict checks** - calendar view plus warnings when a trainer
   is assigned to overlapping sessions.

Keep this shortlist intentionally limited. Avoid adding chat, payments, a full LMS,
parent portals or complex messaging until the core school operations are proven.

## Remaining work in priority order

### 1. Supabase deployment of the completed milestone

For an existing project, run SEEDLORE_INCREMENTAL_UPDATE_20260714.sql and then
SEEDLORE_FEATURES_1_TO_7_UPDATE_20260714.sql. Deploy both invite-school-user and
manage-trainer Edge Functions.

The invitation workflow now securely creates/invites Auth users, creates or updates profiles, and assigns the initial school membership. Teacher class and batch scope is completed through Manage school access.

### 2. Remaining authorized CRUD

Add create/edit/archive workflows for:

- Additional academic periods, class sections and grade changes
- Courses and projects
- Sessions and rescheduling
- Project progress
- Trainer notes and alert resolution
- Membership suspension/deactivation

### 3. Automated tests

Cover:

- School A versus School B isolation
- Unassigned teacher nomination denial
- Unassigned trainer denial
- Management/Committee student-data denial
- Concurrent capacity enforcement
- Admin versus Super Admin permissions
- Teacher role changes releasing class capacity
- Multiple-school membership behavior

### 4. Production readiness

- Replace demo passwords and email domains
- Remove production demo-role selector
- Enable MFA for Admin and Super Admin
- Configure Auth site and redirect URLs
- Review Security Advisor
- Add monitoring/error reporting
- Upgrade Supabase when non-pausing production and managed backups are needed

## Decisions requiring confirmation

- Whether student Number means phone/contact or school roll/admission number
- Whether School Management may invite teachers
- Final nomination-approval ownership
- Whether project tracking later supports teams
- Which individual student details Management may see
- Delete versus archive behavior by entity
- Ordinary multi-school teacher policy
- Whether all batches should remain automatically selected when an Admin selects a teacher class
- Admin assigns trainers to schools; only Super Admin edits trainer profiles.
- Trainer removal archives records with history and deletes unused trainer records.
- Certificate eligibility thresholds, issuer responsibility and proof-of-receipt method
- Whether teachers may comment on trainer assessments and which notes Management may view

## Handoff instructions

Read this document, README.md and relevant existing source files before making changes. Continue from the current React/Supabase implementation; do not recreate it.

Preserve these rules:

1. RLS is the real authorization boundary.
2. Admin and Super Admin are global and need no school membership.
3. School users require an active school membership.
4. Teachers require active class and batch assignments before nomination access.
5. Committee Viewer remains read-only.
6. Sensitive student data stays off general dashboards.
7. Secret/service-role keys never belong in browser code.
8. New workflows must pass the production build before handoff.

