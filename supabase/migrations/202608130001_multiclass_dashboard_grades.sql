begin;

-- Dashboard grade scope follows every class linked through batch_classes, rather
-- than only the retained batches.class_id compatibility column.
create or replace function public.school_dashboard(
  p_school_id uuid,
  p_academic_period_id uuid default null,
  p_grade smallint default null,
  p_batch_id uuid default null,
  p_date_from date default null,
  p_date_to date default null
)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_result jsonb;
begin
  if not private.can_access_school_dashboard(p_school_id) then raise exception 'Not authorized for this school dashboard'; end if;
  if p_grade is not null and (p_grade < 1 or p_grade > 12) then raise exception 'Grade must be between 1 and 12'; end if;

  with filtered_batches as (
    select b.*,sc.grade,sc.section,c.name course_name,
      coalesce((select array_agg(distinct linked.grade order by linked.grade)
        from public.batch_classes bc join public.school_classes linked on linked.id=bc.class_id
        where bc.batch_id=b.id),array[sc.grade]) grades
    from public.batches b join public.school_classes sc on sc.id=b.class_id join public.courses c on c.id=b.course_id
    where b.school_id=p_school_id and b.archived_at is null
      and (p_academic_period_id is null or b.academic_period_id=p_academic_period_id)
      and (p_grade is null or exists(select 1 from public.batch_classes grade_bc join public.school_classes grade_sc on grade_sc.id=grade_bc.class_id
        where grade_bc.batch_id=b.id and grade_sc.grade=p_grade))
      and (p_batch_id is null or b.id=p_batch_id)
  ), batch_metrics as (
    select fb.*,
      (select count(*) from public.batch_enrollments be where be.batch_id=fb.id and be.status='active') enrolled,
      (select count(*) from public.sessions se where se.batch_id=fb.id and se.status='completed'
        and (p_date_from is null or coalesce(se.actual_starts_at,se.planned_starts_at)::date>=p_date_from)
        and (p_date_to is null or coalesce(se.actual_starts_at,se.planned_starts_at)::date<=p_date_to)) completed_sessions,
      (select coalesce(sum(se.actual_duration_minutes),0) from public.sessions se where se.batch_id=fb.id and se.status='completed'
        and (p_date_from is null or coalesce(se.actual_starts_at,se.planned_starts_at)::date>=p_date_from)
        and (p_date_to is null or coalesce(se.actual_starts_at,se.planned_starts_at)::date<=p_date_to)) delivered_minutes,
      (select count(*) from public.attendance_records ar join public.sessions se on se.id=ar.session_id
        where se.batch_id=fb.id and ar.status in ('present','late')
        and (p_date_from is null or se.planned_starts_at::date>=p_date_from)
        and (p_date_to is null or se.planned_starts_at::date<=p_date_to)) attended,
      (select count(*) from public.attendance_records ar join public.sessions se on se.id=ar.session_id
        where se.batch_id=fb.id
        and (p_date_from is null or se.planned_starts_at::date>=p_date_from)
        and (p_date_to is null or se.planned_starts_at::date<=p_date_to)) attendance_recorded,
      (select count(*) from public.student_project_progress spp join public.batch_enrollments be on be.id=spp.enrollment_id
        join public.batch_projects bp on bp.batch_id=be.batch_id and bp.project_id=spp.project_id
        where be.batch_id=fb.id and be.status='active' and bp.is_required and spp.status='completed') projects_completed,
      (select count(*) from public.batch_enrollments be cross join public.batch_projects bp
        where be.batch_id=fb.id and be.status='active' and bp.batch_id=fb.id and bp.is_required) projects_expected
    from filtered_batches fb
  ), nomination_counts as (
    select sn.status,count(*) count from public.student_nominations sn join filtered_batches fb on fb.id=sn.batch_id
    where sn.archived_at is null group by sn.status
  )
  select jsonb_build_object(
    'school',(select jsonb_build_object('id',s.id,'code',s.school_code,'name',s.name,'location',s.campus_location,
      'academic_year',s.academic_year_label,'status',s.status) from public.schools s where s.id=p_school_id),
    'filters',jsonb_build_object('academic_period_id',p_academic_period_id,'grade',p_grade,'batch_id',p_batch_id,'date_from',p_date_from,'date_to',p_date_to),
    'summary',jsonb_build_object(
      'participating_grades',coalesce((select jsonb_agg(grade order by grade) from
        (select distinct unnest(grades) grade from batch_metrics) participating),'[]'::jsonb),
      'active_batches',(select count(*) from batch_metrics where status='active'),
      'planned_batches',(select count(*) from batch_metrics where status in ('planning','nominations_open','selection_in_progress','ready_to_start')),
      'completed_batches',(select count(*) from batch_metrics where status='completed'),
      'total_capacity',coalesce((select sum(max_capacity) from batch_metrics),0),
      'enrolled_students',coalesce((select sum(enrolled) from batch_metrics),0),
      'planned_sessions',coalesce((select sum(planned_session_count) from batch_metrics),0),
      'completed_sessions',coalesce((select sum(completed_sessions) from batch_metrics),0),
      'planned_hours',coalesce((select sum(planned_hours) from batch_metrics),0),
      'delivered_hours',round(coalesce((select sum(delivered_minutes) from batch_metrics),0)/60.0,2),
      'attendance_percent',coalesce((select round(100.0*sum(attended)/nullif(sum(attendance_recorded),0),1) from batch_metrics),0),
      'project_completion_percent',coalesce((select round(100.0*sum(projects_completed)/nullif(sum(projects_expected),0),1) from batch_metrics),0),
      'nomination_pipeline',coalesce((select jsonb_object_agg(status,count) from nomination_counts),'{}'::jsonb)
    ),
    'batches',coalesce((select jsonb_agg(jsonb_build_object(
      'id',id,'code',batch_code,'name',name,'grade',grade,'grades',to_jsonb(grades),'section',section,'course',course_name,
      'status',status,'enrolled',enrolled,'capacity',max_capacity,'seats_remaining',max_capacity-enrolled,
      'schedule_day',schedule_day,'schedule_start_time',schedule_start_time,
      'completed_sessions',completed_sessions,'planned_sessions',planned_session_count,
      'session_progress_percent',round(100.0*completed_sessions/nullif(planned_session_count,0),1),
      'attendance_percent',coalesce(round(100.0*attended/nullif(attendance_recorded,0),1),0),
      'project_completion_percent',coalesce(round(100.0*projects_completed/nullif(projects_expected,0),1),0)
    ) order by grade,batch_code) from batch_metrics),'[]'::jsonb),
    'sessions',coalesce((select jsonb_agg(jsonb_build_object('id',se.id,'batch_id',se.batch_id,'batch_code',fb.batch_code,
      'session_number',se.session_number,'topic',se.topic,'planned_starts_at',se.planned_starts_at,'status',se.status,
      'planned_minutes',se.planned_duration_minutes,'actual_minutes',se.actual_duration_minutes,'outcome',se.delivered_outcome)
      order by se.planned_starts_at) from public.sessions se join filtered_batches fb on fb.id=se.batch_id
      where (p_date_from is null or se.planned_starts_at::date>=p_date_from) and (p_date_to is null or se.planned_starts_at::date<=p_date_to)),'[]'::jsonb),
    'project_tracker',coalesce((select jsonb_agg(x order by x->>'batch_code',x->>'sequence') from (
      select jsonb_build_object('batch_id',fb.id,'batch_code',fb.batch_code,'project_id',pr.id,'project',pr.name,
        'sequence',pr.sequence_number,'not_started',count(*) filter(where spp.status='not_started'),
        'in_progress',count(*) filter(where spp.status in ('in_progress','submitted','needs_improvement')),
        'completed',count(*) filter(where spp.status='completed')) x
      from filtered_batches fb join public.batch_projects bp on bp.batch_id=fb.id join public.projects pr on pr.id=bp.project_id
      left join public.batch_enrollments be on be.batch_id=fb.id and be.status='active'
      left join public.student_project_progress spp on spp.enrollment_id=be.id and spp.project_id=pr.id
      group by fb.id,fb.batch_code,pr.id,pr.name,pr.sequence_number
    ) q),'[]'::jsonb),
    'alerts',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'batch_id',a.batch_id,'type',a.alert_type,
      'severity',a.severity,'title',a.title,'message',a.message,'action_url',a.action_url,'created_at',a.created_at)
      order by a.severity desc,a.created_at desc) from public.alerts a
      where a.school_id=p_school_id and a.visible_on_dashboard and a.resolved_at is null
        and (p_batch_id is null or a.batch_id=p_batch_id)),'[]'::jsonb),
    'trainer_notes',coalesce((select jsonb_agg(jsonb_build_object('id',n.id,'batch_id',n.batch_id,'session_id',n.session_id,
      'title',n.title,'note',n.note,'requires_action',n.requires_school_action,'created_at',n.created_at) order by n.created_at desc)
      from public.trainer_notes n where n.school_id=p_school_id and n.visibility='dashboard' and n.archived_at is null
        and (p_batch_id is null or n.batch_id=p_batch_id)),'[]'::jsonb)
  ) into v_result;
  return v_result;
end;
$$;

revoke all on function public.school_dashboard(uuid,uuid,smallint,uuid,date,date) from public, anon;
grant execute on function public.school_dashboard(uuid,uuid,smallint,uuid,date,date) to authenticated;

commit;
