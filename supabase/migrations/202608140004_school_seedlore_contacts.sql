begin;

alter table public.schools
  add column if not exists seedlore_primary_contact_name text,
  add column if not exists seedlore_primary_contact_phone text,
  add column if not exists seedlore_primary_contact_email text,
  add column if not exists seedlore_additional_contacts jsonb not null default '[]'::jsonb;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname='schools_seedlore_additional_contacts_array'
      and conrelid='public.schools'::regclass
  ) then
    alter table public.schools add constraint schools_seedlore_additional_contacts_array
      check (jsonb_typeof(seedlore_additional_contacts)='array');
  end if;
end $$;

update public.schools s
set seedlore_primary_contact_name=coalesce(s.seedlore_primary_contact_name,p.full_name),
    seedlore_primary_contact_phone=coalesce(s.seedlore_primary_contact_phone,p.phone_number),
    seedlore_primary_contact_email=coalesce(s.seedlore_primary_contact_email,p.email)
from public.profiles p
where p.id=s.coordinator_profile_id
  and (s.seedlore_primary_contact_name is null
    or s.seedlore_primary_contact_phone is null
    or s.seedlore_primary_contact_email is null);

create or replace function public.school_quick_summary(p_school_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  if not private.can_access_school_dashboard(p_school_id) then
    raise exception 'Not authorized for this school summary';
  end if;

  select jsonb_build_object(
    'school', jsonb_build_object(
      'id',s.id,'code',s.school_code,'name',s.name,'location',s.campus_location,
      'academic_year',s.academic_year_label,'status',s.status
    ),
    'batch_counts', jsonb_build_object(
      'active',(select count(*) from public.batches b where b.school_id=s.id and b.archived_at is null and b.status in ('active','paused')),
      'past',(select count(*) from public.batches b where b.school_id=s.id and b.archived_at is null and b.status in ('completed','cancelled')),
      'planned',(select count(*) from public.batches b where b.school_id=s.id and b.archived_at is null and b.status in ('planning','nominations_open','selection_in_progress','ready_to_start'))
    ),
    'batches',coalesce((select jsonb_agg(jsonb_build_object(
      'id',b.id,'code',b.batch_code,'name',b.name,'status',b.status,'course',c.name,
      'student_count',(select count(*) from public.batch_enrollments be where be.batch_id=b.id and be.status in ('active','completed'))
    ) order by b.batch_code) from public.batches b join public.courses c on c.id=b.course_id
      where b.school_id=s.id and b.archived_at is null),'[]'::jsonb),
    'courses',coalesce((select jsonb_agg(jsonb_build_object('id',course_rows.id,'code',course_rows.course_code,'name',course_rows.name) order by course_rows.name)
      from (select distinct c.id,c.course_code,c.name from public.batches b join public.courses c on c.id=b.course_id
        where b.school_id=s.id and b.archived_at is null) course_rows),'[]'::jsonb),
    'trainers',coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'name',p.full_name,'code',t.trainer_code) order by p.full_name)
      from public.trainer_school_assignments tsa join public.trainers t on t.id=tsa.trainer_id join public.profiles p on p.id=t.profile_id
      where tsa.school_id=s.id and tsa.status='active' and tsa.ended_at is null and t.status in ('active','invited','on_leave')),'[]'::jsonb),
    'seedlore_contact',jsonb_build_object(
      'name',s.seedlore_primary_contact_name,'email',s.seedlore_primary_contact_email,'phone',s.seedlore_primary_contact_phone
    ),
    'additional_seedlore_contacts',s.seedlore_additional_contacts,
    'school_contact',jsonb_build_object(
      'name',s.primary_contact_name,'email',s.primary_contact_email,'phone',s.primary_contact_phone
    )
  ) into v_result
  from public.schools s
  where s.id=p_school_id;

  if v_result is null then raise exception 'School not found'; end if;
  return v_result;
end;
$$;

revoke all on function public.school_quick_summary(uuid) from public,anon;
grant execute on function public.school_quick_summary(uuid) to authenticated;

commit;
