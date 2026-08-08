/*
  Stage 1: school-managed class identities and multi-class batches.

  This is an expand/compatibility migration:
  - existing school_classes rows receive a stable school-prefixed class_code;
  - batch_classes adds the many-to-many relationship;
  - existing batches are backfilled without changing their IDs or operational data;
  - batches.class_id remains the required primary/legacy class until the UI migration.
*/

begin;

-- Record the pre-migration class IDs so the down script can refuse a destructive
-- rollback after new class records have been created through the future UI.
create table if not exists private.migration_202608080004_original_classes (
  class_id uuid primary key
);

insert into private.migration_202608080004_original_classes(class_id)
select sc.id from public.school_classes sc
on conflict (class_id) do nothing;

-- ---------------------------------------------------------------------------
-- School-managed class metadata and generated school-prefixed codes
-- ---------------------------------------------------------------------------

alter table public.school_classes
  add column if not exists class_code text,
  add column if not exists description text,
  add column if not exists archived_at timestamptz;

-- The requested Class V convention requires the class catalog to support Grade 5.
-- Use the standard school range I-XII; onboarding defaults may remain narrower.
alter table public.school_classes
  drop constraint if exists school_classes_grade_check;

alter table public.school_classes
  add constraint school_classes_grade_check check (grade between 1 and 12);

create or replace function private.school_class_code(
  p_school_id uuid,
  p_grade smallint,
  p_section text,
  p_description text default null
)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_school_code text;
  v_grade_code text;
  v_section_code text;
  v_description_code text;
begin
  select s.school_code into v_school_code
  from public.schools s
  where s.id = p_school_id;

  if v_school_code is null then
    raise exception 'Class requires an existing school';
  end if;

  v_grade_code := case p_grade
    when 1 then 'I' when 2 then 'II' when 3 then 'III' when 4 then 'IV'
    when 5 then 'V' when 6 then 'VI' when 7 then 'VII' when 8 then 'VIII'
    when 9 then 'IX' when 10 then 'X' when 11 then 'XI' when 12 then 'XII'
    else p_grade::text
  end;

  v_section_code := trim(both '-' from regexp_replace(
    upper(trim(p_section)), '[^A-Z0-9]+', '-', 'g'
  ));

  v_description_code := trim(both '-' from regexp_replace(
    upper(trim(coalesce(p_description, ''))), '[^A-Z0-9]+', '-', 'g'
  ));

  if v_section_code = '' then
    raise exception 'Class section must contain a letter or number';
  end if;

  return v_school_code || '-CLASS' || v_grade_code || '-' || v_section_code
    || case when v_description_code = '' then '' else '-' || v_description_code end;
end;
$$;

create or replace function private.set_school_class_code()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.section := trim(new.section);
  new.description := nullif(trim(new.description), '');
  new.class_code := private.school_class_code(
    new.school_id,
    new.grade,
    new.section,
    new.description
  );

  if new.is_active then
    new.archived_at := null;
  elsif new.archived_at is null then
    new.archived_at := now();
  end if;

  return new;
end;
$$;

drop trigger if exists set_school_class_code on public.school_classes;
create trigger set_school_class_code
before insert or update of school_id, grade, section, description, is_active
on public.school_classes
for each row execute function private.set_school_class_code();

-- Backfill existing records. Updating description invokes the code-generation trigger.
update public.school_classes
set description = description;

alter table public.school_classes
  alter column class_code set not null;

do $$
begin
  if not exists (
    select 1 from pg_catalog.pg_constraint
    where conname = 'school_class_code_format'
      and conrelid = 'public.school_classes'::regclass
  ) then
    alter table public.school_classes
      add constraint school_class_code_format
      check (class_code ~ '^[A-Z0-9_-]+$');
  end if;
end
$$;

-- The requested code omits the academic year, so uniqueness is scoped to a period.
create unique index if not exists school_class_code_period_unique
  on public.school_classes(school_id, academic_period_id, class_code);

create index if not exists school_classes_code_lookup
  on public.school_classes(school_id, class_code);

-- Only Super Admin manages the class catalog. Other access remains read-only and scoped.
drop policy if exists classes_manage on public.school_classes;
create policy classes_manage on public.school_classes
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

-- ---------------------------------------------------------------------------
-- Many-to-many batch/class eligibility
-- ---------------------------------------------------------------------------

create table if not exists public.batch_classes (
  batch_id uuid not null references public.batches(id) on delete cascade,
  school_id uuid not null references public.schools(id) on delete restrict,
  class_id uuid not null references public.school_classes(id) on delete restrict,
  assigned_by uuid references public.profiles(id) on delete set null,
  assigned_at timestamptz not null default now(),
  primary key (batch_id, class_id)
);

create index if not exists batch_classes_class_batch_idx
  on public.batch_classes(class_id, batch_id);

