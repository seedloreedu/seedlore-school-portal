/*
  Guarded rollback for 202608080005_school_courses_and_projects.sql.
  It refuses to discard any course/project/school or assignment changes made later.
*/

begin;

do $$
begin
  if to_regclass('private.migration_202608080005_original_schools') is null
     or to_regclass('private.migration_202608080005_original_courses') is null
     or to_regclass('private.migration_202608080005_original_projects') is null
     or to_regclass('private.migration_202608080005_original_school_courses') is null
     or to_regclass('private.migration_202608080005_original_school_projects') is null then
    raise exception 'Rollback stopped: Stage 2 backup markers are missing';
  end if;

  if exists (
    (select id from public.schools
     except select school_id from private.migration_202608080005_original_schools)
    union all
    (select school_id from private.migration_202608080005_original_schools
     except select id from public.schools)
  ) then
    raise exception 'Rollback stopped: the school catalog changed after Stage 2';
  end if;

  if exists (
    (select id from public.courses
     except select course_id from private.migration_202608080005_original_courses)
    union all
    (select course_id from private.migration_202608080005_original_courses
     except select id from public.courses)
  ) then
    raise exception 'Rollback stopped: the course catalog changed after Stage 2';
  end if;

  if exists (
    (select id from public.projects
     except select project_id from private.migration_202608080005_original_projects)
    union all
    (select project_id from private.migration_202608080005_original_projects
     except select id from public.projects)
  ) then
    raise exception 'Rollback stopped: the project catalog changed after Stage 2';
  end if;

  if exists (
    (select school_id, course_id, is_active from public.school_courses
     except
     select school_id, course_id, is_active
     from private.migration_202608080005_original_school_courses)
    union all
    (select school_id, course_id, is_active
     from private.migration_202608080005_original_school_courses
     except
     select school_id, course_id, is_active from public.school_courses)
  ) then
    raise exception 'Rollback stopped: school course assignments changed after Stage 2';
  end if;

  if exists (
    (select school_id, project_id, is_active from public.school_projects
     except
     select school_id, project_id, is_active
     from private.migration_202608080005_original_school_projects)
    union all
    (select school_id, project_id, is_active
     from private.migration_202608080005_original_school_projects
     except
     select school_id, project_id, is_active from public.school_projects)
  ) then
    raise exception 'Rollback stopped: school project assignments changed after Stage 2';
  end if;
end
$$;

-- Restore the original global-catalog batch validation.
create or replace function private.validate_batch()
returns trigger language plpgsql set search_path = '' as $$
declare v_school uuid; v_period uuid;
begin
  select school_id, academic_period_id into v_school, v_period
  from public.school_classes where id = new.class_id;

  if new.school_id <> v_school or new.academic_period_id <> v_period then
    raise exception 'Batch school, class and academic period do not match';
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
returns trigger language plpgsql set search_path = '' as $$
declare v_school uuid; v_course uuid; v_project_course uuid;
begin
  select school_id, course_id into v_school, v_course
  from public.batches where id = new.batch_id;

  select course_id into v_project_course
  from public.projects where id = new.project_id;

  if new.school_id <> v_school or v_project_course <> v_course then
    raise exception 'Batch project must belong to the batch course and school';
  end if;

  return new;
end;
$$;

drop policy if exists courses_manage on public.courses;
create policy courses_manage on public.courses
for all to authenticated
using (
  private.has_platform_role(
    array['seedlore_super_admin','seedlore_admin']::public.app_role[]
  )
)
with check (
  private.has_platform_role(
    array['seedlore_super_admin','seedlore_admin']::public.app_role[]
  )
);

drop policy if exists projects_manage on public.projects;
create policy projects_manage on public.projects
for all to authenticated
using (
  private.has_platform_role(
    array['seedlore_super_admin','seedlore_admin']::public.app_role[]
  )
)
with check (
  private.has_platform_role(
    array['seedlore_super_admin','seedlore_admin']::public.app_role[]
  )
);

drop trigger if exists capture_audit_event on public.school_projects;
drop trigger if exists touch_updated_at on public.school_projects;
drop trigger if exists protect_used_school_project on public.school_projects;
drop trigger if exists validate_school_project on public.school_projects;

drop trigger if exists capture_audit_event on public.school_courses;
drop trigger if exists touch_updated_at on public.school_courses;
drop trigger if exists protect_used_school_course on public.school_courses;
drop trigger if exists archive_school_course_projects on public.school_courses;
drop trigger if exists validate_school_course on public.school_courses;

drop policy if exists school_projects_manage on public.school_projects;
drop policy if exists school_projects_select on public.school_projects;
drop policy if exists school_courses_manage on public.school_courses;
drop policy if exists school_courses_select on public.school_courses;

drop table public.school_projects;
drop table public.school_courses;

drop function if exists private.protect_used_school_project();
drop function if exists private.protect_used_school_course();
drop function if exists private.archive_school_course_projects();
drop function if exists private.validate_school_project();
drop function if exists private.validate_school_course();

drop table private.migration_202608080005_original_school_projects;
drop table private.migration_202608080005_original_school_courses;
drop table private.migration_202608080005_original_projects;
drop table private.migration_202608080005_original_courses;
drop table private.migration_202608080005_original_schools;

commit;
