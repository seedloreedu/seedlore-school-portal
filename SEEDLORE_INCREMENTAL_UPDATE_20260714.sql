/*
  Seedlore Schools Portal - incremental operational update
  Date: 2026-07-14

  Run once in the Supabase SQL Editor for an existing database that already ran
  SEEDLORE_SUPABASE_SETUP.sql.

  Changes:
  - Only Super Admin may create schools.
  - Adds atomic school + academic period + initial classes onboarding RPC.
  - Makes school deletion audit-safe.
  - Adds checked Super Admin deletion for empty/onboarding schools.
  - Allows dashboard-authorized roles to read academic-period filter labels.
  - Restores selective private helper permissions required by RLS policies.
*/

begin;

drop policy if exists schools_insert on public.schools;
create policy schools_insert on public.schools
for insert to authenticated
with check (
  private.has_platform_role(
    array['seedlore_super_admin']::public.app_role[]
  )
);

-- Preserve school deletion audits without referencing the deleted school row.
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

-- RLS policies invoke these helpers as the authenticated database role.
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