create index if not exists batch_classes_school_batch_idx
  on public.batch_classes(school_id, batch_id);

create or replace function private.validate_batch_class()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_batch_school uuid;
  v_batch_period uuid;
  v_class_school uuid;
  v_class_period uuid;
begin
  select b.school_id, b.academic_period_id
    into v_batch_school, v_batch_period
  from public.batches b
  where b.id = new.batch_id;

  select sc.school_id, sc.academic_period_id
    into v_class_school, v_class_period
  from public.school_classes sc
  where sc.id = new.class_id;

  if v_batch_school is null or v_class_school is null then
    raise exception 'Batch class requires an existing batch and class';
  end if;

  if new.school_id <> v_batch_school
     or new.school_id <> v_class_school
     or v_batch_period <> v_class_period then
    raise exception 'Batch and eligible class must belong to the same school and academic period';
  end if;

  return new;
end;
$$;

drop trigger if exists validate_batch_class on public.batch_classes;
create trigger validate_batch_class
before insert or update on public.batch_classes
for each row execute function private.validate_batch_class();

-- Copy the current single class into the new relationship without changing any batch.
insert into public.batch_classes(batch_id, school_id, class_id, assigned_by)
select b.id, b.school_id, b.class_id, b.created_by
from public.batches b
on conflict (batch_id, class_id) do nothing;

-- Keep the existing UI compatible: its class_id is treated as the batch's primary class.
create or replace function private.sync_batch_primary_class()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_link_count integer;
begin
  if tg_op = 'UPDATE' and new.class_id is distinct from old.class_id then
    select count(*) into v_link_count
    from public.batch_classes bc
    where bc.batch_id = new.id;

    -- A legacy single-class edit means replacement. For an already mixed batch,
    -- retain the old class unless the future UI explicitly removes that link.
    if v_link_count = 1 and exists (
      select 1 from public.batch_classes bc
      where bc.batch_id = new.id and bc.class_id = old.class_id
    ) then
      delete from public.batch_classes
      where batch_id = new.id and class_id = old.class_id;
    end if;
  end if;

  insert into public.batch_classes(batch_id, school_id, class_id, assigned_by)
  values (new.id, new.school_id, new.class_id, new.created_by)
  on conflict (batch_id, class_id)
  do update set school_id = excluded.school_id;

  return new;
end;
$$;

drop trigger if exists sync_batch_primary_class on public.batches;
create trigger sync_batch_primary_class
after insert or update of class_id, school_id, academic_period_id
on public.batches
for each row execute function private.sync_batch_primary_class();

create or replace function private.protect_primary_batch_class()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.batches b
    where b.id = old.batch_id and b.class_id = old.class_id
  ) then
    raise exception 'Cannot remove the primary class; select another primary class first';
  end if;
  return old;
end;
$$;

drop trigger if exists protect_primary_batch_class on public.batch_classes;
create trigger protect_primary_batch_class
before delete on public.batch_classes
for each row execute function private.protect_primary_batch_class();

alter table public.batch_classes enable row level security;
alter table public.batch_classes force row level security;
revoke all on public.batch_classes from anon;
grant select, insert, update, delete on public.batch_classes to authenticated;

drop policy if exists batch_classes_select on public.batch_classes;
create policy batch_classes_select on public.batch_classes
for select to authenticated
using (
  private.has_platform_role(
    array['seedlore_super_admin','seedlore_admin']::public.app_role[]
  )
  or private.is_assigned_teacher_for_batch(batch_id)
  or private.is_assigned_trainer_for_batch(batch_id)
);

drop policy if exists batch_classes_manage on public.batch_classes;
create policy batch_classes_manage on public.batch_classes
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

-- Trainers may read every class made eligible for one of their assigned batches.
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
    from public.batch_classes bc
    join public.batch_trainers bt on bt.batch_id = bc.batch_id
    where bc.class_id = school_classes.id
      and bt.trainer_profile_id = private.current_profile_id()
  )
);

-- ---------------------------------------------------------------------------
-- Update validation to use the eligible-class collection
-- ---------------------------------------------------------------------------

create or replace function private.validate_batch_teacher()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_school uuid;
  v_member_school uuid;
begin
  select b.school_id into v_school
  from public.batches b
  where b.id = new.batch_id;

  select sm.school_id into v_member_school
  from public.school_memberships sm
  where sm.id = new.teacher_membership_id
    and sm.role = 'school_teacher'
    and sm.status in ('active','invited');

  if v_member_school is null
     or new.school_id <> v_school
     or new.school_id <> v_member_school then
    raise exception 'Batch teacher must be a School Teacher in the batch school';
  end if;

  if not exists (
    select 1
    from public.batch_classes bc
    join public.teacher_class_assignments tca
      on tca.class_id = bc.class_id
     and tca.teacher_membership_id = new.teacher_membership_id
     and tca.ended_at is null
    where bc.batch_id = new.batch_id
  ) then
    raise exception 'Batch teacher must be assigned to at least one eligible batch class';
  end if;

  return new;
