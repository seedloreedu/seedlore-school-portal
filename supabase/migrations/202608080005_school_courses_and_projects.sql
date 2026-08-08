/*
  Stage 2: assign catalog courses and projects to schools.

  The existing courses/projects tables remain the learning catalog, preserving all
  batch and progress foreign keys. School assignment tables determine which catalog
  items are available to each school. A school-specific variation is represented by
  a distinct catalog record assigned only to that school.
*/

begin;

-- Record the pre-migration catalog so the guarded down script can detect later use.
create table if not exists private.migration_202608080005_original_schools (
  school_id uuid primary key
);
create table if not exists private.migration_202608080005_original_courses (
  course_id uuid primary key
);
create table if not exists private.migration_202608080005_original_projects (
  project_id uuid primary key
);

insert into private.migration_202608080005_original_schools(school_id)
select id from public.schools on conflict (school_id) do nothing;

insert into private.migration_202608080005_original_courses(course_id)
select id from public.courses on conflict (course_id) do nothing;

insert into private.migration_202608080005_original_projects(project_id)
select id from public.projects on conflict (project_id) do nothing;

-- ---------------------------------------------------------------------------
-- School course and project availability
-- ---------------------------------------------------------------------------

create table if not exists public.school_courses (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete restrict,
  course_id uuid not null references public.courses(id) on delete restrict,
  is_active boolean not null default true,
  assigned_by uuid references public.profiles(id) on delete set null,
  assigned_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz,
  constraint school_course_unique unique (school_id, course_id),
  constraint school_course_archive_consistent check (
    is_active or archived_at is not null
  )
);

create table if not exists public.school_projects (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete restrict,
  school_course_id uuid not null references public.school_courses(id) on delete restrict,
  project_id uuid not null references public.projects(id) on delete restrict,
  is_active boolean not null default true,
  assigned_by uuid references public.profiles(id) on delete set null,
  assigned_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz,
  constraint school_project_unique unique (school_id, project_id),
  constraint school_project_archive_consistent check (
    is_active or archived_at is not null
  )
);

create index if not exists school_courses_school_active_idx
  on public.school_courses(school_id, is_active, course_id);
create index if not exists school_projects_school_active_idx
  on public.school_projects(school_id, is_active, project_id);
create index if not exists school_projects_course_idx
  on public.school_projects(school_course_id, is_active);

create or replace function private.validate_school_course()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_school_active boolean;
  v_course_active boolean;
begin
  select s.is_active into v_school_active
  from public.schools s where s.id = new.school_id;

  select c.is_active into v_course_active
  from public.courses c where c.id = new.course_id;

  if v_school_active is null or v_course_active is null then
    raise exception 'School course requires an existing school and course';
  end if;

  if new.is_active and (not v_school_active or not v_course_active) then
    raise exception 'An active school course requires an active school and course';
  end if;

  if new.is_active then
    new.archived_at := null;
  elsif new.archived_at is null then
    new.archived_at := now();
  end if;

  return new;
end;
$$;

create or replace function private.validate_school_project()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_course_school uuid;
  v_course_id uuid;
  v_course_active boolean;
  v_project_course uuid;
  v_project_active boolean;
begin
  select sc.school_id, sc.course_id, sc.is_active
    into v_course_school, v_course_id, v_course_active
  from public.school_courses sc
  where sc.id = new.school_course_id;

  select p.course_id, p.is_active
    into v_project_course, v_project_active
  from public.projects p
  where p.id = new.project_id;

  if v_course_school is null or v_project_course is null then
    raise exception 'School project requires an existing school course and project';
  end if;

  if new.school_id <> v_course_school or v_project_course <> v_course_id then
    raise exception 'School project must match the assigned school course';
  end if;

  if new.is_active and (not v_course_active or not v_project_active) then
    raise exception 'An active school project requires an active school course and project';
  end if;

  if new.is_active then
    new.archived_at := null;
  elsif new.archived_at is null then
    new.archived_at := now();
  end if;

  return new;
end;
$$;

drop trigger if exists validate_school_course on public.school_courses;
create trigger validate_school_course
before insert or update on public.school_courses
for each row execute function private.validate_school_course();

drop trigger if exists validate_school_project on public.school_projects;
create trigger validate_school_project
before insert or update on public.school_projects
for each row execute function private.validate_school_project();

