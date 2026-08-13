import { useEffect, useMemo, useState } from 'react'
import { BookOpenCheck, Check, Save } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { Button, Empty, Field, Loading, Modal, Notice } from './UI'
import { labelize } from '../lib/format'

const batchStatuses = ['planning','nominations_open','selection_in_progress','ready_to_start','active','paused','completed','cancelled']
const days = [['0','Sunday'],['1','Monday'],['2','Tuesday'],['3','Wednesday'],['4','Thursday'],['5','Friday'],['6','Saturday']]

export default function BatchEditorModal({ batch, schoolId, onClose, onSaved }) {
  const { profileId } = useAuth()
  const [classes, setClasses] = useState([])
  const [periods, setPeriods] = useState([])
  const [courses, setCourses] = useState([])
  const [projects, setProjects] = useState([])
  const [teacherMemberships, setTeacherMemberships] = useState([])
  const [trainers, setTrainers] = useState([])
  const linkedClassIds = (batch?.batch_classes || []).map((item) => item.class_id)
  const [selectedClassIds, setSelectedClassIds] = useState(batch?.class_id
    ? [batch.class_id, ...linkedClassIds.filter((id) => id !== batch.class_id)]
    : linkedClassIds)
  const [academicPeriodId, setAcademicPeriodId] = useState(batch?.academic_period_id || '')
  const [courseId, setCourseId] = useState(batch?.course_id || '')
  const [selectedTeachers, setSelectedTeachers] = useState((batch?.batch_teachers || []).map((item) => item.teacher_membership_id))
  const initialTrainerIds = (batch?.batch_trainers || []).map((item) => item.trainer_profile_id)
  const [selectedTrainers, setSelectedTrainers] = useState(initialTrainerIds)
  const [leadTrainer, setLeadTrainer] = useState(
    batch?.batch_trainers?.find((item) => item.is_lead)?.trainer_profile_id || initialTrainerIds[0] || '',
  )
  const [selectedProjects, setSelectedProjects] = useState((batch?.batch_projects || []).map((item) => item.project_id))
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const load = async () => {
      setLoading(true); setError('')
      const [classResult, periodResult, courseResult, projectResult, teacherResult, trainerResult] = await Promise.all([
        supabase.from('school_classes')
          .select('id,class_code,grade,section,display_name,academic_period_id,is_active,academic_periods(academic_year,term_name)')
          .eq('school_id', schoolId).order('grade'),
        supabase.from('academic_periods').select('id,academic_year,term_name,is_current,starts_on').eq('school_id', schoolId).order('starts_on', { ascending: false }),
        supabase.from('school_courses').select('id,course_id,is_active,courses(id,course_code,name,is_active)').eq('school_id', schoolId),
        supabase.from('school_projects').select('id,project_id,is_active,projects(id,course_id,project_code,name,sequence_number,is_required,is_active)').eq('school_id', schoolId),
        supabase.from('school_memberships')
          .select('id,profiles!school_memberships_profile_id_fkey(full_name),teacher_class_assignments(class_id,ended_at)')
          .eq('school_id', schoolId).eq('role', 'school_teacher').eq('status', 'active').is('ended_at', null),
        supabase.from('trainer_school_assignments')
          .select('trainers(profile_id,status,profiles!trainers_profile_id_fkey(full_name,status))')
          .eq('school_id',schoolId).eq('status','active').is('ended_at',null),
      ])
      const linkedIds = (batch?.batch_classes || []).map((item) => item.class_id)
      const classRows = (classResult.data || []).filter((item) => item.is_active || item.id === batch?.class_id || linkedIds.includes(item.id))
      const courseRows = (courseResult.data || []).filter((item) =>
        (item.is_active && item.courses?.is_active) || item.course_id === batch?.course_id
      ).map((item) => item.courses).filter(Boolean)
      const currentProjectIds = (batch?.batch_projects || []).map((item) => item.project_id)
      const projectRows = (projectResult.data || []).filter((item) =>
        (item.is_active && item.projects?.is_active) || currentProjectIds.includes(item.project_id)
      ).map((item) => item.projects).filter(Boolean)

      setClasses(classRows)
      setPeriods(periodResult.data || [])
      setCourses(courseRows)
      setProjects(projectRows)
      setTeacherMemberships(teacherResult.data || [])
      setTrainers((trainerResult.data || []).map((item) => item.trainers).filter((item) =>
        item && ['active','invited','on_leave'].includes(item.status) && ['active','invited'].includes(item.profiles?.status)))

      const loadErrors = [classResult, periodResult, courseResult, projectResult, teacherResult, trainerResult]
        .map((result) => result.error?.message).filter(Boolean)
      if (loadErrors.length) setError([...new Set(loadErrors)].join(' | '))

      if (!batch) {
        const firstPeriod = (periodResult.data || []).find((item) => item.is_current) || periodResult.data?.[0]
        const firstClass = classRows.find((item) => item.academic_period_id === firstPeriod?.id)
        const firstCourse = courseRows[0]
        if (firstPeriod) setAcademicPeriodId(firstPeriod.id)
        if (firstClass) setSelectedClassIds([firstClass.id])
        if (firstCourse) {
          setCourseId(firstCourse.id)
          setSelectedProjects(projectRows.filter((project) => project.course_id === firstCourse.id).map((project) => project.id))
        }
      }
      setLoading(false)
    }
    load()
  }, [schoolId, batch?.class_id, batch?.course_id])

  const eligibleClasses = classes.filter((item) => item.academic_period_id === academicPeriodId)
  const eligibleTeachers = useMemo(() => teacherMemberships.filter((membership) =>
    (membership.teacher_class_assignments || []).some((assignment) => selectedClassIds.includes(assignment.class_id) && !assignment.ended_at)
  ), [teacherMemberships, selectedClassIds])
  const eligibleProjects = projects.filter((project) => project.course_id === courseId)

  useEffect(() => {
    // Keep the batch's saved teachers while the eligible-teacher query is still
    // loading. Filtering against the initial empty list cleared them on reopen.
    if (loading) return
    setSelectedTeachers((current) => current.filter((id) => eligibleTeachers.some((teacher) => teacher.id === id)))
  }, [eligibleTeachers, loading])

  useEffect(() => {
    if (!selectedTrainers.length) {
      if (leadTrainer) setLeadTrainer('')
    } else if (!selectedTrainers.includes(leadTrainer)) {
      setLeadTrainer(selectedTrainers[0])
    }
  }, [selectedTrainers, leadTrainer])

  const changePeriod = (nextPeriodId) => {
    setAcademicPeriodId(nextPeriodId)
    setSelectedClassIds((current) => current.filter((id) => classes.some((item) => item.id === id && item.academic_period_id === nextPeriodId)))
  }

  const toggleClass = (id) => setSelectedClassIds((current) =>
    current.includes(id) ? current.filter((item) => item !== id) : [...current, id]
  )

  const changeCourse = (nextCourseId) => {
    setCourseId(nextCourseId)
    setSelectedProjects(projects.filter((project) => project.course_id === nextCourseId).map((project) => project.id))
  }

  const toggle = (setter, id) => setter((current) =>
    current.includes(id) ? current.filter((item) => item !== id) : [...current, id])

  const submit = async (event) => {
    event.preventDefault(); setSaving(true); setError('')
    const values = Object.fromEntries(new FormData(event.currentTarget))
    if (!selectedClassIds.length) { setError('Select at least one active class.'); setSaving(false); return }
    if (selectedTrainers.length && !selectedTrainers.includes(leadTrainer)) {
      setError('Select one of the assigned trainers as the lead trainer.'); setSaving(false); return
    }
    if (!values.schedule_start_time && values.schedule_end_time || values.schedule_start_time && !values.schedule_end_time) {
      setError('Provide both schedule start and end time, or leave both empty.'); setSaving(false); return
    }

    const payload = {
      school_id: schoolId,
      class_id: selectedClassIds[0],
      academic_period_id: academicPeriodId,
      course_id: courseId,
      batch_code: values.batch_code.trim().toUpperCase(),
      name: values.name.trim(),
      max_capacity: Number(values.max_capacity),
      nomination_opens_on: values.nomination_opens_on || null,
      nomination_closes_on: values.nomination_closes_on || null,
      starts_on: values.starts_on || null,
      ends_on: values.ends_on || null,
      schedule_day: values.schedule_day === '' ? null : Number(values.schedule_day),
      schedule_start_time: values.schedule_start_time || null,
      schedule_end_time: values.schedule_end_time || null,
      timezone: values.timezone.trim() || 'Asia/Kolkata',
      planned_session_count: Number(values.planned_session_count),
      planned_hours: Number(values.planned_hours),
      status: values.status,
      archived_at: null,
    }

    let batchResult
    if (batch) batchResult = await supabase.from('batches').update(payload).eq('id', batch.id).select().single()
    else batchResult = await supabase.from('batches').insert({ ...payload, created_by: profileId }).select().single()
    if (batchResult.error) { setError(batchResult.error.message); setSaving(false); return }

    const batchId = batchResult.data.id
    const classRows = selectedClassIds.map((selectedClassId) => ({
      batch_id: batchId, school_id: schoolId, class_id: selectedClassId, assigned_by: profileId,
    }))
    const classResult = await supabase.from('batch_classes').upsert(classRows, { onConflict: 'batch_id,class_id' })
    if (classResult.error) { setError(classResult.error.message); setSaving(false); return }
    const previousClassIds = (batch?.batch_classes || []).map((item) => item.class_id)
    const removedClassIds = previousClassIds.filter((id) => !selectedClassIds.includes(id))
    if (removedClassIds.length) {
      const removeClassResult = await supabase.from('batch_classes').delete().eq('batch_id', batchId).in('class_id', removedClassIds)
      if (removeClassResult.error) { setError(removeClassResult.error.message); setSaving(false); return }
    }
    const removeTeacherResult = await supabase.from('batch_teachers').delete().eq('batch_id', batchId)
    if (removeTeacherResult.error) { setError(removeTeacherResult.error.message); setSaving(false); return }

    if (selectedTeachers.length) {
      const teacherResult = await supabase.from('batch_teachers').insert(selectedTeachers.map((membershipId) => ({
        batch_id: batchId, school_id: schoolId, teacher_membership_id: membershipId, assigned_by: profileId,
      })))
      if (teacherResult.error) { setError(teacherResult.error.message); setSaving(false); return }
    }

    if (selectedTrainers.length) {
      const trainerResult = await supabase.from('batch_trainers').upsert(selectedTrainers.map((trainerProfileId) => ({
        batch_id: batchId, school_id: schoolId, trainer_profile_id: trainerProfileId,
        is_lead: trainerProfileId === leadTrainer, assigned_by: profileId,
      })), { onConflict: 'batch_id,trainer_profile_id' })
      if (trainerResult.error) { setError(trainerResult.error.message); setSaving(false); return }
    }
    const previousTrainerIds = (batch?.batch_trainers || []).map((item) => item.trainer_profile_id)
    const removedTrainerIds = previousTrainerIds.filter((id) => !selectedTrainers.includes(id))
    if (removedTrainerIds.length) {
      const removeTrainerResult = await supabase.from('batch_trainers').delete()
        .eq('batch_id', batchId).in('trainer_profile_id', removedTrainerIds)
      if (removeTrainerResult.error) { setError(removeTrainerResult.error.message); setSaving(false); return }
    }

    const previousProjectIds = (batch?.batch_projects || []).map((item) => item.project_id)
    const removedProjectIds = previousProjectIds.filter((id) => !selectedProjects.includes(id))
    if (removedProjectIds.length) {
      const removeProjectResult = await supabase.from('batch_projects').delete().eq('batch_id', batchId).in('project_id', removedProjectIds)
      if (removeProjectResult.error) { setError(removeProjectResult.error.message); setSaving(false); return }
    }
    const addedProjectIds = selectedProjects.filter((id) => !previousProjectIds.includes(id))
    if (addedProjectIds.length) {
      const projectResult = await supabase.from('batch_projects').insert(addedProjectIds.map((projectId) => ({
        batch_id: batchId, school_id: schoolId, project_id: projectId, is_required: true,
      })))
      if (projectResult.error) { setError(projectResult.error.message); setSaving(false); return }
    }

    await onSaved(batchResult.data)
    setSaving(false)
  }

  if (loading) return <Modal title={batch ? 'Edit batch' : 'Add batch'} onClose={onClose} wide><Loading label="Loading batch configuration..."/></Modal>

  return <Modal title={batch ? 'Edit batch' : 'Add batch'}
    subtitle="Configure the cohort, schedule, teacher, trainer and learning projects." onClose={onClose} wide>
    <form className="form-grid" onSubmit={submit}>
      <Field label="Academic period" span><select value={academicPeriodId} onChange={(event) => changePeriod(event.target.value)} required>
        <option value="">Select academic period</option>{periods.map((period) => <option key={period.id} value={period.id}>{period.academic_year} / {period.term_name}</option>)}
      </select></Field>
      <section className="assignment-section span">
        <header><div><Check size={18}/><span><strong>Eligible classes</strong><small>Select every class whose students may join this batch.</small></span></div><b>{selectedClassIds.length} selected</b></header>
        {eligibleClasses.length ? <div className="assignment-grid">{eligibleClasses.map((item) => {
          const checked = selectedClassIds.includes(item.id)
          return <button type="button" key={item.id} className={'assignment-option ' + (checked ? 'selected' : '')} onClick={() => toggleClass(item.id)}>
            <span className="assignment-check">{checked && <Check size={14}/>}</span><span><strong>{item.class_code || item.display_name}</strong><small>{item.display_name}</small></span>
          </button>
        })}</div> : <Empty title="No active classes" detail="Create active classes for this academic period first."/>}
      </section>
      <Field label="Course"><select value={courseId} onChange={(event) => changeCourse(event.target.value)} required>
        <option value="">Select course</option>{courses.map((course) => <option key={course.id} value={course.id}>{course.course_code} - {course.name}</option>)}
      </select></Field>
      <Field label="Batch code"><input name="batch_code" required defaultValue={batch?.batch_code} placeholder="PBD-6B"/></Field>
      <Field label="Batch name" span><input name="name" required minLength="2" defaultValue={batch?.name}/></Field>
      <Field label="Maximum capacity"><input name="max_capacity" type="number" min="1" max="25" required defaultValue={batch?.max_capacity || 25}/></Field>
      <Field label="Status"><select name="status" defaultValue={batch?.status || 'planning'}>{batchStatuses.map((status) => <option key={status} value={status}>{labelize(status)}</option>)}</select></Field>
      <Field label="Nomination opens"><input name="nomination_opens_on" type="date" defaultValue={batch?.nomination_opens_on || ''}/></Field>
      <Field label="Nomination closes"><input name="nomination_closes_on" type="date" defaultValue={batch?.nomination_closes_on || ''}/></Field>
      <Field label="Programme starts"><input name="starts_on" type="date" defaultValue={batch?.starts_on || ''}/></Field>
      <Field label="Programme ends"><input name="ends_on" type="date" defaultValue={batch?.ends_on || ''}/></Field>
      <Field label="Schedule day"><select name="schedule_day" defaultValue={batch?.schedule_day ?? ''}><option value="">Not scheduled</option>{days.map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></Field>
      <Field label="Time zone"><input name="timezone" defaultValue={batch?.timezone || 'Asia/Kolkata'}/></Field>
      <Field label="Start time"><input name="schedule_start_time" type="time" defaultValue={batch?.schedule_start_time?.slice(0,5) || ''}/></Field>
      <Field label="End time"><input name="schedule_end_time" type="time" defaultValue={batch?.schedule_end_time?.slice(0,5) || ''}/></Field>
      <Field label="Planned sessions"><input name="planned_session_count" type="number" min="1" required defaultValue={batch?.planned_session_count || 16}/></Field>
      <Field label="Planned hours"><input name="planned_hours" type="number" min="0.5" step="0.5" required defaultValue={batch?.planned_hours || 40}/></Field>

      <section className="assignment-section span">
        <header><div><Check size={18}/><span><strong>Assigned school teachers</strong><small>Teachers assigned to any selected class are eligible.</small></span></div><b>{selectedTeachers.length} selected</b></header>
        {eligibleTeachers.length ? <div className="assignment-grid">{eligibleTeachers.map((teacher) => {
          const checked = selectedTeachers.includes(teacher.id)
          return <button type="button" key={teacher.id} className={'assignment-option ' + (checked ? 'selected' : '')} onClick={() => toggle(setSelectedTeachers, teacher.id)}>
            <span className="assignment-check">{checked && <Check size={14}/>}</span><span><strong>{teacher.profiles?.full_name}</strong><small>Assigned to an eligible class</small></span>
          </button>
        })}</div> : <Empty title="No eligible teachers" detail="Assign a School Teacher to this class from People & Access first."/>}
      </section>

      <section className="assignment-section span">
        <header><div><Check size={18}/><span><strong>Assigned Seedlore trainers</strong><small>Select every trainer who will deliver this batch.</small></span></div><b>{selectedTrainers.length} selected</b></header>
        {trainers.length ? <div className="assignment-grid">{trainers.map((trainer) => {
          const checked = selectedTrainers.includes(trainer.profile_id)
          return <button type="button" key={trainer.profile_id} className={'assignment-option ' + (checked ? 'selected' : '')}
            onClick={() => toggle(setSelectedTrainers, trainer.profile_id)}>
            <span className="assignment-check">{checked && <Check size={14}/>}</span><span><strong>{trainer.profiles?.full_name}</strong>
              <small>{leadTrainer === trainer.profile_id ? 'Lead trainer' : 'Assigned to this school'}</small></span>
          </button>
        })}</div> : <Empty title="No eligible trainers" detail="Assign an active Seedlore Trainer to this school first."/>}
      </section>
      <Field label="Lead Seedlore trainer" hint="The lead must be one of the assigned trainers" span><select value={leadTrainer}
        onChange={(event) => setLeadTrainer(event.target.value)} disabled={!selectedTrainers.length} required={selectedTrainers.length > 0}>
        <option value="">{selectedTrainers.length ? 'Select lead trainer' : 'No trainers assigned'}</option>
        {trainers.filter((trainer) => selectedTrainers.includes(trainer.profile_id)).map((trainer) =>
          <option key={trainer.profile_id} value={trainer.profile_id}>{trainer.profiles?.full_name}</option>)}
      </select></Field>

      <section className="assignment-section span">
        <header><div><BookOpenCheck size={18}/><span><strong>Course projects</strong><small>Select the projects required for this batch.</small></span></div><b>{selectedProjects.length} selected</b></header>
        {eligibleProjects.length ? <div className="assignment-grid batches">{eligibleProjects.map((project) => {
          const checked = selectedProjects.includes(project.id)
          return <button type="button" key={project.id} className={'assignment-option ' + (checked ? 'selected' : '')} onClick={() => toggle(setSelectedProjects, project.id)}>
            <span className="assignment-check">{checked && <Check size={14}/>}</span><span><strong>{project.name}</strong><small>{project.project_code}</small></span>
          </button>
        })}</div> : <Empty title="No course projects" detail="Create active projects for the selected course first."/>}
      </section>

      <div className="span"><Notice>Saving synchronizes the selected teachers, assigned trainers, lead trainer and course projects with this batch.</Notice></div>
      {error && <div className="span"><Notice tone="danger">{error}</Notice></div>}
      <div className="form-actions span"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
        <Button type="submit" icon={batch ? Save : BookOpenCheck} disabled={saving}>{saving ? 'Saving batch...' : batch ? 'Save batch' : 'Create batch'}</Button></div>
    </form>
  </Modal>
}
