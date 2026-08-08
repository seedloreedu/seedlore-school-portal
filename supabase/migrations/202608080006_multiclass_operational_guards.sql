/* Stage 3 safety guard discovered while wiring the multi-class UI. */

begin;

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

  if exists (
    select 1 from public.student_nominations n
    where n.batch_id = old.batch_id and n.class_id = old.class_id
  ) or exists (
    select 1
    from public.batch_enrollments be
    join public.students s on s.id = be.student_id
    where be.batch_id = old.batch_id and s.class_id = old.class_id
  ) then
    raise exception 'Class has batch nomination or enrollment history and cannot be removed';
  end if;

  return old;
end;
$$;

drop trigger if exists protect_primary_batch_class on public.batch_classes;
create trigger protect_primary_batch_class
before delete on public.batch_classes
for each row execute function private.protect_primary_batch_class();

revoke all on function private.protect_primary_batch_class()
  from public, anon, authenticated;

commit;