end;
$$;

create or replace function private.validate_nomination()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_school uuid;
  v_member_school uuid;
begin
  select b.school_id into v_school
  from public.batches b
  where b.id = new.batch_id;

  select sm.school_id into v_member_school
  from public.school_memberships sm
  where sm.id = new.nominated_by_membership_id
    and sm.role = 'school_teacher'
    and sm.status = 'active'
    and sm.ended_at is null;

  if v_member_school is null
     or new.school_id <> v_school
     or new.school_id <> v_member_school then
    raise exception 'Nomination school, batch and nominating teacher do not match';
  end if;

  if not exists (
    select 1 from public.batch_classes bc
    where bc.batch_id = new.batch_id
      and bc.school_id = new.school_id
      and bc.class_id = new.class_id
  ) then
    raise exception 'Student class is not eligible for this batch';
  end if;

  if not exists (
    select 1 from public.batch_teachers bt
    where bt.batch_id = new.batch_id
      and bt.teacher_membership_id = new.nominated_by_membership_id
  ) then
    raise exception 'Only a teacher assigned to the batch may nominate a student';
  end if;

  if not exists (
    select 1 from public.teacher_class_assignments tca
    where tca.class_id = new.class_id
      and tca.teacher_membership_id = new.nominated_by_membership_id
      and tca.ended_at is null
  ) then
    raise exception 'Teacher may nominate only from a class assigned to that teacher';
  end if;

  if new.status = 'submitted' and new.submitted_at is null then
    new.submitted_at := now();
  end if;

  if new.status = 'enrolled' and not exists (
    select 1 from public.batch_enrollments be
    where be.nomination_id = new.id and be.status = 'active'
  ) then
    raise exception 'Use approve_and_enroll_nomination to create an enrolled nomination';
  end if;

  return new;
end;
$$;

create or replace function private.enforce_enrollment_capacity()
returns trigger
language plpgsql
set search_path = ''
as $$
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

  if not found then
    raise exception 'Batch does not exist';
  end if;

  select s.school_id, s.class_id
    into v_student_school, v_student_class
  from public.students s
  where s.id = new.student_id;

  if new.school_id <> v_batch.school_id
     or new.school_id <> v_student_school then
    raise exception 'Enrollment school must match the student and batch';
  end if;

  if not exists (
    select 1 from public.batch_classes bc
    where bc.batch_id = new.batch_id
      and bc.school_id = new.school_id
      and bc.class_id = v_student_class
  ) then
    raise exception 'Student class is not eligible for this batch';
  end if;

  if new.status = 'active'
     and (tg_op = 'INSERT' or old.status <> 'active')
     and not exists (
       select 1 from public.batch_enrollments be
       where be.batch_id = new.batch_id
         and be.student_id = new.student_id
         and be.id <> new.id
     ) then
    select count(*) into v_count
    from public.batch_enrollments be
    where be.batch_id = new.batch_id
      and be.status = 'active'
      and (tg_op = 'INSERT' or be.id <> new.id);

    if v_count >= v_batch.max_capacity then
      raise exception 'Batch % is full (% seats)', v_batch.batch_code, v_batch.max_capacity;
    end if;
  end if;

  return new;
end;
$$;

-- Recreate trigger bindings explicitly after replacing the functions.
drop trigger if exists validate_batch_teacher on public.batch_teachers;
create trigger validate_batch_teacher
before insert or update on public.batch_teachers
for each row execute function private.validate_batch_teacher();

drop trigger if exists validate_nomination on public.student_nominations;
create trigger validate_nomination
before insert or update on public.student_nominations
for each row execute function private.validate_nomination();

drop trigger if exists enforce_enrollment_capacity on public.batch_enrollments;
create trigger enforce_enrollment_capacity
before insert or update of status, batch_id, student_id
on public.batch_enrollments
for each row execute function private.enforce_enrollment_capacity();

-- Add the new operational relationship and class catalog changes to the audit trail.
drop trigger if exists capture_audit_event on public.school_classes;
create trigger capture_audit_event
after insert or update or delete on public.school_classes
for each row execute function private.capture_audit_event();

drop trigger if exists capture_audit_event on public.batch_classes;
create trigger capture_audit_event
after insert or update or delete on public.batch_classes
for each row execute function private.capture_audit_event();

revoke all on function private.school_class_code(uuid,smallint,text,text)
  from public, anon, authenticated;
revoke all on function private.set_school_class_code()
  from public, anon, authenticated;
revoke all on function private.validate_batch_class()
  from public, anon, authenticated;
revoke all on function private.sync_batch_primary_class()
  from public, anon, authenticated;
revoke all on function private.protect_primary_batch_class()
  from public, anon, authenticated;

commit;
