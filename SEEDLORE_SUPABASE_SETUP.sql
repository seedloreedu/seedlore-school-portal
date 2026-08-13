/*
  Seedlore Schools Portal - complete Supabase database setup
  Target: Seedlore-schools-portal (uqidwotiiapdxhoqeldc)

  Run this file once in the Supabase SQL Editor on a fresh project.
  It creates the application schema, constraints, transactional workflows,
  row-level-security policies, dashboard RPCs, audit trail and demo data.

  Important account-provisioning rule:
  This script deliberately does not insert rows directly into auth.users.
  Demo profiles are seeded by email and are automatically linked when an Auth
  user with the same email is created/invited through Supabase Auth Admin.
  See public.demo_account_manifest after running the script.
*/

begin;

create extension if not exists pgcrypto;
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Enumerations
-- ---------------------------------------------------------------------------

do $$ begin
  create type public.app_role as enum (
    'seedlore_super_admin', 'seedlore_admin', 'seedlore_trainer',
    'school_management', 'school_teacher', 'committee_viewer'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.account_status as enum ('invited', 'active', 'suspended', 'inactive');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.school_status as enum (
    'identified', 'discussion_in_progress', 'agreement_confirmed', 'account_setup',
    'representatives_invited', 'classes_and_teachers_configured', 'batches_planned',
    'nominations_open', 'program_active', 'program_completed', 'renewal_planning', 'inactive'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.batch_status as enum (
    'planning', 'nominations_open', 'selection_in_progress', 'ready_to_start',
    'active', 'paused', 'completed', 'cancelled'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.nomination_status as enum (
    'draft', 'submitted', 'under_review', 'consent_pending', 'approved',
    'waitlisted', 'declined', 'enrolled', 'withdrawn'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.consent_status as enum ('not_required', 'pending', 'received', 'declined');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.enrollment_status as enum ('active', 'completed', 'withdrawn', 'removed');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.session_status as enum ('planned', 'completed', 'rescheduled', 'cancelled');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.attendance_status as enum ('present', 'absent', 'late', 'excused');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.project_progress_status as enum (
    'not_started', 'in_progress', 'submitted', 'needs_improvement', 'completed'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.note_visibility as enum ('seedlore_only', 'school_staff', 'dashboard');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.alert_severity as enum ('info', 'warning', 'critical');
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------------
-- Identity, tenants and catalog tables
-- ---------------------------------------------------------------------------

create table if not exists public.profiles (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique references auth.users(id) on delete set null,
  email text not null,
  full_name text not null check (length(trim(full_name)) between 2 and 120),
  phone_number text,
  status public.account_status not null default 'invited',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deactivated_at timestamptz,
  constraint profiles_email_normalized check (email = lower(trim(email))),
  constraint profiles_email_unique unique (email),
  constraint profiles_deactivation_consistent check (
    (status in ('suspended', 'inactive')) or deactivated_at is null
  )
);

create table if not exists public.platform_roles (
  profile_id uuid not null references public.profiles(id) on delete cascade,
  role public.app_role not null,
  assigned_by uuid references public.profiles(id) on delete set null,
  assigned_at timestamptz not null default now(),
  primary key (profile_id, role),
  constraint platform_role_is_seedlore check (
    role in ('seedlore_super_admin', 'seedlore_admin', 'seedlore_trainer')
  )
);

create table if not exists public.schools (
  id uuid primary key default gen_random_uuid(),
  school_code text not null unique check (school_code ~ '^[A-Z0-9_-]{2,24}$'),
  name text not null check (length(trim(name)) between 2 and 160),
  campus_location text not null,
  primary_contact_name text,
  primary_contact_phone text,
  primary_contact_email text,
  academic_year_label text not null,
  status public.school_status not null default 'identified',
  expected_student_capacity integer not null default 0 check (expected_student_capacity >= 0),
  operational_start_date date,
  coordinator_profile_id uuid references public.profiles(id) on delete set null,
  seedlore_primary_contact_name text,
  seedlore_primary_contact_phone text,
  seedlore_primary_contact_email text,
  seedlore_additional_contacts jsonb not null default '[]'::jsonb check (jsonb_typeof(seedlore_additional_contacts) = 'array'),
  onboarding_notes text,
  is_active boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz
);

create table if not exists public.school_memberships (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete restrict,
  profile_id uuid not null references public.profiles(id) on delete restrict,
  role public.app_role not null,
  status public.account_status not null default 'invited',
  invited_by uuid references public.profiles(id) on delete set null,
  invited_at timestamptz not null default now(),
  activated_at timestamptz,
  ended_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint membership_role_is_school_scoped check (
    role in ('school_management', 'school_teacher', 'committee_viewer')
  ),
  constraint school_memberships_unique unique (school_id, profile_id, role)
);

create table if not exists public.academic_periods (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete restrict,
  academic_year text not null,
  term_name text not null default 'Full Year',
  starts_on date not null,
  ends_on date not null,
  is_current boolean not null default false,
  created_at timestamptz not null default now(),
  constraint academic_period_dates check (ends_on >= starts_on),
  constraint academic_period_unique unique (school_id, academic_year, term_name)
);

create table if not exists public.school_classes (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete restrict,
  academic_period_id uuid not null references public.academic_periods(id) on delete restrict,
  grade smallint not null check (grade between 6 and 12),
  section text not null default 'A' check (length(trim(section)) between 1 and 12),
  display_name text generated always as ('Class ' || grade::text || ' - ' || section) stored,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint school_class_unique unique (school_id, academic_period_id, grade, section)
);

create table if not exists public.teacher_class_assignments (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete restrict,
  class_id uuid not null references public.school_classes(id) on delete restrict,
  teacher_membership_id uuid not null references public.school_memberships(id) on delete restrict,
  is_primary boolean not null default false,
  assigned_by uuid references public.profiles(id) on delete set null,
  assigned_at timestamptz not null default now(),
  ended_at timestamptz,
  constraint teacher_class_assignment_unique unique (class_id, teacher_membership_id)
);

create table if not exists public.courses (
  id uuid primary key default gen_random_uuid(),
  course_code text not null unique,
  name text not null unique,
  description text,
  is_active boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete restrict,
  project_code text not null,
  name text not null,
  description text,
  sequence_number smallint not null check (sequence_number > 0),
  is_required boolean not null default true,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint course_project_code_unique unique (course_id, project_code),
  constraint course_project_sequence_unique unique (course_id, sequence_number)
);

-- ---------------------------------------------------------------------------
-- Batch planning and assignment tables
-- ---------------------------------------------------------------------------

create table if not exists public.batches (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete restrict,
  class_id uuid not null references public.school_classes(id) on delete restrict,
  academic_period_id uuid not null references public.academic_periods(id) on delete restrict,
  course_id uuid not null references public.courses(id) on delete restrict,
  batch_code text not null,
  name text not null,
  max_capacity smallint not null default 25 check (max_capacity between 1 and 25),
  nomination_opens_on date,
  nomination_closes_on date,
  starts_on date,
  ends_on date,
  schedule_day smallint check (schedule_day between 0 and 6),
  schedule_start_time time,
  schedule_end_time time,
  timezone text not null default 'Asia/Kolkata',
  planned_session_count smallint not null check (planned_session_count > 0),
  planned_hours numeric(6,2) not null check (planned_hours > 0),
  status public.batch_status not null default 'planning',
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz,
  constraint school_batch_code_unique unique (school_id, batch_code),
  constraint batch_nomination_dates check (
    nomination_closes_on is null or nomination_opens_on is null or nomination_closes_on >= nomination_opens_on
  ),
  constraint batch_program_dates check (ends_on is null or starts_on is null or ends_on >= starts_on),
  constraint batch_schedule_times check (
    (schedule_start_time is null and schedule_end_time is null)
    or (schedule_start_time is not null and schedule_end_time is not null and schedule_end_time > schedule_start_time)
  )
);

create table if not exists public.batch_teachers (
  batch_id uuid not null references public.batches(id) on delete cascade,
  school_id uuid not null references public.schools(id) on delete restrict,
  teacher_membership_id uuid not null references public.school_memberships(id) on delete restrict,
  assigned_by uuid references public.profiles(id) on delete set null,
  assigned_at timestamptz not null default now(),
  primary key (batch_id, teacher_membership_id)
);

create table if not exists public.batch_trainers (
  batch_id uuid not null references public.batches(id) on delete cascade,
  school_id uuid not null references public.schools(id) on delete restrict,
  trainer_profile_id uuid not null references public.profiles(id) on delete restrict,
  is_lead boolean not null default false,
  assigned_by uuid references public.profiles(id) on delete set null,
  assigned_at timestamptz not null default now(),
  primary key (batch_id, trainer_profile_id)
);

create table if not exists public.batch_projects (
  batch_id uuid not null references public.batches(id) on delete cascade,
  school_id uuid not null references public.schools(id) on delete restrict,
  project_id uuid not null references public.projects(id) on delete restrict,
  due_on date,
  is_required boolean not null default true,
  assigned_at timestamptz not null default now(),
  primary key (batch_id, project_id)
);

-- ---------------------------------------------------------------------------
-- Nomination, student and enrollment tables
-- ---------------------------------------------------------------------------

create table if not exists public.student_nominations (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete restrict,
  class_id uuid not null references public.school_classes(id) on delete restrict,
  batch_id uuid not null references public.batches(id) on delete restrict,
  student_name text not null check (length(trim(student_name)) between 2 and 120),
  phone_number text not null check (length(regexp_replace(phone_number, '[^0-9+]', '', 'g')) between 10 and 15),
  class_teacher_name text,
  strengths text,
  areas_for_development text,
  special_notes text,
  status public.nomination_status not null default 'draft',
  consent_status public.consent_status not null default 'pending',
  nominated_by_membership_id uuid not null references public.school_memberships(id) on delete restrict,
  submitted_at timestamptz,
  reviewed_by_profile_id uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  decision_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz,
  constraint nomination_phone_per_batch_unique unique (batch_id, phone_number),
  constraint nomination_submission_consistent check (status = 'draft' or submitted_at is not null),
  constraint nomination_review_consistent check (
    status not in ('approved', 'waitlisted', 'declined', 'enrolled')
    or (reviewed_by_profile_id is not null and reviewed_at is not null)
  )
);

create table if not exists public.students (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete restrict,
  class_id uuid not null references public.school_classes(id) on delete restrict,
  source_nomination_id uuid unique references public.student_nominations(id) on delete restrict,
  student_name text not null check (length(trim(student_name)) between 2 and 120),
  phone_number text not null check (length(regexp_replace(phone_number, '[^0-9+]', '', 'g')) between 10 and 15),
  class_teacher_name text,
  strengths text,
  areas_for_development text,
  special_notes text,
  is_active boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz,
  constraint student_phone_per_school_unique unique (school_id, phone_number)
);

create table if not exists public.batch_enrollments (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete restrict,
  batch_id uuid not null references public.batches(id) on delete restrict,
  student_id uuid not null references public.students(id) on delete restrict,
  nomination_id uuid unique references public.student_nominations(id) on delete restrict,
  status public.enrollment_status not null default 'active',
  enrolled_by uuid not null references public.profiles(id) on delete restrict,
  enrolled_at timestamptz not null default now(),
  ended_at timestamptz,
  end_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint student_batch_enrollment_unique unique (batch_id, student_id),
  constraint enrollment_end_consistent check (
    status = 'active' or (ended_at is not null and nullif(trim(end_reason), '') is not null)
  )
);

-- ---------------------------------------------------------------------------
-- Delivery, attendance, progress, notes and alerts
-- ---------------------------------------------------------------------------

create table if not exists public.sessions (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete restrict,
  batch_id uuid not null references public.batches(id) on delete restrict,
  session_number smallint not null check (session_number > 0),
  topic text not null,
  intended_outcome text,
  planned_starts_at timestamptz not null,
  planned_duration_minutes smallint not null check (planned_duration_minutes between 15 and 480),
  actual_starts_at timestamptz,
  actual_duration_minutes smallint check (actual_duration_minutes between 1 and 600),
  status public.session_status not null default 'planned',
  cancellation_or_reschedule_reason text,
  delivered_outcome text,
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint batch_session_number_unique unique (batch_id, session_number),
  constraint completed_session_actuals check (
    status <> 'completed' or (actual_starts_at is not null and actual_duration_minutes is not null)
  ),
  constraint changed_session_reason check (
    status not in ('rescheduled', 'cancelled') or nullif(trim(cancellation_or_reschedule_reason), '') is not null
  )
);

create table if not exists public.session_trainers (
  session_id uuid not null references public.sessions(id) on delete cascade,
  school_id uuid not null references public.schools(id) on delete restrict,
  trainer_profile_id uuid not null references public.profiles(id) on delete restrict,
  primary key (session_id, trainer_profile_id)
);

create table if not exists public.attendance_records (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete restrict,
  session_id uuid not null references public.sessions(id) on delete restrict,
  enrollment_id uuid not null references public.batch_enrollments(id) on delete restrict,
  status public.attendance_status not null,
  participation_rating smallint check (participation_rating between 1 and 5),
  activity_completed boolean,
  recorded_by uuid not null references public.profiles(id) on delete restrict,
  recorded_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint attendance_once_per_session unique (session_id, enrollment_id)
);

create table if not exists public.student_project_progress (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete restrict,
  enrollment_id uuid not null references public.batch_enrollments(id) on delete restrict,
  project_id uuid not null references public.projects(id) on delete restrict,
  status public.project_progress_status not null default 'not_started',
  evidence_summary text,
  trainer_feedback text,
  completed_at timestamptz,
  updated_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint enrollment_project_unique unique (enrollment_id, project_id),
  constraint project_completion_consistent check (status <> 'completed' or completed_at is not null)
);

create table if not exists public.trainer_notes (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete restrict,
  batch_id uuid not null references public.batches(id) on delete restrict,
  session_id uuid references public.sessions(id) on delete set null,
  author_profile_id uuid not null references public.profiles(id) on delete restrict,
  title text not null,
  note text not null,
  visibility public.note_visibility not null default 'school_staff',
  requires_school_action boolean not null default false,
  resolved_at timestamptz,
  resolved_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz
);

create table if not exists public.alerts (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  batch_id uuid references public.batches(id) on delete cascade,
  alert_type text not null,
  severity public.alert_severity not null default 'info',
  title text not null,
  message text not null,
  action_url text,
  visible_on_dashboard boolean not null default true,
  resolved_at timestamptz,
  resolved_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint active_alert_dedup unique nulls not distinct (school_id, batch_id, alert_type, resolved_at)
);

create table if not exists public.audit_events (
  id bigint generated always as identity primary key,
  school_id uuid references public.schools(id) on delete set null,
  actor_profile_id uuid references public.profiles(id) on delete set null,
  actor_auth_user_id uuid,
  action text not null,
  table_name text not null,
  record_id text,
  old_data jsonb,
  new_data jsonb,
  occurred_at timestamptz not null default now(),
  transaction_id bigint not null default txid_current()
);

-- Useful indexes, including RLS lookup paths.
create index if not exists idx_profiles_auth_user on public.profiles(auth_user_id) where auth_user_id is not null;
create index if not exists idx_memberships_profile_school on public.school_memberships(profile_id, school_id, role, status);
create index if not exists idx_classes_school_period on public.school_classes(school_id, academic_period_id);
create index if not exists idx_teacher_class_membership on public.teacher_class_assignments(teacher_membership_id, class_id) where ended_at is null;
create index if not exists idx_batches_school_status on public.batches(school_id, status);
create index if not exists idx_batch_teachers_membership on public.batch_teachers(teacher_membership_id, batch_id);
create index if not exists idx_batch_trainers_profile on public.batch_trainers(trainer_profile_id, batch_id);
create index if not exists idx_nominations_school_status on public.student_nominations(school_id, status);
create index if not exists idx_enrollments_batch_status on public.batch_enrollments(batch_id, status);
create index if not exists idx_enrollments_student on public.batch_enrollments(student_id);
create index if not exists idx_sessions_batch_status on public.sessions(batch_id, status, planned_starts_at);
create index if not exists idx_attendance_enrollment on public.attendance_records(enrollment_id, status);
create index if not exists idx_progress_enrollment_status on public.student_project_progress(enrollment_id, status);
create index if not exists idx_alerts_school_active on public.alerts(school_id, visible_on_dashboard) where resolved_at is null;
create index if not exists idx_audit_school_time on public.audit_events(school_id, occurred_at desc);

commit;

begin;

-- Identity and RLS helpers live outside the exposed public schema.
create or replace function private.current_profile_id()
returns uuid language sql stable security definer set search_path = '' as $$
  select p.id from public.profiles p
  where p.auth_user_id = (select auth.uid()) and p.status = 'active' limit 1
$$;

create or replace function private.has_platform_role(p_roles public.app_role[])
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.platform_roles pr join public.profiles p on p.id = pr.profile_id
    where pr.profile_id = private.current_profile_id() and pr.role = any(p_roles) and p.status = 'active'
  )
$$;

create or replace function private.has_school_role(p_school_id uuid, p_roles public.app_role[])
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.school_memberships sm
    where sm.profile_id = private.current_profile_id() and sm.school_id = p_school_id
      and sm.role = any(p_roles) and sm.status = 'active' and sm.ended_at is null
  )
$$;

create or replace function private.is_assigned_teacher_for_class(p_class_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.teacher_class_assignments tca
    join public.school_memberships sm on sm.id = tca.teacher_membership_id
    where tca.class_id = p_class_id and tca.ended_at is null
      and sm.profile_id = private.current_profile_id() and sm.role = 'school_teacher'
      and sm.status = 'active' and sm.ended_at is null
  )
$$;

create or replace function private.is_assigned_teacher_for_batch(p_batch_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.batch_teachers bt
    join public.school_memberships sm on sm.id = bt.teacher_membership_id
    where bt.batch_id = p_batch_id and sm.profile_id = private.current_profile_id()
      and sm.role = 'school_teacher' and sm.status = 'active' and sm.ended_at is null
  )
$$;

create or replace function private.is_assigned_trainer_for_batch(p_batch_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.batch_trainers bt join public.platform_roles pr
      on pr.profile_id = bt.trainer_profile_id and pr.role = 'seedlore_trainer'
    where bt.batch_id = p_batch_id and bt.trainer_profile_id = private.current_profile_id()
  )
$$;

create or replace function private.can_access_school_dashboard(p_school_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
    or private.has_school_role(p_school_id, array['school_management','school_teacher','committee_viewer']::public.app_role[])
    or exists (select 1 from public.batch_trainers bt where bt.school_id = p_school_id
      and bt.trainer_profile_id = private.current_profile_id())
$$;

create or replace function private.can_operate_batch(p_batch_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
    or private.is_assigned_teacher_for_batch(p_batch_id)
    or private.is_assigned_trainer_for_batch(p_batch_id)
$$;

revoke all on all functions in schema private from public, anon, authenticated;

-- Auth users are created through Supabase Admin; matching email links safely.
create or replace function private.link_auth_user_to_profile()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set auth_user_id = new.id,
    status = case when status = 'invited' then 'active'::public.account_status else status end,
    updated_at = now()
  where email = lower(new.email) and (auth_user_id is null or auth_user_id = new.id);
  return new;
end;
$$;
drop trigger if exists seedlore_link_auth_user on auth.users;
create trigger seedlore_link_auth_user after insert or update of email on auth.users
for each row execute function private.link_auth_user_to_profile();

create or replace function private.touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end;
$$;

commit;

begin;

-- Cross-tenant and business-rule validation.
create or replace function private.validate_teacher_class_assignment()
returns trigger language plpgsql set search_path = '' as $$
declare v_class_school uuid; v_member_school uuid; v_role public.app_role; v_status public.account_status; v_count integer;
begin
  select school_id into v_class_school from public.school_classes where id = new.class_id;
  select school_id, role, status into v_member_school, v_role, v_status
    from public.school_memberships where id = new.teacher_membership_id;
  if new.school_id <> v_class_school or new.school_id <> v_member_school then
    raise exception 'Teacher, class and assignment must belong to the same school';
  end if;
  if v_role <> 'school_teacher' or v_status not in ('active','invited') then
    raise exception 'Assignment requires an active or invited School Teacher membership';
  end if;
  if new.ended_at is null and not exists (
    select 1 from public.teacher_class_assignments
    where class_id = new.class_id
      and teacher_membership_id = new.teacher_membership_id
      and id <> new.id
  ) then
    select count(*) into v_count from public.teacher_class_assignments
      where class_id = new.class_id and ended_at is null and id <> new.id;
    if v_count >= 3 then raise exception 'A class may have at most three active teachers'; end if;
  end if;
  return new;
end;
$$;

create or replace function private.validate_batch()
returns trigger language plpgsql set search_path = '' as $$
declare v_school uuid; v_period uuid;
begin
  select school_id, academic_period_id into v_school, v_period from public.school_classes where id = new.class_id;
  if new.school_id <> v_school or new.academic_period_id <> v_period then
    raise exception 'Batch school, class and academic period do not match';
  end if;
  if not exists (select 1 from public.platform_roles where profile_id = new.created_by
    and role in ('seedlore_super_admin','seedlore_admin')) then
    raise exception 'Only Seedlore Super Admin/Admin profiles may create batches';
  end if;
  return new;
end;
$$;

create or replace function private.validate_batch_teacher()
returns trigger language plpgsql set search_path = '' as $$
declare v_school uuid; v_class uuid; v_member_school uuid;
begin
  select school_id, class_id into v_school, v_class from public.batches where id = new.batch_id;
  select school_id into v_member_school from public.school_memberships
    where id = new.teacher_membership_id and role = 'school_teacher' and status in ('active','invited');
  if v_member_school is null or new.school_id <> v_school or new.school_id <> v_member_school then
    raise exception 'Batch teacher must be a School Teacher in the batch school';
  end if;
  if not exists (select 1 from public.teacher_class_assignments where class_id = v_class
    and teacher_membership_id = new.teacher_membership_id and ended_at is null) then
    raise exception 'Batch teacher must first be assigned to the batch class';
  end if;
  return new;
end;
$$;

create or replace function private.validate_batch_trainer()
returns trigger language plpgsql set search_path = '' as $$
declare v_school uuid;
begin
  select school_id into v_school from public.batches where id = new.batch_id;
  if new.school_id <> v_school then raise exception 'Trainer assignment school must match batch school'; end if;
  if not exists (select 1 from public.platform_roles where profile_id = new.trainer_profile_id
    and role = 'seedlore_trainer') then raise exception 'Assigned profile is not a Seedlore Trainer'; end if;
  return new;
end;
$$;

create or replace function private.validate_batch_project()
returns trigger language plpgsql set search_path = '' as $$
declare v_school uuid; v_course uuid; v_project_course uuid;
begin
  select school_id, course_id into v_school, v_course from public.batches where id = new.batch_id;
  select course_id into v_project_course from public.projects where id = new.project_id;
  if new.school_id <> v_school or v_project_course <> v_course then
    raise exception 'Batch project must belong to the batch course and school';
  end if;
  return new;
end;
$$;

create or replace function private.validate_nomination()
returns trigger language plpgsql set search_path = '' as $$
declare v_school uuid; v_class uuid; v_member_school uuid;
begin
  select school_id, class_id into v_school, v_class from public.batches where id = new.batch_id;
  select school_id into v_member_school from public.school_memberships where id = new.nominated_by_membership_id
    and role = 'school_teacher' and status = 'active' and ended_at is null;
  if v_member_school is null or new.school_id <> v_school or new.school_id <> v_member_school or new.class_id <> v_class then
    raise exception 'Nomination school, class, batch and nominating teacher do not match';
  end if;
  if not exists (select 1 from public.batch_teachers where batch_id = new.batch_id
    and teacher_membership_id = new.nominated_by_membership_id) then
    raise exception 'Only a teacher assigned to the batch may nominate a student';
  end if;
  if new.status = 'submitted' and new.submitted_at is null then new.submitted_at := now(); end if;
  if new.status = 'enrolled' and not exists (
    select 1 from public.batch_enrollments where nomination_id = new.id and status = 'active'
  ) then raise exception 'Use approve_and_enroll_nomination to create an enrolled nomination'; end if;
  return new;
end;
$$;

create or replace function private.validate_student()
returns trigger language plpgsql set search_path = '' as $$
declare v_class_school uuid; v_nom_school uuid; v_nom_class uuid;
begin
  select school_id into v_class_school from public.school_classes where id = new.class_id;
  if new.school_id <> v_class_school then raise exception 'Student class must belong to student school'; end if;
  if new.source_nomination_id is not null then
    select school_id, class_id into v_nom_school, v_nom_class from public.student_nominations where id = new.source_nomination_id;
    if new.school_id <> v_nom_school or new.class_id <> v_nom_class then
      raise exception 'Student must retain nomination school and class';
    end if;
  end if;
  return new;
end;
$$;

create or replace function private.enforce_enrollment_capacity()
returns trigger language plpgsql set search_path = '' as $$
declare v_batch public.batches%rowtype; v_student_school uuid; v_student_class uuid; v_count integer;
begin
  select * into v_batch from public.batches where id = new.batch_id for update;
  if not found then raise exception 'Batch does not exist'; end if;
  select school_id, class_id into v_student_school, v_student_class from public.students where id = new.student_id;
  if new.school_id <> v_batch.school_id or new.school_id <> v_student_school or v_student_class <> v_batch.class_id then
    raise exception 'Enrollment school/class must match the student and batch';
  end if;
  if new.status = 'active' and (tg_op = 'INSERT' or old.status <> 'active')
     and not exists (
       select 1 from public.batch_enrollments
       where batch_id = new.batch_id and student_id = new.student_id and id <> new.id
     ) then
    select count(*) into v_count from public.batch_enrollments where batch_id = new.batch_id and status = 'active'
      and (tg_op = 'INSERT' or id <> new.id);
    if v_count >= v_batch.max_capacity then raise exception 'Batch % is full (% seats)', v_batch.batch_code, v_batch.max_capacity; end if;
  end if;
  return new;
end;
$$;

create or replace function private.validate_session()
returns trigger language plpgsql set search_path = '' as $$
declare v_school uuid; v_planned smallint;
begin
  select school_id, planned_session_count into v_school, v_planned from public.batches where id = new.batch_id;
  if new.school_id <> v_school then raise exception 'Session school must match batch school'; end if;
  if new.session_number > v_planned then raise exception 'Session number exceeds batch plan'; end if;
  return new;
end;
$$;

create or replace function private.validate_attendance()
returns trigger language plpgsql set search_path = '' as $$
declare v_ss uuid; v_sb uuid; v_es uuid; v_eb uuid;
begin
  select school_id, batch_id into v_ss, v_sb from public.sessions where id = new.session_id;
  select school_id, batch_id into v_es, v_eb from public.batch_enrollments where id = new.enrollment_id and status = 'active';
  if v_eb is null or new.school_id <> v_ss or new.school_id <> v_es or v_sb <> v_eb then
    raise exception 'Attendance session and active enrollment must belong to same batch';
  end if;
  return new;
end;
$$;

create or replace function private.validate_project_progress()
returns trigger language plpgsql set search_path = '' as $$
declare v_school uuid; v_batch uuid;
begin
  select school_id, batch_id into v_school, v_batch from public.batch_enrollments where id = new.enrollment_id;
  if new.school_id <> v_school or not exists (select 1 from public.batch_projects
    where batch_id = v_batch and project_id = new.project_id) then
    raise exception 'Progress requires a project assigned to the enrollment batch';
  end if;
  return new;
end;
$$;

create or replace function private.validate_session_trainer()
returns trigger language plpgsql set search_path = '' as $$
declare v_school uuid; v_batch uuid;
begin
  select school_id, batch_id into v_school, v_batch from public.sessions where id = new.session_id;
  if new.school_id <> v_school or not exists (select 1 from public.batch_trainers
    where batch_id = v_batch and trainer_profile_id = new.trainer_profile_id) then
    raise exception 'Session trainer must be assigned to its batch';
  end if;
  return new;
end;
$$;

create or replace function private.validate_trainer_note()
returns trigger language plpgsql set search_path = '' as $$
declare v_school uuid;
begin
  select school_id into v_school from public.batches where id = new.batch_id;
  if new.school_id <> v_school then raise exception 'Trainer note school must match batch'; end if;
  if new.session_id is not null and not exists (select 1 from public.sessions where id = new.session_id and batch_id = new.batch_id) then
    raise exception 'Trainer note session must belong to its batch';
  end if;
  return new;
end;
$$;

commit;

begin;

-- Install validation and timestamp triggers.
drop trigger if exists validate_teacher_class_assignment on public.teacher_class_assignments;
create trigger validate_teacher_class_assignment before insert or update on public.teacher_class_assignments for each row execute function private.validate_teacher_class_assignment();
drop trigger if exists validate_batch on public.batches;
create trigger validate_batch before insert or update on public.batches for each row execute function private.validate_batch();
drop trigger if exists validate_batch_teacher on public.batch_teachers;
create trigger validate_batch_teacher before insert or update on public.batch_teachers for each row execute function private.validate_batch_teacher();
drop trigger if exists validate_batch_trainer on public.batch_trainers;
create trigger validate_batch_trainer before insert or update on public.batch_trainers for each row execute function private.validate_batch_trainer();
drop trigger if exists validate_batch_project on public.batch_projects;
create trigger validate_batch_project before insert or update on public.batch_projects for each row execute function private.validate_batch_project();
drop trigger if exists validate_nomination on public.student_nominations;
create trigger validate_nomination before insert or update on public.student_nominations for each row execute function private.validate_nomination();
drop trigger if exists validate_student on public.students;
create trigger validate_student before insert or update on public.students for each row execute function private.validate_student();
drop trigger if exists enforce_enrollment_capacity on public.batch_enrollments;
create trigger enforce_enrollment_capacity before insert or update of status, batch_id, student_id on public.batch_enrollments for each row execute function private.enforce_enrollment_capacity();
drop trigger if exists validate_session on public.sessions;
create trigger validate_session before insert or update on public.sessions for each row execute function private.validate_session();
drop trigger if exists validate_attendance on public.attendance_records;
create trigger validate_attendance before insert or update on public.attendance_records for each row execute function private.validate_attendance();
drop trigger if exists validate_project_progress on public.student_project_progress;
create trigger validate_project_progress before insert or update on public.student_project_progress for each row execute function private.validate_project_progress();
drop trigger if exists validate_session_trainer on public.session_trainers;
create trigger validate_session_trainer before insert or update on public.session_trainers for each row execute function private.validate_session_trainer();
drop trigger if exists validate_trainer_note on public.trainer_notes;
create trigger validate_trainer_note before insert or update on public.trainer_notes for each row execute function private.validate_trainer_note();

do $$
declare t text;
begin
  foreach t in array array['profiles','schools','school_memberships','school_classes','courses','projects','batches',
    'student_nominations','students','batch_enrollments','sessions','attendance_records','student_project_progress','trainer_notes'] loop
    execute format('drop trigger if exists touch_updated_at on public.%I', t);
    execute format('create trigger touch_updated_at before update on public.%I for each row execute function private.touch_updated_at()', t);
  end loop;
end $$;

-- Immutable application audit trail.
create or replace function private.capture_audit_event()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_old jsonb; v_new jsonb; v_school uuid; v_id text;
begin
  v_old := case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) else null end;
  v_new := case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) else null end;
  v_school := case
    when tg_table_name = 'schools' and tg_op = 'DELETE' then null
    when tg_table_name = 'schools' then (v_new->>'id')::uuid
    else coalesce((v_new->>'school_id')::uuid,(v_old->>'school_id')::uuid)
  end;
  v_id := coalesce(v_new->>'id',v_old->>'id',v_new->>'profile_id',v_old->>'profile_id',v_new->>'batch_id',v_old->>'batch_id');
  insert into public.audit_events(school_id, actor_profile_id, actor_auth_user_id, action, table_name,
    record_id, old_data, new_data)
  values (v_school, private.current_profile_id(), (select auth.uid()), lower(tg_op), tg_table_name,
    v_id, v_old, v_new);
  if tg_op = 'DELETE' then return old; else return new; end if;
end;
$$;

do $$
declare t text;
begin
  foreach t in array array['profiles','platform_roles','schools','school_memberships','teacher_class_assignments','batches','batch_teachers',
    'batch_trainers','student_nominations','students','batch_enrollments','sessions','attendance_records',
    'student_project_progress','trainer_notes'] loop
    execute format('drop trigger if exists capture_audit_event on public.%I', t);
    execute format('create trigger capture_audit_event after insert or update or delete on public.%I for each row execute function private.capture_audit_event()', t);
  end loop;
end $$;

create or replace function private.prevent_audit_mutation()
returns trigger language plpgsql set search_path = '' as $$
begin raise exception 'Application audit events are immutable'; end;
$$;
drop trigger if exists prevent_audit_mutation on public.audit_events;
create trigger prevent_audit_mutation before update or delete on public.audit_events for each row execute function private.prevent_audit_mutation();

-- Atomic approval + conversion + capacity-safe enrollment.
create or replace function public.approve_and_enroll_nomination(p_nomination_id uuid, p_decision_notes text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_nom public.student_nominations%rowtype; v_batch public.batches%rowtype; v_actor uuid;
  v_student uuid; v_enrollment uuid;
begin
  v_actor := private.current_profile_id();
  if v_actor is null then raise exception 'Authenticated active profile required'; end if;
  select * into v_nom from public.student_nominations where id = p_nomination_id for update;
  if not found then raise exception 'Nomination not found'; end if;
  if not (private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
    or private.is_assigned_teacher_for_batch(v_nom.batch_id)) then raise exception 'Not authorized for this nomination'; end if;
  if v_nom.status not in ('submitted','under_review','consent_pending','approved') then
    raise exception 'Nomination status % cannot be enrolled', v_nom.status;
  end if;
  if v_nom.consent_status not in ('received','not_required') then raise exception 'Required consent is not complete'; end if;
  select * into v_batch from public.batches where id = v_nom.batch_id for update;
  if v_batch.status not in ('nominations_open','selection_in_progress','ready_to_start','active') then
    raise exception 'Batch is not accepting enrollments';
  end if;
  select id into v_student from public.students where school_id = v_nom.school_id and phone_number = v_nom.phone_number;
  if v_student is null then
    insert into public.students(school_id,class_id,source_nomination_id,student_name,phone_number,class_teacher_name,
      strengths,areas_for_development,special_notes,created_by)
    values(v_nom.school_id,v_nom.class_id,v_nom.id,v_nom.student_name,v_nom.phone_number,v_nom.class_teacher_name,
      v_nom.strengths,v_nom.areas_for_development,v_nom.special_notes,v_actor) returning id into v_student;
  end if;
  insert into public.batch_enrollments(school_id,batch_id,student_id,nomination_id,status,enrolled_by)
  values(v_nom.school_id,v_nom.batch_id,v_student,v_nom.id,'active',v_actor)
  on conflict (batch_id,student_id) do update set status='active', nomination_id=excluded.nomination_id,
    enrolled_by=excluded.enrolled_by, enrolled_at=now(), ended_at=null, end_reason=null
  returning id into v_enrollment;
  update public.student_nominations set status='enrolled', reviewed_by_profile_id=v_actor, reviewed_at=now(),
    decision_notes=p_decision_notes where id=v_nom.id;
  insert into public.student_project_progress(school_id,enrollment_id,project_id,status,updated_by)
    select v_nom.school_id,v_enrollment,bp.project_id,'not_started',v_actor from public.batch_projects bp
    where bp.batch_id=v_nom.batch_id on conflict(enrollment_id,project_id) do nothing;
  return v_enrollment;
end;
$$;
revoke all on function public.approve_and_enroll_nomination(uuid,text) from public, anon;
grant execute on function public.approve_and_enroll_nomination(uuid,text) to authenticated;

-- Idempotently generate the weekly delivery plan from a configured batch.
create or replace function public.generate_batch_sessions(p_batch_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid; v_batch public.batches%rowtype; v_course_name text;
  v_first_date date; v_session_date date; v_duration integer;
  v_number integer; v_inserted integer; v_generated integer := 0; v_total integer;
begin
  v_actor := private.current_profile_id();
  if v_actor is null then raise exception 'Authenticated active profile required'; end if;
  select * into v_batch from public.batches where id=p_batch_id for update;
  if not found or v_batch.archived_at is not null then raise exception 'Active batch not found'; end if;
  if not (private.has_platform_role(array['seedlore_super_admin']::public.app_role[])
    or private.is_assigned_trainer_for_batch(v_batch.id)) then
    raise exception 'Only Super Admin or a trainer assigned to this batch may generate sessions';
  end if;
  if v_batch.status in ('completed','cancelled') then
    raise exception 'Sessions cannot be generated for a % batch',replace(v_batch.status::text,'_',' ');
  end if;
  if v_batch.starts_on is null or v_batch.schedule_day is null or v_batch.schedule_start_time is null then
    raise exception 'Configure the batch start date, weekly schedule day and start time first';
  end if;
  if v_batch.schedule_end_time is not null then
    v_duration := extract(epoch from (v_batch.schedule_end_time-v_batch.schedule_start_time))::integer/60;
  else
    v_duration := round(v_batch.planned_hours*60/v_batch.planned_session_count)::integer;
  end if;
  if v_duration < 15 or v_duration > 480 then raise exception 'The calculated session duration must be between 15 and 480 minutes'; end if;
  v_first_date := v_batch.starts_on+((v_batch.schedule_day-extract(dow from v_batch.starts_on)::integer+7)%7);
  if v_batch.ends_on is not null and v_first_date+((v_batch.planned_session_count-1)*7)>v_batch.ends_on then
    raise exception 'The planned session count extends beyond the batch end date; update the batch schedule first';
  end if;
  select c.name into v_course_name from public.courses c where c.id=v_batch.course_id;
  for v_number in 1..v_batch.planned_session_count loop
    v_session_date := v_first_date+((v_number-1)*7);
    insert into public.sessions(school_id,batch_id,session_number,topic,intended_outcome,planned_starts_at,
      planned_duration_minutes,status,created_by)
    values(v_batch.school_id,v_batch.id,v_number,coalesce(v_course_name,'Programme')||' - Session '||v_number,
      'Complete the planned learning activities and record the delivered outcome.',
      (v_session_date::timestamp+v_batch.schedule_start_time) at time zone v_batch.timezone,v_duration,'planned',v_actor)
    on conflict(batch_id,session_number) do nothing;
    get diagnostics v_inserted = row_count;
    v_generated := v_generated+v_inserted;
  end loop;
  insert into public.session_trainers(session_id,school_id,trainer_profile_id)
  select s.id,s.school_id,bt.trainer_profile_id from public.sessions s
  join public.batch_trainers bt on bt.batch_id=s.batch_id where s.batch_id=v_batch.id
  on conflict(session_id,trainer_profile_id) do nothing;
  select count(*) into v_total from public.sessions where batch_id=v_batch.id;
  return jsonb_build_object('batch_id',v_batch.id,'generated_count',v_generated,'total_count',v_total);
end;
$$;
revoke all on function public.generate_batch_sessions(uuid) from public,anon;
grant execute on function public.generate_batch_sessions(uuid) to authenticated;

commit;

begin;

-- Every Data API table is protected by RLS; anon receives no application access.
do $$ declare t text; begin
  foreach t in array array['profiles','platform_roles','schools','school_memberships','academic_periods','school_classes',
    'teacher_class_assignments','courses','projects','batches','batch_teachers','batch_trainers','batch_projects',
    'student_nominations','students','batch_enrollments','sessions','session_trainers','attendance_records',
    'student_project_progress','trainer_notes','alerts','audit_events'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('alter table public.%I force row level security',t);
    execute format('revoke all on public.%I from anon',t);
    execute format('grant select,insert,update,delete on public.%I to authenticated',t);
  end loop;
end $$;
grant usage, select on all sequences in schema public to authenticated;

-- Profile and role policies.
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated using (
  id=private.current_profile_id() or private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
);
drop policy if exists profiles_insert on public.profiles;
create policy profiles_insert on public.profiles for insert to authenticated with check (
  private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
);
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update to authenticated using (
  private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
) with check (private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[]));
drop policy if exists profiles_delete on public.profiles;
create policy profiles_delete on public.profiles for delete to authenticated using (
  private.has_platform_role(array['seedlore_super_admin']::public.app_role[])
);

drop policy if exists platform_roles_select on public.platform_roles;
create policy platform_roles_select on public.platform_roles for select to authenticated using (
  profile_id=private.current_profile_id() or private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
);
drop policy if exists platform_roles_insert on public.platform_roles;
create policy platform_roles_insert on public.platform_roles for insert to authenticated with check (
  private.has_platform_role(array['seedlore_super_admin']::public.app_role[])
);
drop policy if exists platform_roles_update on public.platform_roles;
create policy platform_roles_update on public.platform_roles for update to authenticated using (
  private.has_platform_role(array['seedlore_super_admin']::public.app_role[])
) with check (private.has_platform_role(array['seedlore_super_admin']::public.app_role[]));
drop policy if exists platform_roles_delete on public.platform_roles;
create policy platform_roles_delete on public.platform_roles for delete to authenticated using (
  private.has_platform_role(array['seedlore_super_admin']::public.app_role[])
);

-- Tenant/configuration policies.
drop policy if exists schools_select on public.schools;
create policy schools_select on public.schools for select to authenticated using (
  private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
  or private.can_access_school_dashboard(id)
);
drop policy if exists schools_insert on public.schools;
create policy schools_insert on public.schools for insert to authenticated with check (
  private.has_platform_role(array['seedlore_super_admin']::public.app_role[])
);
drop policy if exists schools_update on public.schools;
create policy schools_update on public.schools for update to authenticated using (
  private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
) with check (private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[]));
drop policy if exists schools_delete on public.schools;
create policy schools_delete on public.schools for delete to authenticated using (
  private.has_platform_role(array['seedlore_super_admin']::public.app_role[])
);

drop policy if exists memberships_select on public.school_memberships;
create policy memberships_select on public.school_memberships for select to authenticated using (
  profile_id=private.current_profile_id() or private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
);
drop policy if exists memberships_insert on public.school_memberships;
create policy memberships_insert on public.school_memberships for insert to authenticated with check (
  private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
);
drop policy if exists memberships_update on public.school_memberships;
create policy memberships_update on public.school_memberships for update to authenticated using (
  private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
) with check (private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[]));
drop policy if exists memberships_delete on public.school_memberships;
create policy memberships_delete on public.school_memberships for delete to authenticated using (
  private.has_platform_role(array['seedlore_super_admin']::public.app_role[])
);

drop policy if exists periods_select on public.academic_periods;
create policy periods_select on public.academic_periods for select to authenticated using (
  private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
  or private.has_school_role(school_id,array['school_teacher']::public.app_role[])
  or exists(select 1 from public.batch_trainers bt where bt.school_id=academic_periods.school_id and bt.trainer_profile_id=private.current_profile_id())
);
drop policy if exists periods_manage on public.academic_periods;
create policy periods_manage on public.academic_periods for all to authenticated using (
  private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
) with check (private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[]));

drop policy if exists classes_select on public.school_classes;
create policy classes_select on public.school_classes for select to authenticated using (
  private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
  or private.is_assigned_teacher_for_class(id)
  or exists(select 1 from public.batches b join public.batch_trainers bt on bt.batch_id=b.id
    where b.class_id=school_classes.id and bt.trainer_profile_id=private.current_profile_id())
);
drop policy if exists classes_manage on public.school_classes;
create policy classes_manage on public.school_classes for all to authenticated using (
  private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
) with check (private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[]));

drop policy if exists teacher_assignments_select on public.teacher_class_assignments;
create policy teacher_assignments_select on public.teacher_class_assignments for select to authenticated using (
  private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
  or private.is_assigned_teacher_for_class(class_id)
);
drop policy if exists teacher_assignments_manage on public.teacher_class_assignments;
create policy teacher_assignments_manage on public.teacher_class_assignments for all to authenticated using (
  private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
) with check (private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[]));

