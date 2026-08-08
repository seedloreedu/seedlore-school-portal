do $$
begin
  if not exists (
    select 1
    from pg_catalog.pg_trigger
    where tgname = 'protect_primary_batch_class'
      and tgrelid = 'public.batch_classes'::regclass
      and not tgisinternal
  ) then
    raise exception 'Verification failed: batch-class protection trigger is missing';
  end if;

  if exists (
    select 1
    from public.student_nominations n
    where not exists (
      select 1 from public.batch_classes bc
      where bc.batch_id = n.batch_id and bc.class_id = n.class_id
    )
  ) or exists (
    select 1
    from public.batch_enrollments be
    join public.students s on s.id = be.student_id
    where not exists (
      select 1 from public.batch_classes bc
      where bc.batch_id = be.batch_id and bc.class_id = s.class_id
    )
  ) then
    raise exception 'Verification failed: operational records have an unlinked batch class';
  end if;
end
$$;

select 'multiclass operational guards ready' as result;
