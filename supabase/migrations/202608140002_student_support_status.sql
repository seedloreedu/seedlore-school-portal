begin;

create table if not exists public.student_support_updates (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete restrict,
  batch_id uuid not null references public.batches(id) on delete restrict,
  enrollment_id uuid not null references public.batch_enrollments(id) on delete restrict,
  attention_level text not null check (attention_level in ('on_track','monitor','support_needed','priority','resolved')),
  reasons text[] not null default '{}',
  note text,
  follow_up_date date,
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  constraint support_update_note_not_blank check (note is null or nullif(trim(note),'') is not null),
  constraint support_update_reasons_required check (
    attention_level in ('on_track','resolved') or cardinality(reasons) > 0
  )
);

create index if not exists idx_student_support_latest
  on public.student_support_updates(enrollment_id,created_at desc);
create index if not exists idx_student_support_school_level
  on public.student_support_updates(school_id,attention_level,created_at desc);

create or replace function private.validate_student_support_update()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_school uuid;
  v_batch uuid;
begin
  select school_id,batch_id
    into v_school,v_batch
  from public.batch_enrollments
  where id=new.enrollment_id;

  if v_school is null or new.school_id<>v_school or new.batch_id<>v_batch then
    raise exception 'Student support update must match its enrollment school and batch';
  end if;

  if new.created_by<>private.current_profile_id() then
    raise exception 'Student support update author must match the signed-in profile';
  end if;

  return new;
end;
$$;

drop trigger if exists validate_student_support_update on public.student_support_updates;
create trigger validate_student_support_update
before insert on public.student_support_updates
for each row execute function private.validate_student_support_update();

drop trigger if exists capture_audit_event on public.student_support_updates;
create trigger capture_audit_event
after insert on public.student_support_updates
for each row execute function private.capture_audit_event();

alter table public.student_support_updates enable row level security;
alter table public.student_support_updates force row level security;
revoke all on public.student_support_updates from public,anon,authenticated;
grant select,insert on public.student_support_updates to authenticated;

drop policy if exists student_support_select on public.student_support_updates;
create policy student_support_select
on public.student_support_updates
for select
to authenticated
using (
  private.has_platform_role(array['seedlore_super_admin','seedlore_admin']::public.app_role[])
  or private.is_assigned_trainer_for_batch(batch_id)
  or private.is_assigned_teacher_for_batch(batch_id)
  or private.has_school_role(school_id,array['school_management']::public.app_role[])
);

drop policy if exists student_support_insert on public.student_support_updates;
create policy student_support_insert
on public.student_support_updates
for insert
to authenticated
with check (
  created_by=private.current_profile_id()
  and (
    private.has_platform_role(array['seedlore_super_admin']::public.app_role[])
    or private.is_assigned_trainer_for_batch(batch_id)
  )
);

commit;