-- Global learning catalog: operational users may read; Seedlore admins manage.
drop policy if exists courses_select on public.courses;
create policy courses_select on public.courses for select to authenticated using (
  private.has_platform_role(array['seedlore_super_admin','seedlore_admin','seedlore_trainer']::public.app_role[])
  or exists(select 1 from public.school_memberships sm where sm.profile_id=private.current_profile_id()
    and sm.role='school_teacher' and sm.status='active' and sm.ended_at is null)
);
drop policy if exists courses_manage on public.courses;
create policy courses_manage on public.courses for all to authenticated using (
  private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
) with check (private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[]));
drop policy if exists projects_select on public.projects;
create policy projects_select on public.projects for select to authenticated using (
  private.has_platform_role(array['seedlore_super_admin','seedlore_admin','seedlore_trainer']::public.app_role[])
  or exists(select 1 from public.school_memberships sm where sm.profile_id=private.current_profile_id()
    and sm.role='school_teacher' and sm.status='active' and sm.ended_at is null)
);
drop policy if exists projects_manage on public.projects;
create policy projects_manage on public.projects for all to authenticated using (
  private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
) with check (private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[]));

commit;

begin;

-- Batch and assignment policies.
drop policy if exists batches_select on public.batches;
create policy batches_select on public.batches for select to authenticated using (
  private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
  or private.is_assigned_teacher_for_batch(id) or private.is_assigned_trainer_for_batch(id)
);
drop policy if exists batches_insert on public.batches;
create policy batches_insert on public.batches for insert to authenticated with check (
  private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[]) and created_by=private.current_profile_id()
);
drop policy if exists batches_update on public.batches;
create policy batches_update on public.batches for update to authenticated using (
  private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
) with check (private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[]));
drop policy if exists batches_delete on public.batches;
create policy batches_delete on public.batches for delete to authenticated using (
  private.has_platform_role(array['seedlore_super_admin']::public.app_role[])
);

