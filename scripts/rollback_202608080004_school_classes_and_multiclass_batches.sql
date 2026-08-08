/*
  Guarded rollback for 202608080004_school_classes_and_multiclass_batches.sql.

  Run only if Stage 1 has been committed and must be removed. It deliberately
  refuses to run after new classes or real mixed-class operational data exist.
*/

begin;

do $$
begin
  if to_regclass('private.migration_202608080004_original_classes') is null then
    raise exception 'Rollback stopped: the Stage 1 class backup marker is missing';
  end if;

  if exists (
    select 1
    from public.school_classes sc
    where not exists (
      select 1
      from private.migration_202608080004_original_classes original
      where original.class_id = sc.id
    )
  ) then
    raise exception 'Rollback stopped: new class records exist';
  end if;

  if exists (
    select 1
    from public.batch_classes bc
    join public.batches b on b.id = bc.batch_id
    where bc.class_id <> b.class_id
  ) then
    raise exception 'Rollback stopped: at least one batch has additional eligible classes';
  end if;

  if exists (
    select 1
    from public.student_nominations n
    join public.batches b on b.id = n.batch_id
    where n.class_id <> b.class_id
  ) then
    raise exception 'Rollback stopped: mixed-class nominations already exist';
  end if;

  if exists (
    select 1
    from public.batch_enrollments be
    join public.batches b on b.id = be.batch_id
    join public.students s on s.id = be.student_id
    where s.class_id <> b.class_id
  ) then
    raise exception 'Rollback stopped: mixed-class enrollments already exist';
  end if;

  if exists (
    select 1 from public.school_classes
    where nullif(trim(description), '') is not null
  ) then
    raise exception 'Rollback stopped: class descriptions would be lost';
  end if;

  if exists (
    select 1 from public.school_classes where grade < 6
  ) then
    raise exception 'Rollback stopped: Grade I-V class records require the expanded grade range';
  end if;
end
$$;

-- Restore the original single-class validation rules.
create or replace function private.validate_batch_teacher()
returns trigger language plpgsql set search_path = '' as $$
declare v_school uuid; v_class uuid; v_member_school uuid;
begin
  select school_id, class_id into v_school, v_class
  from public.batches where id = new.batch_id;

  select school_id into v_member_school
  from public.school_memberships
  where id = new.teacher_membership_id
    and role = 'school_teacher'
    and status in ('active','invited');

  if v_member_school is null
     or new.school_id <> v_school
     or new.school_id <> v_member_school then
    raise exception 'Batch teacher must be a School Teacher in the batch school';
  end if;

  if not exists (
    select 1 from public.teacher_class_assignments
    where class_id = v_class
      and teacher_membership_id = new.teacher_membership_id
      and ended_at is null
  ) then
    raise exception 'Batch teacher must first be assigned to the batch class';
  end if;

  return new;
end;
$$;

create or replace function private.validate_nomination()
returns trigger language plpgsql set search_path = '' as $$
declare v_school uuid; v_class uuid; v_member_school uuid;
begin
  select school_id, class_id into v_school, v_class
  from public.batches where id = new.batch_id;

  select school_id into v_member_school
  from public.school_memberships
  where id = new.nominated_by_membership_id
    and role = 'school_teacher'
    and status = 'active'
    and ended_at is null;

  if v_member_school is null
     or new.school_id <> v_school
     or new.school_id <> v_member_school
     or new.class_id <> v_class then
    raise exception 'Nomination school, class, batch and nominating teacher do not match';
  end if;

  if not exists (
    select 1 from public.batch_teachers
    where batch_id = new.batch_id
      and teacher_membership_id = new.nominated_by_membership_id
  ) then
    raise exception 'Only a teacher assigned to the batch may nominate a student';
  end if;

  if new.status = 'submitted' and new.submitted_at is null then
    new.submitted_at := now();
  end if;

  if new.status = 'enrolled' and not exists (
    select 1 from public.batch_enrollments
    where nomination_id = new.id and status = 'active'
  ) then
    raise exception 'Use approve_and_enroll_nomination to create an enrolled nomination';
  end if;

  return new;
end;
$$;

create or replace function private.enforce_enrollment_capacity()
returns trigger language plpgsql set search_path = '' as $$
declare
  v_batch public.batches%rowtype;
  v_student_school uuid;
  v_student_class uuid;
  v_count integer;
begin
  select * into v_batch
  from public.batches
  where id = new.batch_id
  for update;

  if not found then raise exception 'Batch does not exist'; end if;

  select school_id, class_id into v_student_school, v_student_class
  from public.students where id = new.student_id;

  if new.school_id <> v_batch.school_id
     or new.school_id <> v_student_school
     or v_student_class <> v_batch.class_id then
    raise exception 'Enrollment school/class must match the student and batch';
  end if;

  if new.status = 'active'
     and (tg_op = 'INSERT' or old.status <> 'active')
     and not exists (
       select 1 from public.batch_enrollments
       where batch_id = new.batch_id
         and student_id = new.student_id
         and id <> new.id
     ) then
    select count(*) into v_count
    from public.batch_enrollments
    where batch_id = new.batch_id
      and status = 'active'
      and (tg_op = 'INSERT' or id <> new.id);

    if v_count >= v_batch.max_capacity then
      raise exception 'Batch % is full (% seats)', v_batch.batch_code, v_batch.max_capacity;
    end if;
  end if;

  return new;
end;
$$;

drop policy if exists classes_select on public.school_classes;
create policy classes_select on public.school_classes
for select to authenticated
using (
  private.has_platform_role(
    array['seedlore_super_admin','seedlore_admin']::public.app_role[]
  )
  or private.is_assigned_teacher_for_class(id)
  or exists (
    select 1
    from public.batches b
    join public.batch_trainers bt on bt.batch_id = b.id
    where b.class_id = school_classes.id
      and bt.trainer_profile_id = private.current_profile_id()
  )
);

drop policy if exists classes_manage on public.school_classes;
create policy classes_manage on public.school_classes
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

drop trigger if exists capture_audit_event on public.batch_classes;
drop trigger if exists protect_primary_batch_class on public.batch_classes;
drop trigger if exists validate_batch_class on public.batch_classes;
drop trigger if exists sync_batch_primary_class on public.batches;

drop policy if exists batch_classes_manage on public.batch_classes;
drop policy if exists batch_classes_select on public.batch_classes;
drop table public.batch_classes;

drop trigger if exists capture_audit_event on public.school_classes;
drop trigger if exists set_school_class_code on public.school_classes;

drop function if exists private.protect_primary_batch_class();
drop function if exists private.sync_batch_primary_class();
drop function if exists private.validate_batch_class();
drop function if exists private.set_school_class_code();
drop function if exists private.school_class_code(uuid,smallint,text,text);

drop index if exists public.school_classes_code_lookup;
drop index if exists public.school_class_code_period_unique;

alter table public.school_classes
  drop constraint if exists school_class_code_format,
  drop column if exists archived_at,
  drop column if exists description,
  drop column if exists class_code;

alter table public.school_classes
  drop constraint if exists school_classes_grade_check;

alter table public.school_classes
  add constraint school_classes_grade_check check (grade between 6 and 12);

drop table private.migration_202608080004_original_classes;

commit;