-- Preserve current behavior until the UI supports assignment management: every
-- existing catalog course/project is initially available to every existing school.
insert into public.school_courses(
  school_id, course_id, is_active, assigned_by, archived_at
)
select
  s.id,
  c.id,
  s.is_active and c.is_active,
  s.created_by,
  case when s.is_active and c.is_active then null else now() end
from public.schools s
cross join public.courses c
on conflict (school_id, course_id) do nothing;

insert into public.school_projects(
  school_id, school_course_id, project_id, is_active, assigned_by, archived_at
)
select
  sc.school_id,
  sc.id,
  p.id,
  sc.is_active and p.is_active,
  sc.assigned_by,
  case when sc.is_active and p.is_active then null else now() end
from public.school_courses sc
join public.projects p on p.course_id = sc.course_id
on conflict (school_id, project_id) do nothing;

-- Save the exact initial assignment state for a loss-preventing rollback check.
create table if not exists private.migration_202608080005_original_school_courses (
  school_id uuid not null,
  course_id uuid not null,
  is_active boolean not null,
  primary key (school_id, course_id)
);
create table if not exists private.migration_202608080005_original_school_projects (
  school_id uuid not null,
  project_id uuid not null,
  is_active boolean not null,
  primary key (school_id, project_id)
);

insert into private.migration_202608080005_original_school_courses(
  school_id, course_id, is_active
)
select school_id, course_id, is_active from public.school_courses
on conflict (school_id, course_id) do nothing;

insert into private.migration_202608080005_original_school_projects(
  school_id, project_id, is_active
)
select school_id, project_id, is_active from public.school_projects
on conflict (school_id, project_id) do nothing;

-- ---------------------------------------------------------------------------
-- Archiving and guarded hard deletion
-- ---------------------------------------------------------------------------

create or replace function private.archive_school_course_projects()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.is_active and not new.is_active then
    update public.school_projects
    set is_active = false,
        archived_at = coalesce(archived_at, now())
    where school_course_id = new.id and is_active;
  end if;
  return new;
end;
$$;

drop trigger if exists archive_school_course_projects on public.school_courses;
create trigger archive_school_course_projects
after update of is_active on public.school_courses
for each row execute function private.archive_school_course_projects();

create or replace function private.protect_used_school_course()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.batches b
    where b.school_id = old.school_id and b.course_id = old.course_id
  ) then
    raise exception 'Course is used by a school batch and must be archived instead';
  end if;
  return old;
end;
$$;

create or replace function private.protect_used_school_project()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.batch_projects bp
    where bp.school_id = old.school_id and bp.project_id = old.project_id
  ) or exists (
    select 1 from public.student_project_progress spp
    where spp.school_id = old.school_id and spp.project_id = old.project_id
  ) then
    raise exception 'Project has operational history and must be archived instead';
  end if;
  return old;
end;
$$;

drop trigger if exists protect_used_school_course on public.school_courses;
create trigger protect_used_school_course
before delete on public.school_courses
for each row execute function private.protect_used_school_course();

drop trigger if exists protect_used_school_project on public.school_projects;
create trigger protect_used_school_project
before delete on public.school_projects
for each row execute function private.protect_used_school_project();

-- ---------------------------------------------------------------------------
-- Batch validation now enforces school availability
-- ---------------------------------------------------------------------------

create or replace function private.validate_batch()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_school uuid;
  v_period uuid;
begin
  select sc.school_id, sc.academic_period_id
    into v_school, v_period
  from public.school_classes sc
  where sc.id = new.class_id;

  if new.school_id <> v_school or new.academic_period_id <> v_period then
    raise exception 'Batch school, primary class and academic period do not match';
  end if;

  if tg_op = 'INSERT'
     or new.school_id is distinct from old.school_id
     or new.course_id is distinct from old.course_id then
    if not exists (
      select 1 from public.school_courses sc
      where sc.school_id = new.school_id
        and sc.course_id = new.course_id
        and sc.is_active
        and sc.archived_at is null
    ) then
      raise exception 'Batch course is not active for this school';
    end if;
  end if;

  if not exists (
    select 1 from public.platform_roles
    where profile_id = new.created_by
      and role in ('seedlore_super_admin','seedlore_admin')
  ) then
    raise exception 'Only Seedlore Super Admin/Admin profiles may create batches';
  end if;

  return new;
end;
$$;

create or replace function private.validate_batch_project()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_school uuid;
  v_course uuid;
  v_project_course uuid;