drop policy if exists batch_teachers_select on public.batch_teachers;
create policy batch_teachers_select on public.batch_teachers for select to authenticated using (
  private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
  or private.is_assigned_teacher_for_batch(batch_id) or private.is_assigned_trainer_for_batch(batch_id)
);
drop policy if exists batch_teachers_manage on public.batch_teachers;
create policy batch_teachers_manage on public.batch_teachers for all to authenticated using (
  private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
) with check (private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[]));

drop policy if exists batch_trainers_select on public.batch_trainers;
create policy batch_trainers_select on public.batch_trainers for select to authenticated using (
  private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
  or private.is_assigned_teacher_for_batch(batch_id) or trainer_profile_id=private.current_profile_id()
);
drop policy if exists batch_trainers_manage on public.batch_trainers;
create policy batch_trainers_manage on public.batch_trainers for all to authenticated using (
  private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
) with check (private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[]));

drop policy if exists batch_projects_select on public.batch_projects;
create policy batch_projects_select on public.batch_projects for select to authenticated using (
  private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
  or private.is_assigned_teacher_for_batch(batch_id) or private.is_assigned_trainer_for_batch(batch_id)
);
drop policy if exists batch_projects_manage on public.batch_projects;
create policy batch_projects_manage on public.batch_projects for all to authenticated using (
  private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
) with check (private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[]));

