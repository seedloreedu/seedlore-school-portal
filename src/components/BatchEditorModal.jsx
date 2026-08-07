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
  const [courses, setCourses] = useState([])
  const [projects, setProjects] = useState([])
  const [teacherMemberships, setTeacherMemberships] = useState([])
  const [trainers, setTrainers] = useState([])
  const [classId, setClassId] = useState(batch?.class_id || '')
  const [courseId, setCourseId] = useState(batch?.course_id || '')
  const [selectedTeachers, setSelectedTeachers] = useState((batch?.batch_teachers || []).map((item) => item.teacher_membership_id))
  const [selectedTrainer, setSelectedTrainer] = useState(batch?.batch_trainers?.[0]?.trainer_profile_id || '')
  const [selectedProjects, setSelectedProjects] = useState((batch?.batch_projects || []).map((item) => item.project_id))
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const load = async () => {
      setLoading(true); setError('')
      const [classResult, courseResult, projectResult, teacherResult, trainerResult] = await Promise.all([
        supabase.from('school_classes')
          .select('id,grade,section,display_name,academic_period_id,is_active,academic_periods(academic_year,term_name)')
          .eq('school_id', schoolId).order('grade'),
        supabase.from('courses').select('id,course_code,name,is_active').order('name'),
        supabase.from('projects').select('id,course_id,project_code,name,sequence_number,is_required').eq('is_active', true).order('sequence_number'),
        supabase.from('school_memberships')
          .select('id,profiles!school_memberships_profile_id_fkey(full_name),teacher_class_assignments(class_id,ended_at)')
          .eq('school_id', schoolId).eq('role', 'school_teacher').eq('status', 'active').is('ended_at', null),
        supabase.from('trainer_school_assignments')
          .select('trainers(profile_id,status,profiles!trainers_profile_id_fkey(full_name,status))')
          .eq('school_id',schoolId).eq('status','active').is('ended_at',null),
      ])
      const classRows = (classResult.data || []).filter((item) => item.is_active || item.id === batch?.class_id)
      const courseRows = (courseResult.data || []).filter((item) => item.is_active || item.id === batch?.course_id)
      const projectRows = projectResult.data || []

      setClasses(classRows)
      setCourses(courseRows)
      setProjects(projectRows)
      setTeacherMemberships(teacherResult.data || [])
      setTrainers((trainerResult.data || []).map((item) => item.trainers).filter((item) =>
        item && ['active','invited','on_leave'].includes(item.status) && ['active','invited'].includes(item.profiles?.status)))

      const loadErrors = [classResult, courseResult, projectResult, teacherResult, trainerResult]
        .map((result) => result.error?.message).filter(Boolean)
      if (loadErrors.length) setError([...new Set(loadErrors)].join(' | '))

      if (!batch) {
        const firstClass = classRows[0]
        const firstCourse = courseRows[0]
        if (firstClass) setClassId(firstClass.id)
        if (firstCourse) {
          setCourseId(firstCourse.id)
          setSelectedProjects(projectRows.filter((project) => project.course_id === firstCourse.id).map((project) => project.id))
        }
      }
      setLoading(false)
    }
    load()
  }, [schoolId, batch?.class_id, batch?.course_id])

  const selectedClass = classes.find((item) => item.id === classId)
  const eligibleTeachers = useMemo(() => teacherMemberships.filter((membership) =>
    (membership.teacher_class_assignments || []).some((assignment) => assignment.class_id === classId && !assignment.ended_at)
  ), [teacherMemberships, classId])
  const eligibleProjects = projects.filter((project) => project.course_id === courseId)

  useEffect(() => {
    setSelectedTeachers((current) => current.filter((id) => eligibleTeachers.some((teacher) => teacher.id === id)))
  }, [classId, teacherMemberships.length])

  const changeCourse = (nextCourseId) => {
    setCourseId(nextCourseId)
    setSelectedProjects(projects.filter((project) => project.course_id === nextCourseId).map((project) => project.id))
  }

  const toggle = (setter, id) => setter((current) =>
    current.includes(id) ? current.filter((item) => item !== id) : [...current, id])

  const submit = async (event) => {
    event.preventDefault(); setSaving(true); setError('')
    const values = Object.fromEntries(new FormData(event.currentTarget))
    if (!selectedClass) { setError('Select an active class.'); setSaving(false); return }
    if (!values.schedule_start_time && values.schedule_end_time || values.schedule_start_time && !values.schedule_end_time) {
      setError('Provide both schedule start and end time, or leave both empty.'); setSaving(false); return
    }

    const payload = {
      school_id: schoolId,
      class_id: classId,
      academic_period_id: selectedClass.academic_period_id,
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
    const removeResults = await Promise.all([
      supabase.from('batch_teachers').delete().eq('batch_id', batchId),
      supabase.from('batch_trainers').delete().eq('batch_id', batchId),
      supabase.from('batch_projects').delete().eq('batch_id', batchId),
    ])
    const removeError = removeResults.find((result) => result.error)?.error
    if (removeError) { setError(removeError.message); setSaving(false); return }

    if (selectedTeachers.length) {
      const teacherResult = await supabase.from('batch_teachers').insert(selectedTeachers.map((membershipId) => ({
        batch_id: batchId, school_id: schoolId, teacher_membership_id: membershipId, assigned_by: profileId,
      })))
      if (teacherResult.error) { setError(teacherResult.error.message); setSaving(false); return }
    }

    if (selectedTrainer) {
      const trainerResult = await supabase.from('batch_trainers').insert({
        batch_id: batchId, school_id: schoolId, trainer_profile_id: selectedTrainer,
        is_lead: true, assigned_by: profileId,
      })
      if (trainerResult.error) { setError(trainerResult.error.message); setSaving(false); return }
    }

    if (selectedProjects.length) {
      const projectResult = await supabase.from('batch_projects').insert(selectedProjects.map((projectId) => ({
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
      <Field label="Class"><select value={classId} onChange={(event) => setClassId(event.target.value)} required>
        <option value="">Select class</option>{classes.map((item) => <option key={item.id} value={item.id}>{item.display_name} - {item.academic_periods?.academic_year}</option>)}
      </select></Field>
      <Field label="Academic period"><input value={selectedClass ? selectedClass.academic_periods?.academic_year + ' / ' + selectedClass.academic_periods?.term_name : ''} disabled/></Field>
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
        <header><div><Check size={18}/><span><strong>Assigned school teachers</strong><small>Only teachers actively assigned to this class are eligible.</small></span></div><b>{selectedTeachers.length} selected</b></header>
        {eligibleTeachers.length ? <div className="assignment-grid">{eligibleTeachers.map((teacher) => {
          const checked = selectedTeachers.includes(teacher.id)
          return <button type="button" key={teacher.id} className={'assignment-option ' + (checked ? 'selected' : '')} onClick={() => toggle(setSelectedTeachers, teacher.id)}>
            <span className="assignment-check">{checked && <Check size={14}/>}</span><span><strong>{teacher.profiles?.full_name}</strong><small>Assigned to selected class</small></span>
          </button>
        })}</div> : <Empty title="No eligible teachers" detail="Assign a School Teacher to this class from People & Access first."/>}
      </section>

      <Field label="Lead Seedlore trainer" span><select value={selectedTrainer} onChange={(event) => setSelectedTrainer(event.target.value)}>
        <option value="">No trainer assigned</option>{trainers.map((trainer) => <option key={trainer.profile_id} value={trainer.profile_id}>{trainer.profiles?.full_name}</option>)}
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

      <div className="span"><Notice>Saving synchronizes the selected teachers, lead trainer and course projects with this batch.</Notice></div>
      {error && <div className="span"><Notice tone="danger">{error}</Notice></div>}
      <div className="form-actions span"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
        <Button type="submit" icon={batch ? Save : BookOpenCheck} disabled={saving}>{saving ? 'Saving batch...' : batch ? 'Save batch' : 'Create batch'}</Button></div>
    </form>
  </Modal>
}
