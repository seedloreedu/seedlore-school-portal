begin;

create or replace function public.generate_batch_sessions(p_batch_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid;
  v_batch public.batches%rowtype;
  v_course_name text;
  v_first_date date;
  v_session_date date;
  v_duration integer;
  v_number integer;
  v_inserted integer;
  v_generated integer := 0;
  v_total integer;
begin
  v_actor := private.current_profile_id();
  if v_actor is null then
    raise exception 'Authenticated active profile required';
  end if;

  select * into v_batch from public.batches where id = p_batch_id for update;
  if not found or v_batch.archived_at is not null then
    raise exception 'Active batch not found';
  end if;

  if not (
    private.has_platform_role(array['seedlore_super_admin']::public.app_role[])
    or private.is_assigned_trainer_for_batch(v_batch.id)
  ) then
    raise exception 'Only Super Admin or a trainer assigned to this batch may generate sessions';
  end if;

  if v_batch.status in ('completed','cancelled') then
    raise exception 'Sessions cannot be generated for a % batch', replace(v_batch.status::text,'_',' ');
  end if;
  if v_batch.starts_on is null or v_batch.schedule_day is null or v_batch.schedule_start_time is null then
    raise exception 'Configure the batch start date, weekly schedule day and start time first';
  end if;

  if v_batch.schedule_end_time is not null then
    v_duration := extract(epoch from (v_batch.schedule_end_time - v_batch.schedule_start_time))::integer / 60;
  else
    v_duration := round(v_batch.planned_hours * 60 / v_batch.planned_session_count)::integer;
  end if;
  if v_duration < 15 or v_duration > 480 then
    raise exception 'The calculated session duration must be between 15 and 480 minutes';
  end if;

  v_first_date := v_batch.starts_on
    + ((v_batch.schedule_day - extract(dow from v_batch.starts_on)::integer + 7) % 7);
  if v_batch.ends_on is not null
     and v_first_date + ((v_batch.planned_session_count - 1) * 7) > v_batch.ends_on then
    raise exception 'The planned session count extends beyond the batch end date; update the batch schedule first';
  end if;

  select c.name into v_course_name from public.courses c where c.id = v_batch.course_id;

  for v_number in 1..v_batch.planned_session_count loop
    v_session_date := v_first_date + ((v_number - 1) * 7);
    insert into public.sessions(
      school_id,batch_id,session_number,topic,intended_outcome,planned_starts_at,
      planned_duration_minutes,status,created_by
    ) values (
      v_batch.school_id,v_batch.id,v_number,
      coalesce(v_course_name,'Programme') || ' - Session ' || v_number,
      'Complete the planned learning activities and record the delivered outcome.',
      (v_session_date::timestamp + v_batch.schedule_start_time) at time zone v_batch.timezone,
      v_duration,'planned',v_actor
    ) on conflict (batch_id,session_number) do nothing;
    get diagnostics v_inserted = row_count;
    v_generated := v_generated + v_inserted;
  end loop;

  insert into public.session_trainers(session_id,school_id,trainer_profile_id)
  select s.id,s.school_id,bt.trainer_profile_id
  from public.sessions s
  join public.batch_trainers bt on bt.batch_id=s.batch_id
  where s.batch_id=v_batch.id
  on conflict (session_id,trainer_profile_id) do nothing;

  select count(*) into v_total from public.sessions where batch_id=v_batch.id;
  return jsonb_build_object(
    'batch_id',v_batch.id,
    'generated_count',v_generated,
    'total_count',v_total
  );
end;
$$;

revoke all on function public.generate_batch_sessions(uuid) from public,anon;
grant execute on function public.generate_batch_sessions(uuid) to authenticated;

commit;