-- Teachers may manage nominations only for assigned batches; admins may manage all.
drop policy if exists nominations_select on public.student_nominations;
create policy nominations_select on public.student_nominations for select to authenticated using (
  private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
  or private.is_assigned_teacher_for_batch(batch_id)
);
drop policy if exists nominations_insert on public.student_nominations;
create policy nominations_insert on public.student_nominations for insert to authenticated with check (
  private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
  or (private.is_assigned_teacher_for_batch(batch_id) and exists(select 1 from public.school_memberships sm
    where sm.id=nominated_by_membership_id and sm.profile_id=private.current_profile_id()
      and sm.role='school_teacher' and sm.status='active'))
);
drop policy if exists nominations_update on public.student_nominations;
create policy nominations_update on public.student_nominations for update to authenticated using (
  private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
  or private.is_assigned_teacher_for_batch(batch_id)
) with check (
  private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
  or private.is_assigned_teacher_for_batch(batch_id)
);
drop policy if exists nominations_delete on public.student_nominations;
create policy nominations_delete on public.student_nominations for delete to authenticated using (
  private.has_platform_role(array['seedlore_super_admin']::public.app_role[])
  or (status='draft' and exists(select 1 from public.school_memberships sm where sm.id=nominated_by_membership_id
    and sm.profile_id=private.current_profile_id()))
);

-- Student details are sensitive and never exposed to management/committee roles.
drop policy if exists students_select on public.students;
create policy students_select on public.students for select to authenticated using (
  private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
  or exists(select 1 from public.batch_enrollments be where be.student_id=students.id and be.status='active'
    and (private.is_assigned_teacher_for_batch(be.batch_id) or private.is_assigned_trainer_for_batch(be.batch_id)))
);
drop policy if exists students_manage on public.students;
create policy students_manage on public.students for all to authenticated using (
  private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
) with check (private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[]));

drop policy if exists enrollments_select on public.batch_enrollments;
create policy enrollments_select on public.batch_enrollments for select to authenticated using (
  private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
  or private.is_assigned_teacher_for_batch(batch_id) or private.is_assigned_trainer_for_batch(batch_id)
);
-- Direct enrollment writes are intentionally Super Admin-only; normal enrollment uses the checked RPC.
drop policy if exists enrollments_manage on public.batch_enrollments;
create policy enrollments_manage on public.batch_enrollments for all to authenticated using (
  private.has_platform_role(array['seedlore_super_admin']::public.app_role[])
) with check (private.has_platform_role(array['seedlore_super_admin']::public.app_role[]));

