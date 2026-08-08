/* Shared catalog actions: assign an existing course or remove it from one school. */

begin;

create or replace function public.assign_course_to_school(
  p_school_id uuid,
  p_course_id uuid,
  p_include_projects boolean default true
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid;
  v_school_course_id uuid;
begin
  v_actor := private.current_profile_id();
  if v_actor is null or not private.has_platform_role(
    array['seedlore_super_admin']::public.app_role[]
  ) then
    raise exception 'Only Seedlore Super Admin may assign catalog courses';
  end if;

  if not exists (
    select 1 from public.schools where id = p_school_id and is_active
  ) then
    raise exception 'Course assignment requires an active school';
  end if;

  if not exists (
    select 1 from public.courses where id = p_course_id and is_active
  ) then
    raise exception 'Course assignment requires an active catalog course';
  end if;

  insert into public.school_courses(
    school_id, course_id, is_active, assigned_by, archived_at
  ) values (
    p_school_id, p_course_id, true, v_actor, null
  )
  on conflict (school_id, course_id) do update
  set is_active = true,
      assigned_by = excluded.assigned_by,
      archived_at = null
  returning id into v_school_course_id;

  if p_include_projects then
    insert into public.school_projects(
      school_id, school_course_id, project_id, is_active, assigned_by, archived_at
    )
    select
      p_school_id, v_school_course_id, p.id, true, v_actor, null
    from public.projects p
    where p.course_id = p_course_id and p.is_active
    on conflict (school_id, project_id) do update
    set school_course_id = excluded.school_course_id,
        is_active = true,
        assigned_by = excluded.assigned_by,
        archived_at = null;
  end if;

  return v_school_course_id;
end;
$$;

create or replace function public.remove_course_from_school(
  p_school_id uuid,
  p_course_id uuid
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid;
  v_school_course_id uuid;
  v_has_history boolean;
begin
  v_actor := private.current_profile_id();
  if v_actor is null or not private.has_platform_role(
    array['seedlore_super_admin']::public.app_role[]
  ) then
    raise exception 'Only Seedlore Super Admin may remove school courses';
  end if;

  select id into v_school_course_id
  from public.school_courses
  where school_id = p_school_id and course_id = p_course_id
  for update;

  if v_school_course_id is null then
    raise exception 'Course is not assigned to this school';
  end if;

  select exists (
    select 1 from public.batches b
    where b.school_id = p_school_id and b.course_id = p_course_id
  ) or exists (
    select 1
    from public.student_project_progress spp
    join public.projects p on p.id = spp.project_id
    where spp.school_id = p_school_id and p.course_id = p_course_id
  ) into v_has_history;

  if v_has_history then
    update public.school_courses
    set is_active = false,
        archived_at = coalesce(archived_at, now())
    where id = v_school_course_id;
    return 'archived';
  end if;

  delete from public.school_projects
  where school_course_id = v_school_course_id;

  delete from public.school_courses
  where id = v_school_course_id;

  return 'deleted';
end;
$$;

revoke all on function public.assign_course_to_school(uuid,uuid,boolean)
  from public, anon;
grant execute on function public.assign_course_to_school(uuid,uuid,boolean)
  to authenticated;

revoke all on function public.remove_course_from_school(uuid,uuid)
  from public, anon;
grant execute on function public.remove_course_from_school(uuid,uuid)
  to authenticated;

commit;
