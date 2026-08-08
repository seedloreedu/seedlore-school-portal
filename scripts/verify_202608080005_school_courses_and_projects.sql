/* Run after Stage 2. This script is read-only and raises on any failed invariant. */

do $$
begin
  if to_regclass('public.school_courses') is null
     or to_regclass('public.school_projects') is null then
    raise exception 'Verification failed: school course/project tables are missing';
  end if;

  if exists (
    select 1
    from public.school_projects sp
    join public.school_courses sc on sc.id = sp.school_course_id
    join public.projects p on p.id = sp.project_id
    where sp.school_id <> sc.school_id
       or p.course_id <> sc.course_id
  ) then
    raise exception 'Verification failed: a school project does not match its school course';
  end if;

  if exists (
    select 1
    from public.batches b
    where not exists (
      select 1 from public.school_courses sc
      where sc.school_id = b.school_id and sc.course_id = b.course_id
    )
  ) then
    raise exception 'Verification failed: an existing batch course lacks a school assignment';
  end if;

  if exists (
    select 1
    from public.batch_projects bp
    where not exists (
      select 1 from public.school_projects sp
      where sp.school_id = bp.school_id and sp.project_id = bp.project_id
    )
  ) then
    raise exception 'Verification failed: an existing batch project lacks a school assignment';
  end if;

  if exists (
    select 1 from public.school_courses
    where not is_active and archived_at is null
  ) or exists (
    select 1 from public.school_projects
    where not is_active and archived_at is null
  ) then
    raise exception 'Verification failed: an inactive assignment lacks an archive timestamp';
  end if;
end
$$;

select
  (select count(*) from public.courses) as catalog_courses,
  (select count(*) from public.projects) as catalog_projects,
  (select count(*) from public.school_courses) as school_course_assignments,
  (select count(*) from public.school_projects) as school_project_assignments,
  (select count(*) from public.batches) as batches,
  (select count(*) from public.batch_projects) as batch_project_links;

select
  s.school_code,
  c.course_code,
  c.name as course_name,
  sc.is_active as course_active_for_school,
  count(sp.id) filter (where sp.is_active) as active_school_projects
from public.school_courses sc
join public.schools s on s.id = sc.school_id
join public.courses c on c.id = sc.course_id
left join public.school_projects sp on sp.school_course_id = sc.id
group by s.school_code, c.course_code, c.name, sc.is_active
order by s.school_code, c.course_code;
