# Seedlore Schools Portal

Supabase-backed React portal for Seedlore school programme operations.

## Included

- Supabase email/password authentication with persistent sessions
- Role-aware navigation for Super Admin, Admin, Trainer, School Management, Teacher and Committee Viewer
- Global All schools context for Admin and Super Admin
- Live school progress dashboard powered by the school_dashboard RPC
- Super Admin school creation with initial academic period and classes
- Admin/Super Admin school editing
- Super Admin school archive/delete controls
- Secure school-user invitation through a Supabase Edge Function
- School membership plus teacher class/batch assignment
- Admin/Super Admin batch creation and editing with teacher, trainer and project assignments
- Super Admin batch archive/delete controls
- Teacher nomination and checked approval/enrollment
- Session completion and trainer/admin attendance recording
- Authorized student and project-progress view
- Role-appropriate search, status, assignment, grade/batch and date filters across operational pages
- Responsive desktop, tablet and mobile layout

## Local setup

1. Create the local environment file:

~~~powershell
Copy-Item .env.example .env.local
~~~

2. From Supabase Project Settings > API Keys, copy the Publishable key or legacy anon key.

3. Put it in .env.local:

~~~text
VITE_SUPABASE_URL=https://uqidwotiiapdxhoqeldc.supabase.co
VITE_SUPABASE_ANON_KEY=your-publishable-key
~~~

4. Start the portal:

~~~powershell
npm run dev
~~~

Open http://localhost:5173.

## Existing Supabase project update

If SEEDLORE_SUPABASE_SETUP.sql was already run before 14 July 2026, run this file once in the Supabase SQL Editor:

~~~text
SEEDLORE_INCREMENTAL_UPDATE_20260714.sql
~~~

It:

- restricts school creation to Super Admin;
- keeps school updates available to Admin and Super Admin;
- keeps school deletion restricted to Super Admin;
- installs the atomic create_school_with_classes RPC.

Fresh projects can run the latest complete SEEDLORE_SUPABASE_SETUP.sql instead.

If an earlier copy of the incremental file was already run, rerun the latest copy once.
It is idempotent and now also installs the academic-period dashboard-filter policy and
the selective private-helper permissions required by RLS.

Then run SEEDLORE_FEATURES_1_TO_7_UPDATE_20260714.sql once. It adds trainer
administration and school assignment, certificate tracking, student development
observations, the action centre, restricted student-outcome reporting and calendar
conflict support.

## Deploy the secure invitation functions

The invitation and trainer-management buttons require the included Edge Functions:

~~~text
supabase/functions/invite-school-user/index.ts
supabase/functions/invite-portal-user/index.ts
supabase/functions/manage-trainer/index.ts
supabase/functions/manage-password-access/index.ts
~~~

Using the Supabase CLI:

~~~powershell
supabase login
supabase link --project-ref uqidwotiiapdxhoqeldc
supabase functions deploy invite-school-user
supabase functions deploy invite-portal-user
supabase functions deploy manage-trainer
supabase functions deploy manage-password-access
~~~

The hosted Edge Function receives SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY from Supabase. Never put that service-role key in .env.local or any VITE variable.

After deployment, Admin and Super Admin can invite school users. Super Admin can create
and maintain trainer identities; Admin and Super Admin can assign trainers to schools.

The unified invitation and exceptional-password workflows require these migrations:

~~~text
supabase/migrations/202608070002_portal_invitation_roles.sql
supabase/migrations/202608080003_exception_password_access.sql
~~~

## Email OTP sign-in

The login page uses invited-user email OTP by default.
In Supabase Authentication -> Email Templates -> Magic Link, include the token variable
{{ .Token }} so the email contains the code that the portal verifies. Keep automatic
user creation disabled in the application; only users invited by Super Admin may request
a working OTP. Configure custom SMTP before production. Super Admin may exceptionally
enable password login for an active School Teacher or Seedlore Trainer from People &
access. A generated temporary password must be replaced on first login.

The Dashboard Download PDF button uses the browser print dialog. Select Save as PDF to
export exactly the current school and filter selection.


Before production:

- replace demo emails with real addresses;
- reset the shared password;
- remove the demo-role selector from src/App.jsx;
- enable MFA for platform administrators;
- configure the deployed frontend URL in Supabase Authentication URL Configuration.

## Scripts

- npm run dev - local development server
- npm run build - production bundle in dist
- npm run preview - preview the production bundle
- npm run provision:demo-users - trusted demo Auth provisioning

## Deployment

For Vercel/Netlify:

- build command: npm run build
- output directory: dist
- variables: VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY and VITE_APP_URL

`VITE_APP_URL` must be the public HTTPS portal address. Invitation emails always use
this address, including when an administrator sends an invitation from local development.
Add the same origin (or the generated `?invitation=welcome` callback URL) to Supabase
Authentication -> URL Configuration -> Redirect URLs.

Hash routes are used, so no host rewrite is required.