-- Session delivery policies.
drop policy if exists sessions_select on public.sessions;
create policy sessions_select on public.sessions for select to authenticated using (
  private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
  or private.is_assigned_teacher_for_batch(batch_id) or private.is_assigned_trainer_for_batch(batch_id)
);
drop policy if exists sessions_insert on public.sessions;
create policy sessions_insert on public.sessions for insert to authenticated with check (
  private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
  or (private.is_assigned_trainer_for_batch(batch_id) and created_by=private.current_profile_id())
);
drop policy if exists sessions_update on public.sessions;
create policy sessions_update on public.sessions for update to authenticated using (
  private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
  or private.is_assigned_trainer_for_batch(batch_id)
) with check (
  private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
  or private.is_assigned_trainer_for_batch(batch_id)
);
drop policy if exists sessions_delete on public.sessions;
create policy sessions_delete on public.sessions for delete to authenticated using (
  private.has_platform_role(array['seedlore_super_admin']::public.app_role[])
);

drop policy if exists session_trainers_select on public.session_trainers;
create policy session_trainers_select on public.session_trainers for select to authenticated using (
  private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
  or exists(select 1 from public.sessions s where s.id=session_id
    and (private.is_assigned_teacher_for_batch(s.batch_id) or private.is_assigned_trainer_for_batch(s.batch_id)))
);
drop policy if exists session_trainers_manage on public.session_trainers;
create policy session_trainers_manage on public.session_trainers for all to authenticated using (
  private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
  or exists(select 1 from public.sessions s where s.id=session_id and private.is_assigned_trainer_for_batch(s.batch_id))
) with check (
  private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
  or exists(select 1 from public.sessions s where s.id=session_id and private.is_assigned_trainer_for_batch(s.batch_id))
);

commit;

begin;

drop policy if exists attendance_select on public.attendance_records;
create policy attendance_select on public.attendance_records for select to authenticated using (
  private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
  or exists(select 1 from public.sessions s where s.id=session_id and (private.is_assigned_teacher_for_batch(s.batch_id) or private.is_assigned_trainer_for_batch(s.batch_id)))
);
drop policy if exists attendance_insert on public.attendance_records;
create policy attendance_insert on public.attendance_records for insert to authenticated with check (
  private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
  or (recorded_by=private.current_profile_id() and exists(select 1 from public.sessions s where s.id=session_id and private.is_assigned_trainer_for_batch(s.batch_id)))
);
drop policy if exists attendance_update on public.attendance_records;
create policy attendance_update on public.attendance_records for update to authenticated using (
  private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
  or exists(select 1 from public.sessions s where s.id=session_id and private.is_assigned_trainer_for_batch(s.batch_id))
) with check (
  private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
  or exists(select 1 from public.sessions s where s.id=session_id and private.is_assigned_trainer_for_batch(s.batch_id))
);
drop policy if exists attendance_delete on public.attendance_records;
create policy attendance_delete on public.attendance_records for delete to authenticated using (private.has_platform_role(array['seedlore_super_admin']::public.app_role[]));

drop policy if exists progress_select on public.student_project_progress;
create policy progress_select on public.student_project_progress for select to authenticated using (
  private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
  or exists(select 1 from public.batch_enrollments be where be.id=enrollment_id and (private.is_assigned_teacher_for_batch(be.batch_id) or private.is_assigned_trainer_for_batch(be.batch_id)))
);
drop policy if exists progress_insert on public.student_project_progress;
create policy progress_insert on public.student_project_progress for insert to authenticated with check (
  private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
  or (updated_by=private.current_profile_id() and exists(select 1 from public.batch_enrollments be where be.id=enrollment_id and private.is_assigned_trainer_for_batch(be.batch_id)))
);
drop policy if exists progress_update on public.student_project_progress;
create policy progress_update on public.student_project_progress for update to authenticated using (
  private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
  or exists(select 1 from public.batch_enrollments be where be.id=enrollment_id and private.is_assigned_trainer_for_batch(be.batch_id))
) with check (
  private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
  or exists(select 1 from public.batch_enrollments be where be.id=enrollment_id and private.is_assigned_trainer_for_batch(be.batch_id))
);
drop policy if exists progress_delete on public.student_project_progress;
create policy progress_delete on public.student_project_progress for delete to authenticated using (private.has_platform_role(array['seedlore_super_admin']::public.app_role[]));

drop policy if exists notes_select on public.trainer_notes;
create policy notes_select on public.trainer_notes for select to authenticated using (
  private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
  or private.is_assigned_trainer_for_batch(batch_id)
  or (private.is_assigned_teacher_for_batch(batch_id) and visibility in ('school_staff','dashboard'))
);
drop policy if exists notes_insert on public.trainer_notes;
create policy notes_insert on public.trainer_notes for insert to authenticated with check (
  (private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[]) or private.is_assigned_trainer_for_batch(batch_id))
  and author_profile_id=private.current_profile_id()
);
drop policy if exists notes_update on public.trainer_notes;
create policy notes_update on public.trainer_notes for update to authenticated using (
  private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
  or (private.is_assigned_trainer_for_batch(batch_id) and author_profile_id=private.current_profile_id())
) with check (
  private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
  or (private.is_assigned_trainer_for_batch(batch_id) and author_profile_id=private.current_profile_id())
);
drop policy if exists notes_delete on public.trainer_notes;
create policy notes_delete on public.trainer_notes for delete to authenticated using (private.has_platform_role(array['seedlore_super_admin']::public.app_role[]));

drop policy if exists alerts_select on public.alerts;
create policy alerts_select on public.alerts for select to authenticated using (
  private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
  or (batch_id is not null and (private.is_assigned_teacher_for_batch(batch_id) or private.is_assigned_trainer_for_batch(batch_id)))
);
drop policy if exists alerts_manage on public.alerts;
create policy alerts_manage on public.alerts for all to authenticated using (
  private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
  or (batch_id is not null and private.is_assigned_trainer_for_batch(batch_id))
) with check (
  private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
  or (batch_id is not null and private.is_assigned_trainer_for_batch(batch_id))
);

drop policy if exists audit_select on public.audit_events;
create policy audit_select on public.audit_events for select to authenticated using (
  private.has_platform_role(array['seedlore_super_admin']::public.app_role[])
  or (private.has_platform_role(array['seedlore_admin']::public.app_role[]) and school_id is not null)
);

commit;

begin;

create or replace function public.my_portal_context()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'profile_id',p.id,'name',p.full_name,'email',p.email,'status',p.status,
    'platform_roles',coalesce((select jsonb_agg(pr.role order by pr.role) from public.platform_roles pr where pr.profile_id=p.id),'[]'::jsonb),
    'school_memberships',coalesce((select jsonb_agg(jsonb_build_object(
      'membership_id',sm.id,'school_id',s.id,'school_name',s.name,'school_code',s.school_code,
      'role',sm.role,'status',sm.status) order by s.name)
      from public.school_memberships sm join public.schools s on s.id=sm.school_id
      where sm.profile_id=p.id and sm.ended_at is null),'[]'::jsonb)
  ) from public.profiles p where p.id=private.current_profile_id()
$$;
revoke all on function public.my_portal_context() from public, anon;
grant execute on function public.my_portal_context() to authenticated;

-- Dashboard-only roles call this aggregate RPC; it never returns sensitive student fields.
create or replace function public.school_dashboard(
  p_school_id uuid,
  p_academic_period_id uuid default null,
  p_grade smallint default null,
  p_batch_id uuid default null,
  p_date_from date default null,
  p_date_to date default null
)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_result jsonb;
begin
  if not private.can_access_school_dashboard(p_school_id) then raise exception 'Not authorized for this school dashboard'; end if;
  if p_grade is not null and (p_grade < 1 or p_grade > 12) then raise exception 'Grade must be between 1 and 12'; end if;

  with filtered_batches as (
    select b.*,sc.grade,sc.section,c.name course_name,
      coalesce((select array_agg(distinct linked.grade order by linked.grade)
        from public.batch_classes bc join public.school_classes linked on linked.id=bc.class_id
        where bc.batch_id=b.id),array[sc.grade]) grades
    from public.batches b join public.school_classes sc on sc.id=b.class_id join public.courses c on c.id=b.course_id
    where b.school_id=p_school_id and b.archived_at is null
      and (p_academic_period_id is null or b.academic_period_id=p_academic_period_id)
      and (p_grade is null or exists(select 1 from public.batch_classes grade_bc join public.school_classes grade_sc on grade_sc.id=grade_bc.class_id
        where grade_bc.batch_id=b.id and grade_sc.grade=p_grade))
      and (p_batch_id is null or b.id=p_batch_id)
  ), batch_metrics as (
    select fb.*,
      (select count(*) from public.batch_enrollments be where be.batch_id=fb.id and be.status='active') enrolled,
      (select count(*) from public.sessions se where se.batch_id=fb.id and se.status='completed'
        and (p_date_from is null or coalesce(se.actual_starts_at,se.planned_starts_at)::date>=p_date_from)
        and (p_date_to is null or coalesce(se.actual_starts_at,se.planned_starts_at)::date<=p_date_to)) completed_sessions,
      (select coalesce(sum(se.actual_duration_minutes),0) from public.sessions se where se.batch_id=fb.id and se.status='completed'
        and (p_date_from is null or coalesce(se.actual_starts_at,se.planned_starts_at)::date>=p_date_from)
        and (p_date_to is null or coalesce(se.actual_starts_at,se.planned_starts_at)::date<=p_date_to)) delivered_minutes,
      (select count(*) from public.attendance_records ar join public.sessions se on se.id=ar.session_id
        where se.batch_id=fb.id and ar.status in ('present','late')
        and (p_date_from is null or se.planned_starts_at::date>=p_date_from)
        and (p_date_to is null or se.planned_starts_at::date<=p_date_to)) attended,
      (select count(*) from public.attendance_records ar join public.sessions se on se.id=ar.session_id
        where se.batch_id=fb.id
        and (p_date_from is null or se.planned_starts_at::date>=p_date_from)
        and (p_date_to is null or se.planned_starts_at::date<=p_date_to)) attendance_recorded,
      (select count(*) from public.student_project_progress spp join public.batch_enrollments be on be.id=spp.enrollment_id
        join public.batch_projects bp on bp.batch_id=be.batch_id and bp.project_id=spp.project_id
        where be.batch_id=fb.id and be.status='active' and bp.is_required and spp.status='completed') projects_completed,
      (select count(*) from public.batch_enrollments be cross join public.batch_projects bp
        where be.batch_id=fb.id and be.status='active' and bp.batch_id=fb.id and bp.is_required) projects_expected
    from filtered_batches fb
  ), nomination_counts as (
    select sn.status,count(*) count from public.student_nominations sn join filtered_batches fb on fb.id=sn.batch_id
    where sn.archived_at is null group by sn.status
  )
  select jsonb_build_object(
    'school',(select jsonb_build_object('id',s.id,'code',s.school_code,'name',s.name,'location',s.campus_location,
      'academic_year',s.academic_year_label,'status',s.status) from public.schools s where s.id=p_school_id),
    'filters',jsonb_build_object('academic_period_id',p_academic_period_id,'grade',p_grade,'batch_id',p_batch_id,'date_from',p_date_from,'date_to',p_date_to),
    'summary',jsonb_build_object(
      'participating_grades',coalesce((select jsonb_agg(grade order by grade) from
        (select distinct unnest(grades) grade from batch_metrics) participating),'[]'::jsonb),
      'active_batches',(select count(*) from batch_metrics where status='active'),
      'planned_batches',(select count(*) from batch_metrics where status in ('planning','nominations_open','selection_in_progress','ready_to_start')),
      'completed_batches',(select count(*) from batch_metrics where status='completed'),
      'total_capacity',coalesce((select sum(max_capacity) from batch_metrics),0),
      'enrolled_students',coalesce((select sum(enrolled) from batch_metrics),0),
      'planned_sessions',coalesce((select sum(planned_session_count) from batch_metrics),0),
      'completed_sessions',coalesce((select sum(completed_sessions) from batch_metrics),0),
      'planned_hours',coalesce((select sum(planned_hours) from batch_metrics),0),
      'delivered_hours',round(coalesce((select sum(delivered_minutes) from batch_metrics),0)/60.0,2),
      'attendance_percent',coalesce((select round(100.0*sum(attended)/nullif(sum(attendance_recorded),0),1) from batch_metrics),0),
      'project_completion_percent',coalesce((select round(100.0*sum(projects_completed)/nullif(sum(projects_expected),0),1) from batch_metrics),0),
      'nomination_pipeline',coalesce((select jsonb_object_agg(status,count) from nomination_counts),'{}'::jsonb)
    ),
    'batches',coalesce((select jsonb_agg(jsonb_build_object(
      'id',id,'code',batch_code,'name',name,'grade',grade,'grades',to_jsonb(grades),'section',section,'course',course_name,
      'status',status,'enrolled',enrolled,'capacity',max_capacity,'seats_remaining',max_capacity-enrolled,
      'schedule_day',schedule_day,'schedule_start_time',schedule_start_time,
      'completed_sessions',completed_sessions,'planned_sessions',planned_session_count,
      'session_progress_percent',round(100.0*completed_sessions/nullif(planned_session_count,0),1),
      'attendance_percent',coalesce(round(100.0*attended/nullif(attendance_recorded,0),1),0),
      'project_completion_percent',coalesce(round(100.0*projects_completed/nullif(projects_expected,0),1),0)
    ) order by grade,batch_code) from batch_metrics),'[]'::jsonb),
    'sessions',coalesce((select jsonb_agg(jsonb_build_object('id',se.id,'batch_id',se.batch_id,'batch_code',fb.batch_code,
      'session_number',se.session_number,'topic',se.topic,'planned_starts_at',se.planned_starts_at,'status',se.status,
      'planned_minutes',se.planned_duration_minutes,'actual_minutes',se.actual_duration_minutes,'outcome',se.delivered_outcome)
      order by se.planned_starts_at) from public.sessions se join filtered_batches fb on fb.id=se.batch_id
      where (p_date_from is null or se.planned_starts_at::date>=p_date_from) and (p_date_to is null or se.planned_starts_at::date<=p_date_to)),'[]'::jsonb),
    'project_tracker',coalesce((select jsonb_agg(x order by x->>'batch_code',x->>'sequence') from (
      select jsonb_build_object('batch_id',fb.id,'batch_code',fb.batch_code,'project_id',pr.id,'project',pr.name,
        'sequence',pr.sequence_number,'not_started',count(*) filter(where spp.status='not_started'),
        'in_progress',count(*) filter(where spp.status in ('in_progress','submitted','needs_improvement')),
        'completed',count(*) filter(where spp.status='completed')) x
      from filtered_batches fb join public.batch_projects bp on bp.batch_id=fb.id join public.projects pr on pr.id=bp.project_id
      left join public.batch_enrollments be on be.batch_id=fb.id and be.status='active'
      left join public.student_project_progress spp on spp.enrollment_id=be.id and spp.project_id=pr.id
      group by fb.id,fb.batch_code,pr.id,pr.name,pr.sequence_number
    ) q),'[]'::jsonb),
    'alerts',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'batch_id',a.batch_id,'type',a.alert_type,
      'severity',a.severity,'title',a.title,'message',a.message,'action_url',a.action_url,'created_at',a.created_at)
      order by a.severity desc,a.created_at desc) from public.alerts a
      where a.school_id=p_school_id and a.visible_on_dashboard and a.resolved_at is null
        and (p_batch_id is null or a.batch_id=p_batch_id)),'[]'::jsonb),
    'trainer_notes',coalesce((select jsonb_agg(jsonb_build_object('id',n.id,'batch_id',n.batch_id,'session_id',n.session_id,
      'title',n.title,'note',n.note,'requires_action',n.requires_school_action,'created_at',n.created_at) order by n.created_at desc)
      from public.trainer_notes n where n.school_id=p_school_id and n.visibility='dashboard' and n.archived_at is null
        and (p_batch_id is null or n.batch_id=p_batch_id)),'[]'::jsonb)
  ) into v_result;
  return v_result;
