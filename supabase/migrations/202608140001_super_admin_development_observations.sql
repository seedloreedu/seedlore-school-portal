begin;

create or replace function private.validate_development_note()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_school uuid;
  v_batch uuid;
begin
  select school_id, batch_id
    into v_school, v_batch
  from public.batch_enrollments
  where id = new.enrollment_id;

  if v_school is null or new.school_id <> v_school or new.batch_id <> v_batch then
    raise exception 'Development note must match enrollment school and batch';
  end if;

  if new.session_id is not null
    and not exists (
      select 1
      from public.sessions
      where id = new.session_id
        and batch_id = new.batch_id
    ) then
    raise exception 'Development note session must belong to its batch';
  end if;

  if not private.has_platform_role(array['seedlore_super_admin']::public.app_role[])
    and not exists (
      select 1
      from public.batch_trainers
      where batch_id = new.batch_id
        and trainer_profile_id = new.author_trainer_profile_id
    ) then
    raise exception 'Development note author must be assigned to the batch';
  end if;

  return new;
end;
$$;

drop policy if exists development_insert on public.student_development_notes;
create policy development_insert
on public.student_development_notes
for insert
to authenticated
with check (
  author_trainer_profile_id = private.current_profile_id()
  and (
    private.has_platform_role(array['seedlore_super_admin']::public.app_role[])
    or private.is_assigned_trainer_for_batch(batch_id)
  )
);

commit;
