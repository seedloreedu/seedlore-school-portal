/* Run after Stage 1. This script is read-only and raises on any failed invariant. */

do $$
begin
  if to_regclass('public.batch_classes') is null then
    raise exception 'Verification failed: public.batch_classes does not exist';
  end if;

  if exists (
    select 1 from public.school_classes
    where class_code is null
       or class_code !~ '^[A-Z0-9_-]+$'
  ) then
    raise exception 'Verification failed: a class has an invalid generated code';
  end if;

  if exists (
    select 1
    from public.batches b
    where not exists (
      select 1 from public.batch_classes bc
      where bc.batch_id = b.id
        and bc.school_id = b.school_id
        and bc.class_id = b.class_id
    )
  ) then
    raise exception 'Verification failed: a batch is missing its primary class link';
  end if;

  if exists (
    select 1
    from public.batch_classes bc
    join public.batches b on b.id = bc.batch_id
    join public.school_classes sc on sc.id = bc.class_id
    where bc.school_id <> b.school_id
       or bc.school_id <> sc.school_id
       or b.academic_period_id <> sc.academic_period_id
  ) then
    raise exception 'Verification failed: a batch/class link crosses school or academic-period boundaries';
  end if;

  if exists (
    select 1
    from public.student_nominations n
    where not exists (
      select 1 from public.batch_classes bc
      where bc.batch_id = n.batch_id
        and bc.school_id = n.school_id
        and bc.class_id = n.class_id
    )
  ) then
    raise exception 'Verification failed: an existing nomination is not covered by its batch classes';
  end if;

  if exists (
    select 1
    from public.batch_enrollments be
    join public.students s on s.id = be.student_id
    where not exists (
      select 1 from public.batch_classes bc
      where bc.batch_id = be.batch_id
        and bc.school_id = be.school_id
        and bc.class_id = s.class_id
    )
  ) then
    raise exception 'Verification failed: an existing enrollment is not covered by its batch classes';
  end if;
end
$$;

select
  (select count(*) from public.school_classes) as classes,
  (select count(*) from public.school_classes where class_code is not null) as classes_with_codes,
  (select count(*) from public.batches) as batches,
  (select count(distinct batch_id) from public.batch_classes) as batches_with_class_links,
  (select count(*) from public.batch_classes) as total_batch_class_links;

select
  s.school_code,
  sc.class_code,
  sc.display_name,
  sc.description,
  ap.academic_year,
  ap.term_name,
  sc.is_active
from public.school_classes sc
join public.schools s on s.id = sc.school_id
join public.academic_periods ap on ap.id = sc.academic_period_id
order by s.school_code, ap.starts_on desc, sc.grade, sc.section;