end;
$$;
revoke all on function public.school_dashboard(uuid,uuid,smallint,uuid,date,date) from public, anon;
grant execute on function public.school_dashboard(uuid,uuid,smallint,uuid,date,date) to authenticated;

commit;

begin;

-- ---------------------------------------------------------------------------
-- Demo identities and configuration (safe application rows; not auth.users)
-- ---------------------------------------------------------------------------

insert into public.profiles(id,email,full_name,phone_number,status) values
('10000000-0000-0000-0000-000000000001','superadmin@seedlore.demo','Aarav Sen','+919830000001','invited'),
('10000000-0000-0000-0000-000000000002','admin@seedlore.demo','Meera Iyer','+919830000002','invited'),
('10000000-0000-0000-0000-000000000003','trainer1@seedlore.demo','Rohan Das','+919830000003','invited'),
('10000000-0000-0000-0000-000000000004','trainer2@seedlore.demo','Nisha Roy','+919830000004','invited'),
('10000000-0000-0000-0000-000000000011','management.patha@school.demo','Ananya Bose','+919830000011','invited'),
('10000000-0000-0000-0000-000000000012','committee.patha@school.demo','Sujit Ghosh','+919830000012','invited'),
('10000000-0000-0000-0000-000000000013','teacher1.patha@school.demo','Madhumita Pal','+919830000013','invited'),
('10000000-0000-0000-0000-000000000014','teacher2.patha@school.demo','Arindam Dey','+919830000014','invited'),
('10000000-0000-0000-0000-000000000015','teacher3.patha@school.demo','Soma Nandi','+919830000015','invited'),
('10000000-0000-0000-0000-000000000021','management.sunrise@school.demo','Priya Menon','+919830000021','invited'),
('10000000-0000-0000-0000-000000000022','committee.sunrise@school.demo','Vikram Rao','+919830000022','invited'),
('10000000-0000-0000-0000-000000000023','teacher1.sunrise@school.demo','Lakshmi Nair','+919830000023','invited'),
('10000000-0000-0000-0000-000000000024','teacher2.sunrise@school.demo','Debashish Kar','+919830000024','invited'),
('10000000-0000-0000-0000-000000000025','teacher3.sunrise@school.demo','Farah Khan','+919830000025','invited')
on conflict(email) do update set full_name=excluded.full_name,phone_number=excluded.phone_number;

insert into public.platform_roles(profile_id,role,assigned_by) values
('10000000-0000-0000-0000-000000000001','seedlore_super_admin',null),
('10000000-0000-0000-0000-000000000002','seedlore_admin','10000000-0000-0000-0000-000000000001'),
('10000000-0000-0000-0000-000000000003','seedlore_trainer','10000000-0000-0000-0000-000000000002'),
('10000000-0000-0000-0000-000000000004','seedlore_trainer','10000000-0000-0000-0000-000000000002')
on conflict do nothing;

insert into public.schools(id,school_code,name,campus_location,primary_contact_name,primary_contact_phone,
  primary_contact_email,academic_year_label,status,expected_student_capacity,operational_start_date,
  coordinator_profile_id,onboarding_notes,created_by) values
('20000000-0000-0000-0000-000000000001','PBD','Patha Bhavan Dankuni','Dankuni, Hooghly, West Bengal','Ananya Bose','+919830000011',
 'management.patha@school.demo','2026-27','program_active',175,'2026-07-01','10000000-0000-0000-0000-000000000002','Pilot school; committee review scheduled monthly.','10000000-0000-0000-0000-000000000001'),
('20000000-0000-0000-0000-000000000002','SIA','Sunrise International Academy','New Town, Kolkata, West Bengal','Priya Menon','+919830000021',
 'management.sunrise@school.demo','2026-27','program_active',150,'2026-07-01','10000000-0000-0000-0000-000000000002','Second pilot school.','10000000-0000-0000-0000-000000000001')
on conflict(school_code) do update set name=excluded.name,campus_location=excluded.campus_location,status=excluded.status;

insert into public.school_memberships(id,school_id,profile_id,role,status,invited_by,activated_at) values
('30000000-0000-0000-0000-000000000011','20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000011','school_management','active','10000000-0000-0000-0000-000000000002',now()),
('30000000-0000-0000-0000-000000000012','20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000012','committee_viewer','active','10000000-0000-0000-0000-000000000002',now()),
('30000000-0000-0000-0000-000000000013','20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000013','school_teacher','active','10000000-0000-0000-0000-000000000002',now()),
('30000000-0000-0000-0000-000000000014','20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000014','school_teacher','active','10000000-0000-0000-0000-000000000002',now()),
('30000000-0000-0000-0000-000000000015','20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000015','school_teacher','active','10000000-0000-0000-0000-000000000002',now()),
('30000000-0000-0000-0000-000000000021','20000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000021','school_management','active','10000000-0000-0000-0000-000000000002',now()),
('30000000-0000-0000-0000-000000000022','20000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000022','committee_viewer','active','10000000-0000-0000-0000-000000000002',now()),
('30000000-0000-0000-0000-000000000023','20000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000023','school_teacher','active','10000000-0000-0000-0000-000000000002',now()),
('30000000-0000-0000-0000-000000000024','20000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000024','school_teacher','active','10000000-0000-0000-0000-000000000002',now()),
('30000000-0000-0000-0000-000000000025','20000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000025','school_teacher','active','10000000-0000-0000-0000-000000000002',now())
on conflict do nothing;

insert into public.academic_periods(id,school_id,academic_year,term_name,starts_on,ends_on,is_current) values
('40000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','2026-27','Full Year','2026-04-01','2027-03-31',true),
('40000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000002','2026-27','Full Year','2026-04-01','2027-03-31',true)
on conflict(school_id,academic_year,term_name) do update set is_current=true;

insert into public.school_classes(id,school_id,academic_period_id,grade,section)
select ('50000000-0000-0000-0000-'||lpad(((case when s.id='20000000-0000-0000-0000-000000000001' then 100 else 200 end)+g)::text,12,'0'))::uuid,
  s.id,ap.id,g,'A'
from public.schools s join public.academic_periods ap on ap.school_id=s.id and ap.academic_year='2026-27'
cross join generate_series(6,12) g where s.id in ('20000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000002')
on conflict(school_id,academic_period_id,grade,section) do nothing;

-- Each Class 6-12 has exactly three assigned teachers in the demo.
insert into public.teacher_class_assignments(school_id,class_id,teacher_membership_id,is_primary,assigned_by)
select sc.school_id,sc.id,sm.id,row_number() over(partition by sc.id order by sm.id)=1,'10000000-0000-0000-0000-000000000002'
from public.school_classes sc join public.school_memberships sm on sm.school_id=sc.school_id and sm.role='school_teacher'
where sc.academic_period_id in ('40000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000002')
on conflict(class_id,teacher_membership_id) do nothing;

insert into public.courses(id,course_code,name,description,created_by) values
('60000000-0000-0000-0000-000000000001','RAI','Robotics and AI','Hands-on robotics, electronics, coding and applied AI.','10000000-0000-0000-0000-000000000002')
on conflict(course_code) do update set name=excluded.name,description=excluded.description;

insert into public.projects(id,course_id,project_code,name,sequence_number,is_required) values
('61000000-0000-0000-0000-000000000001','60000000-0000-0000-0000-000000000001','LED','LED Automation',1,true),
('61000000-0000-0000-0000-000000000002','60000000-0000-0000-0000-000000000001','SERVO','Servo Motor Demo',2,true),
('61000000-0000-0000-0000-000000000003','60000000-0000-0000-0000-000000000001','OBSTACLE','Obstacle Avoiding Robot',3,true),
('61000000-0000-0000-0000-000000000004','60000000-0000-0000-0000-000000000001','LINE','Line Following Robot',4,true),
('61000000-0000-0000-0000-000000000005','60000000-0000-0000-0000-000000000001','AI','AI Concept Demo',5,true),
('61000000-0000-0000-0000-000000000006','60000000-0000-0000-0000-000000000001','SHOWCASE','Final Showcase Project',6,true)
on conflict(course_id,project_code) do nothing;

commit;

begin;

-- Eight active pilot batches plus five planning/pipeline batches.
insert into public.batches(id,school_id,class_id,academic_period_id,course_id,batch_code,name,max_capacity,
  nomination_opens_on,nomination_closes_on,starts_on,ends_on,schedule_day,schedule_start_time,schedule_end_time,
  planned_session_count,planned_hours,status,created_by) values