begin
  select b.school_id, b.course_id
    into v_school, v_course
  from public.batches b
  where b.id = new.batch_id;

  select p.course_id into v_project_course
  from public.projects p
  where p.id = new.project_id;

  if new.school_id <> v_school or v_project_course <> v_course then
    raise exception 'Batch project must belong to the batch course and school';
  end if;

  if not exists (
    select 1 from public.school_projects sp
    join public.school_courses sc on sc.id = sp.school_course_id
    where sp.school_id = new.school_id
      and sp.project_id = new.project_id
      and sp.is_active
      and sp.archived_at is null
      and sc.course_id = v_course
      and sc.is_active
      and sc.archived_at is null
  ) then
    raise exception 'Batch project is not active for this school';
  end if;

  return new;
end;
$$;

drop trigger if exists validate_batch on public.batches;
create trigger validate_batch
before insert or update on public.batches
for each row execute function private.validate_batch();

drop trigger if exists validate_batch_project on public.batch_projects;
create trigger validate_batch_project
before insert or update on public.batch_projects
for each row execute function private.validate_batch_project();

-- ---------------------------------------------------------------------------
-- RLS, grants, timestamps and audit
-- ---------------------------------------------------------------------------

alter table public.school_courses enable row level security;
alter table public.school_courses force row level security;
alter table public.school_projects enable row level security;
alter table public.school_projects force row level security;

revoke all on public.school_courses from anon;
revoke all on public.school_projects from anon;
grant select, insert, update, delete on public.school_courses to authenticated;
grant select, insert, update, delete on public.school_projects to authenticated;

drop policy if exists school_courses_select on public.school_courses;
create policy school_courses_select on public.school_courses
for select to authenticated
using (private.can_access_school_dashboard(school_id));

drop policy if exists school_courses_manage on public.school_courses;
create policy school_courses_manage on public.school_courses
for all to authenticated
using (
  private.has_platform_role(
    array['seedlore_super_admin']::public.app_role[]
  )
)
with check (
  private.has_platform_role(
    array['seedlore_super_admin']::public.app_role[]
  )
);

drop policy if exists school_projects_select on public.school_projects;
create policy school_projects_select on public.school_projects
for select to authenticated
using (private.can_access_school_dashboard(school_id));

drop policy if exists school_projects_manage on public.school_projects;
create policy school_projects_manage on public.school_projects
for all to authenticated
using (
  private.has_platform_role(
    array['seedlore_super_admin']::public.app_role[]
  )
)
with check (
  private.has_platform_role(
    array['seedlore_super_admin']::public.app_role[]
  )
);

-- Only Super Admin creates, edits, archives or deletes catalog definitions.
drop policy if exists courses_manage on public.courses;
create policy courses_manage on public.courses
for all to authenticated
using (
  private.has_platform_role(
    array['seedlore_super_admin']::public.app_role[]
  )
)
with check (
  private.has_platform_role(
    array['seedlore_super_admin']::public.app_role[]
  )
);

drop policy if exists projects_manage on public.projects;
create policy projects_manage on public.projects
for all to authenticated
using (
  private.has_platform_role(
    array['seedlore_super_admin']::public.app_role[]
  )
)
with check (
  private.has_platform_role(
    array['seedlore_super_admin']::public.app_role[]
  )
);

drop trigger if exists touch_updated_at on public.school_courses;
create trigger touch_updated_at
before update on public.school_courses
for each row execute function private.touch_updated_at();

drop trigger if exists touch_updated_at on public.school_projects;
create trigger touch_updated_at
before update on public.school_projects
for each row execute function private.touch_updated_at();

drop trigger if exists capture_audit_event on public.school_courses;
create trigger capture_audit_event
after insert or update or delete on public.school_courses
for each row execute function private.capture_audit_event();

drop trigger if exists capture_audit_event on public.school_projects;
create trigger capture_audit_event
after insert or update or delete on public.school_projects
for each row execute function private.capture_audit_event();

revoke all on function private.validate_school_course()
  from public, anon, authenticated;
revoke all on function private.validate_school_project()
  from public, anon, authenticated;
revoke all on function private.archive_school_course_projects()
  from public, anon, authenticated;
revoke all on function private.protect_used_school_course()
  from public, anon, authenticated;
revoke all on function private.protect_used_school_project()
  from public, anon, authenticated;

commit;