('70000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000106','40000000-0000-0000-0000-000000000001','60000000-0000-0000-0000-000000000001','PBD-6A','Patha Class 6 Batch A',25,'2026-05-01','2026-06-15','2026-07-05','2026-10-18',0,'14:30','17:00',16,40,'active','10000000-0000-0000-0000-000000000002'),
('70000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000107','40000000-0000-0000-0000-000000000001','60000000-0000-0000-0000-000000000001','PBD-7A','Patha Class 7 Batch A',25,'2026-05-01','2026-06-15','2026-07-06','2026-10-19',1,'14:30','17:00',16,40,'active','10000000-0000-0000-0000-000000000002'),
('70000000-0000-0000-0000-000000000003','20000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000108','40000000-0000-0000-0000-000000000001','60000000-0000-0000-0000-000000000001','PBD-8A','Patha Class 8 Batch A',25,'2026-05-01','2026-06-15','2026-07-08','2026-10-21',3,'14:30','17:00',16,40,'active','10000000-0000-0000-0000-000000000002'),
('70000000-0000-0000-0000-000000000004','20000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000109','40000000-0000-0000-0000-000000000001','60000000-0000-0000-0000-000000000001','PBD-9A','Patha Class 9 Batch A',25,'2026-05-01','2026-06-15','2026-07-10','2026-10-23',5,'14:30','17:00',16,40,'active','10000000-0000-0000-0000-000000000002'),
('70000000-0000-0000-0000-000000000005','20000000-0000-0000-0000-000000000002','50000000-0000-0000-0000-000000000206','40000000-0000-0000-0000-000000000002','60000000-0000-0000-0000-000000000001','SIA-6A','Sunrise Class 6 Batch A',25,'2026-05-01','2026-06-15','2026-07-05','2026-10-18',0,'14:30','17:00',16,40,'active','10000000-0000-0000-0000-000000000002'),
('70000000-0000-0000-0000-000000000006','20000000-0000-0000-0000-000000000002','50000000-0000-0000-0000-000000000207','40000000-0000-0000-0000-000000000002','60000000-0000-0000-0000-000000000001','SIA-7A','Sunrise Class 7 Batch A',25,'2026-05-01','2026-06-15','2026-07-06','2026-10-19',1,'14:30','17:00',16,40,'active','10000000-0000-0000-0000-000000000002'),
('70000000-0000-0000-0000-000000000007','20000000-0000-0000-0000-000000000002','50000000-0000-0000-0000-000000000208','40000000-0000-0000-0000-000000000002','60000000-0000-0000-0000-000000000001','SIA-8A','Sunrise Class 8 Batch A',25,'2026-05-01','2026-06-15','2026-07-08','2026-10-21',3,'14:30','17:00',16,40,'active','10000000-0000-0000-0000-000000000002'),
('70000000-0000-0000-0000-000000000008','20000000-0000-0000-0000-000000000002','50000000-0000-0000-0000-000000000209','40000000-0000-0000-0000-000000000002','60000000-0000-0000-0000-000000000001','SIA-9A','Sunrise Class 9 Batch A',25,'2026-05-01','2026-06-15','2026-07-10','2026-10-23',5,'14:30','17:00',16,40,'active','10000000-0000-0000-0000-000000000002'),
('70000000-0000-0000-0000-000000000009','20000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000110','40000000-0000-0000-0000-000000000001','60000000-0000-0000-0000-000000000001','PBD-10A','Patha Class 10 Pipeline',25,'2026-09-01','2026-09-30','2026-10-15','2027-02-15',4,'14:30','17:00',16,40,'planning','10000000-0000-0000-0000-000000000002'),
('70000000-0000-0000-0000-000000000010','20000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000111','40000000-0000-0000-0000-000000000001','60000000-0000-0000-0000-000000000001','PBD-11A','Patha Class 11 Pipeline',25,'2026-09-01','2026-09-30','2026-10-16','2027-02-16',5,'14:30','17:00',16,40,'planning','10000000-0000-0000-0000-000000000002'),
('70000000-0000-0000-0000-000000000011','20000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000112','40000000-0000-0000-0000-000000000001','60000000-0000-0000-0000-000000000001','PBD-12A','Patha Class 12 Pipeline',25,'2026-09-01','2026-09-30','2026-10-17','2027-02-17',6,'10:00','12:30',16,40,'planning','10000000-0000-0000-0000-000000000002'),
('70000000-0000-0000-0000-000000000012','20000000-0000-0000-0000-000000000002','50000000-0000-0000-0000-000000000210','40000000-0000-0000-0000-000000000002','60000000-0000-0000-0000-000000000001','SIA-10A','Sunrise Class 10 Pipeline',25,'2026-09-01','2026-09-30','2026-10-15','2027-02-15',4,'14:30','17:00',16,40,'planning','10000000-0000-0000-0000-000000000002'),
('70000000-0000-0000-0000-000000000013','20000000-0000-0000-0000-000000000002','50000000-0000-0000-0000-000000000211','40000000-0000-0000-0000-000000000002','60000000-0000-0000-0000-000000000001','SIA-11A','Sunrise Class 11 Pipeline',25,'2026-09-01','2026-09-30','2026-10-16','2027-02-16',5,'14:30','17:00',16,40,'planning','10000000-0000-0000-0000-000000000002')
on conflict(school_id,batch_code) do nothing;

-- All three class teachers can nominate/enroll into their class batch.
insert into public.batch_teachers(batch_id,school_id,teacher_membership_id,assigned_by)
select b.id,b.school_id,tca.teacher_membership_id,'10000000-0000-0000-0000-000000000002'
from public.batches b join public.teacher_class_assignments tca on tca.class_id=b.class_id and tca.ended_at is null
on conflict do nothing;

insert into public.batch_trainers(batch_id,school_id,trainer_profile_id,is_lead,assigned_by)
select b.id,b.school_id,case when right(b.batch_code,2) in ('6A','8A','0A','2A') then '10000000-0000-0000-0000-000000000003'::uuid
  else '10000000-0000-0000-0000-000000000004'::uuid end,true,'10000000-0000-0000-0000-000000000002'
from public.batches b where b.id between '70000000-0000-0000-0000-000000000001' and '70000000-0000-0000-0000-000000000013'
on conflict do nothing;

insert into public.batch_projects(batch_id,school_id,project_id,due_on,is_required)
select b.id,b.school_id,p.id,b.starts_on+(p.sequence_number*14),p.is_required
from public.batches b join public.projects p on p.course_id=b.course_id
where b.id between '70000000-0000-0000-0000-000000000001' and '70000000-0000-0000-0000-000000000013'
on conflict do nothing;

commit;

begin;

-- Five enrolled demo students per active batch.
with active_batches as (
  select b.*,row_number() over(order by b.id) batch_no from public.batches b
  where b.status='active' and b.id between '70000000-0000-0000-0000-000000000001' and '70000000-0000-0000-0000-000000000008'
), candidates as (
  select b.*,n,((b.batch_no-1)*8+n) seq,
    (select bt.teacher_membership_id from public.batch_teachers bt where bt.batch_id=b.id order by bt.teacher_membership_id limit 1) teacher_membership
  from active_batches b cross join generate_series(1,5) n
)
insert into public.student_nominations(school_id,class_id,batch_id,student_name,phone_number,class_teacher_name,
  strengths,areas_for_development,special_notes,status,consent_status,nominated_by_membership_id,
  submitted_at,reviewed_by_profile_id,reviewed_at,decision_notes)
select c.school_id,c.class_id,c.id,
  (array['Aarav','Diya','Ishaan','Kavya','Reyansh','Sara','Vivaan','Anika'])[((c.seq-1)%8)+1]||' '||
    (array['Banerjee','Das','Ghosh','Iyer','Kapoor'])[((c.seq-1)%5)+1],
  '+9192'||lpad(c.seq::text,8,'0'),p.full_name,
  (array['Logical reasoning and curiosity','Creative problem solving','Team collaboration'])[((c.seq-1)%3)+1],
  (array['Needs more coding practice','Can improve documentation','Should participate more consistently'])[((c.seq-1)%3)+1],
  case when c.seq%7=0 then 'Provide additional scaffolding during circuit work.' else null end,
  'approved','received',c.teacher_membership,now()-interval '40 days','10000000-0000-0000-0000-000000000002',now()-interval '35 days','Approved for pilot cohort'
from candidates c join public.school_memberships sm on sm.id=c.teacher_membership join public.profiles p on p.id=sm.profile_id
on conflict(batch_id,phone_number) do nothing;

-- Nomination pipeline examples which are not yet enrolled.
with active_batches as (
  select b.*,row_number() over(order by b.id) batch_no from public.batches b
  where b.status='active' and b.id between '70000000-0000-0000-0000-000000000001' and '70000000-0000-0000-0000-000000000008'
), pipeline as (
  select b.*,x.n,x.status as nomination_status,x.consent as nomination_consent,100+b.batch_no*3+x.n seq,
    (select bt.teacher_membership_id from public.batch_teachers bt where bt.batch_id=b.id order by bt.teacher_membership_id limit 1) teacher_membership
  from active_batches b cross join (values
    (1,'submitted'::public.nomination_status,'received'::public.consent_status),
    (2,'consent_pending'::public.nomination_status,'pending'::public.consent_status),
    (3,'waitlisted'::public.nomination_status,'received'::public.consent_status)
  ) x(n,status,consent)
)
insert into public.student_nominations(school_id,class_id,batch_id,student_name,phone_number,class_teacher_name,
  strengths,areas_for_development,status,consent_status,nominated_by_membership_id,submitted_at,
  reviewed_by_profile_id,reviewed_at,decision_notes)
select x.school_id,x.class_id,x.id,'Pipeline Student '||x.seq,'+9193'||lpad(x.seq::text,8,'0'),p.full_name,
  'Shows interest in technology','Awaiting fuller classroom observation',x.nomination_status,x.nomination_consent,x.teacher_membership,now()-interval '3 days',
  case when x.nomination_status='waitlisted' then '10000000-0000-0000-0000-000000000002'::uuid end,
  case when x.nomination_status='waitlisted' then now()-interval '1 day' end,
  case when x.nomination_status='waitlisted' then 'Waitlisted for capacity planning' end
from pipeline x join public.school_memberships sm on sm.id=x.teacher_membership join public.profiles p on p.id=sm.profile_id
on conflict(batch_id,phone_number) do nothing;

insert into public.students(school_id,class_id,source_nomination_id,student_name,phone_number,class_teacher_name,
  strengths,areas_for_development,special_notes,created_by)
select n.school_id,n.class_id,n.id,n.student_name,n.phone_number,n.class_teacher_name,n.strengths,
  n.areas_for_development,n.special_notes,'10000000-0000-0000-0000-000000000002'
from public.student_nominations n
where n.status='approved' and n.id not in (select coalesce(source_nomination_id,'00000000-0000-0000-0000-000000000000') from public.students)
on conflict(school_id,phone_number) do nothing;

insert into public.batch_enrollments(school_id,batch_id,student_id,nomination_id,status,enrolled_by,enrolled_at)
select n.school_id,n.batch_id,s.id,n.id,'active',sm.profile_id,coalesce(n.reviewed_at,now())
from public.student_nominations n join public.students s on s.source_nomination_id=n.id
join public.school_memberships sm on sm.id=n.nominated_by_membership_id
where n.status='approved'
on conflict(batch_id,student_id) do nothing;

update public.student_nominations n set status='enrolled'
where n.status='approved' and exists (
  select 1 from public.batch_enrollments be where be.nomination_id=n.id and be.status='active'
);

-- Sixteen planned sessions per active batch; first five are completed.
insert into public.sessions(school_id,batch_id,session_number,topic,intended_outcome,planned_starts_at,
  planned_duration_minutes,actual_starts_at,actual_duration_minutes,status,delivered_outcome,created_by)
select b.school_id,b.id,n,
  (array['Introduction to Robotics and AI','Sensors and Actuators','Arduino Basics','Motor Control',
    'Obstacle Avoiding Robot','Line Following Robot','AI Basics and Applications','Mechanism Design',
    'Programming Logic','Robot Assembly','Testing and Iteration','Project Build I','Project Build II',
    'AI Concept Demo','Showcase Preparation','Final Showcase'])[n],
  'Students demonstrate the session concept through a hands-on activity.',
  (b.starts_on::timestamp + b.schedule_start_time + ((n-1)*interval '7 days')) at time zone b.timezone,150,
  case when n<=5 then (b.starts_on::timestamp+b.schedule_start_time+((n-1)*interval '7 days')) at time zone b.timezone end,
  case when n<=5 then 150 end,case when n<=5 then 'completed'::public.session_status else 'planned'::public.session_status end,
  case when n<=5 then (array['Robotics components identified','IR sensor demonstration completed','LED and buzzer activity completed',
    'Servo motor tested','Obstacle avoiding rover assembled'])[n] end,bt.trainer_profile_id
from public.batches b join public.batch_trainers bt on bt.batch_id=b.id and bt.is_lead
cross join generate_series(1,16) n where b.status='active'
on conflict(batch_id,session_number) do nothing;

insert into public.session_trainers(session_id,school_id,trainer_profile_id)
select s.id,s.school_id,bt.trainer_profile_id from public.sessions s
join public.batch_trainers bt on bt.batch_id=s.batch_id
on conflict do nothing;

insert into public.attendance_records(school_id,session_id,enrollment_id,status,participation_rating,
  activity_completed,recorded_by,recorded_at)
select se.school_id,se.id,be.id,
  case when (se.session_number+row_number() over(partition by se.id order by be.id))::int%11=0 then 'absent'::public.attendance_status
    when (se.session_number+row_number() over(partition by se.id order by be.id))::int%7=0 then 'late'::public.attendance_status
    else 'present'::public.attendance_status end,
  case when (se.session_number+row_number() over(partition by se.id order by be.id))::int%11=0 then null
    else 3+((se.session_number+row_number() over(partition by se.id order by be.id))::int%3) end,
  (se.session_number+row_number() over(partition by se.id order by be.id))::int%11<>0,bt.trainer_profile_id,coalesce(se.actual_starts_at,now())
from public.sessions se join public.batch_enrollments be on be.batch_id=se.batch_id and be.status='active'
join public.batch_trainers bt on bt.batch_id=se.batch_id and bt.is_lead where se.status='completed'
on conflict(session_id,enrollment_id) do nothing;

commit;

begin;

insert into public.student_project_progress(school_id,enrollment_id,project_id,status,evidence_summary,
  trainer_feedback,completed_at,updated_by)
select be.school_id,be.id,bp.project_id,
  case when p.sequence_number<=2 then 'completed'::public.project_progress_status
    when p.sequence_number=3 and (row_number() over(partition by be.batch_id order by be.id))::int%3<>0 then 'in_progress'::public.project_progress_status
    else 'not_started'::public.project_progress_status end,
  case when p.sequence_number<=2 then 'Activity demonstrated during the scheduled session.' end,
  case when p.sequence_number<=2 then 'Good collaboration and safe component handling.' end,
  case when p.sequence_number<=2 then now()-interval '7 days' end,bt.trainer_profile_id
from public.batch_enrollments be join public.batch_projects bp on bp.batch_id=be.batch_id
join public.projects p on p.id=bp.project_id join public.batch_trainers bt on bt.batch_id=be.batch_id and bt.is_lead
where be.status='active'
on conflict(enrollment_id,project_id) do nothing;

insert into public.trainer_notes(id,school_id,batch_id,session_id,author_profile_id,title,note,visibility,requires_school_action)
select ('80000000-0000-0000-0000-'||lpad(row_number() over(order by b.id)::text,12,'0'))::uuid,
  b.school_id,b.id,(select s.id from public.sessions s where s.batch_id=b.id and s.session_number=5),bt.trainer_profile_id,
  'Session 5 completed','Students successfully assembled the obstacle-avoiding robot. Most groups understood IR sensor logic; next session will reinforce coding and debugging.',
  'dashboard',false
from public.batches b join public.batch_trainers bt on bt.batch_id=b.id and bt.is_lead where b.status='active'
on conflict(id) do nothing;

insert into public.alerts(id,school_id,batch_id,alert_type,severity,title,message,action_url) values
('81000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','70000000-0000-0000-0000-000000000003','attendance_streak','warning','Attendance needs attention','Two students have attendance concerns across recent sessions.','/attendance?batch=PBD-8A'),
('81000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000001','70000000-0000-0000-0000-000000000004','consent_pending','info','Consent pending','A nomination is awaiting consent confirmation.','/nominations?batch=PBD-9A'),
('81000000-0000-0000-0000-000000000003','20000000-0000-0000-0000-000000000002','70000000-0000-0000-0000-000000000007','batch_schedule','warning','Batch progress review','Review delivery timing before the next committee meeting.','/batches/SIA-8A'),
('81000000-0000-0000-0000-000000000004','20000000-0000-0000-0000-000000000002','70000000-0000-0000-0000-000000000008','showcase','info','Showcase planning','Confirm the preliminary showcase date with school representatives.','/batches/SIA-9A')
on conflict(id) do nothing;

-- Link profiles for Auth users that already existed before this script ran.
update public.profiles p set auth_user_id=u.id,
  status=case when p.status='invited' then 'active'::public.account_status else p.status end,
  updated_at=now()
from auth.users u where lower(u.email)=p.email and (p.auth_user_id is null or p.auth_user_id=u.id);

-- SQL Editor/admins can use this manifest to create invitations in Auth > Users.
create or replace view public.demo_account_manifest with (security_invoker=true) as
select p.email,p.full_name,p.status,p.auth_user_id,
  coalesce(pr.role,sm.role) role,s.school_code,s.name school_name
from public.profiles p left join public.platform_roles pr on pr.profile_id=p.id
left join public.school_memberships sm on sm.profile_id=p.id
left join public.schools s on s.id=sm.school_id
where p.email like '%.demo' or p.email like '%@seedlore.demo'
order by coalesce(s.school_code,'SEEDLORE'),role,p.email;
revoke all on public.demo_account_manifest from public,anon;
grant select on public.demo_account_manifest to authenticated;

-- Deployment sanity report: expected demo counts and security coverage.
create or replace view public.setup_validation_report with (security_invoker=true) as
select 'schools' check_name,count(*)::text actual,'2' expected from public.schools
union all select 'active_batches',count(*)::text,'8' from public.batches where status='active'
union all select 'pipeline_batches',count(*)::text,'5' from public.batches where status='planning'
union all select 'classes_6_to_12',count(*)::text,'14' from public.school_classes
union all select 'teacher_class_assignments',count(*)::text,'42' from public.teacher_class_assignments where ended_at is null
union all select 'demo_enrollments',count(*)::text,'40' from public.batch_enrollments where status='active'
union all select 'planned_sessions',count(*)::text,'128' from public.sessions
union all select 'completed_sessions',count(*)::text,'40' from public.sessions where status='completed'
union all select 'rls_enabled_tables',count(*)::text,'23' from pg_catalog.pg_tables
  where schemaname='public' and rowsecurity and tablename in ('profiles','platform_roles','schools','school_memberships','academic_periods','school_classes',
    'teacher_class_assignments','courses','projects','batches','batch_teachers','batch_trainers','batch_projects','student_nominations','students',
    'batch_enrollments','sessions','session_trainers','attendance_records','student_project_progress','trainer_notes','alerts','audit_events');
revoke all on public.setup_validation_report from public,anon;
grant select on public.setup_validation_report to authenticated;

commit;

-- After success, create/invite the emails in public.demo_account_manifest through
-- Supabase Authentication > Users. For production use real email domains and MFA
-- for Seedlore Super Admin/Admin. Never put a secret/service key in browser code.

begin;

-- Final cross-tenant checks for class periods and dashboard alerts.
create or replace function private.validate_school_class()
returns trigger language plpgsql set search_path = '' as $$
declare v_school uuid;
begin
  select school_id into v_school from public.academic_periods where id=new.academic_period_id;
  if new.school_id <> v_school then raise exception 'Class and academic period must belong to the same school'; end if;
  return new;
end;
$$;
drop trigger if exists validate_school_class on public.school_classes;
create trigger validate_school_class before insert or update on public.school_classes
for each row execute function private.validate_school_class();

create or replace function private.validate_alert()
returns trigger language plpgsql set search_path = '' as $$
declare v_school uuid;
begin
  if new.batch_id is not null then
    select school_id into v_school from public.batches where id=new.batch_id;
    if new.school_id <> v_school then raise exception 'Alert and batch must belong to the same school'; end if;
  end if;
  return new;
end;
$$;
drop trigger if exists validate_alert on public.alerts;
create trigger validate_alert before insert or update on public.alerts for each row execute function private.validate_alert();

revoke all on all functions in schema private from public,anon,authenticated;

commit;

begin;

-- Atomic Super Admin school onboarding: school + academic period + initial classes.
create or replace function public.create_school_with_classes(
  p_school jsonb,
  p_period_starts_on date,
  p_period_ends_on date,
  p_grades smallint[] default array[6,7,8,9,10,11,12]::smallint[]
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid;
  v_school_id uuid;
  v_period_id uuid;
  v_grade smallint;
begin
  v_actor := private.current_profile_id();
  if v_actor is null or not private.has_platform_role(
    array['seedlore_super_admin']::public.app_role[]
  ) then
    raise exception 'Only Seedlore Super Admin may create schools';
  end if;

  if p_period_starts_on is null or p_period_ends_on is null
    or p_period_ends_on < p_period_starts_on then
    raise exception 'A valid academic period is required';
  end if;

  if p_grades is null or cardinality(p_grades) = 0
    or exists (select 1 from unnest(p_grades) g where g < 6 or g > 12) then
    raise exception 'Select at least one grade between 6 and 12';
  end if;

  insert into public.schools(
    school_code,name,campus_location,primary_contact_name,primary_contact_phone,
    primary_contact_email,academic_year_label,status,expected_student_capacity,
    operational_start_date,onboarding_notes,is_active,created_by
  ) values (
    upper(trim(p_school->>'school_code')),
    trim(p_school->>'name'),
    trim(p_school->>'campus_location'),
    nullif(trim(p_school->>'primary_contact_name'),''),
    nullif(trim(p_school->>'primary_contact_phone'),''),
    nullif(lower(trim(p_school->>'primary_contact_email')),''),
    trim(p_school->>'academic_year_label'),
    coalesce((p_school->>'status')::public.school_status,'identified'),
    coalesce((p_school->>'expected_student_capacity')::integer,0),
    nullif(p_school->>'operational_start_date','')::date,
    nullif(trim(p_school->>'onboarding_notes'),''),
    coalesce((p_school->>'is_active')::boolean,true),
    v_actor
  ) returning id into v_school_id;

  insert into public.academic_periods(
    school_id,academic_year,term_name,starts_on,ends_on,is_current
  ) values (
    v_school_id,trim(p_school->>'academic_year_label'),'Full Year',
    p_period_starts_on,p_period_ends_on,true
  ) returning id into v_period_id;

  foreach v_grade in array p_grades loop
    insert into public.school_classes(
      school_id,academic_period_id,grade,section
    ) values (v_school_id,v_period_id,v_grade,'A');
  end loop;

  return v_school_id;
end;
$$;

revoke all on function public.create_school_with_classes(jsonb,date,date,smallint[]) from public,anon;
grant execute on function public.create_school_with_classes(jsonb,date,date,smallint[]) to authenticated;

commit;

begin;

-- Super Admin-only deletion for empty/onboarding schools. Historical schools must be archived.
create or replace function public.delete_empty_school(p_school_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid;
begin
  v_actor := private.current_profile_id();
  if v_actor is null or not private.has_platform_role(
    array['seedlore_super_admin']::public.app_role[]
  ) then
    raise exception 'Only Seedlore Super Admin may delete schools';
  end if;

  perform 1 from public.schools where id = p_school_id for update;
  if not found then raise exception 'School not found'; end if;

  if exists (select 1 from public.batches where school_id = p_school_id)
    or exists (select 1 from public.students where school_id = p_school_id)
    or exists (select 1 from public.student_nominations where school_id = p_school_id) then
    raise exception 'School has operational history and must be archived instead';
  end if;

  delete from public.teacher_class_assignments where school_id = p_school_id;
  delete from public.school_classes where school_id = p_school_id;
  delete from public.academic_periods where school_id = p_school_id;
  delete from public.school_memberships where school_id = p_school_id;
  delete from public.schools where id = p_school_id;
end;
$$;

revoke all on function public.delete_empty_school(uuid) from public,anon;
grant execute on function public.delete_empty_school(uuid) to authenticated;

commit;

begin;

-- Dashboard roles may read non-sensitive academic period labels for filtering.
drop policy if exists periods_select on public.academic_periods;
create policy periods_select on public.academic_periods
for select to authenticated
using (private.can_access_school_dashboard(school_id));

-- Restore the selective helper permissions required by RLS after blanket revokes.
grant usage on schema private to authenticated;
grant execute on function private.current_profile_id() to authenticated;
grant execute on function private.has_platform_role(public.app_role[]) to authenticated;
grant execute on function private.has_school_role(uuid,public.app_role[]) to authenticated;
grant execute on function private.is_assigned_teacher_for_class(uuid) to authenticated;
grant execute on function private.is_assigned_teacher_for_batch(uuid) to authenticated;
grant execute on function private.is_assigned_trainer_for_batch(uuid) to authenticated;
grant execute on function private.can_access_school_dashboard(uuid) to authenticated;
grant execute on function private.can_operate_batch(uuid) to authenticated;

revoke all on schema private from anon;
revoke all on all functions in schema private from anon;

commit;
