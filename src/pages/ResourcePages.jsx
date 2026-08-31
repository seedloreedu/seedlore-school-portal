import { useEffect, useMemo, useState } from 'react'
import {
  Archive, BookOpenCheck, Check, CheckCircle2, ClipboardCheck, Clock3, Edit3, Mail, MapPin, Phone, Plus,
  KeyRound, RefreshCw, School, Send, Trash2, UserCheck, UserPlus, Users,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import AccessAssignmentModal from '../components/AccessAssignmentModal'
import SchoolEditorModal from '../components/SchoolEditorModal'
import BatchEditorModal from '../components/BatchEditorModal'
import InvitePortalUserModal from '../components/InvitePortalUserModal'
import PasswordAccessModal from '../components/PasswordAccessModal'
import { Badge, Button, DataTable, Empty, Field, FilterBar, FilterField, Loading, Modal, Notice, PageHeader, Panel, Progress } from '../components/UI'
import { formatDate, labelize, percent, roleLabels } from '../lib/format'

function useRows(load, deps = []) {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const refresh = async () => {
    setLoading(true); setError('')
    try { setRows(await load()) } catch (e) { setError(e.message) }
    setLoading(false)
  }
  useEffect(() => { refresh() }, deps)
  return { rows, loading, error, refresh, setRows }
}

function ErrorLine({ error }) { return error ? <Notice tone="danger">{error}</Notice> : null }

function StudentDetailsEditor({ record, onClose, onSaved }) {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const submit = async (event) => {
    event.preventDefault(); setError('')
    const values = Object.fromEntries(new FormData(event.currentTarget))
    const phoneNumber = values.phone_number.trim()
    const digitCount = phoneNumber.replace(/\D/g, '').length
    if (!/^\+?[0-9 ()-]+$/.test(phoneNumber) || digitCount < 10 || digitCount > 15) {
      setError('Enter a valid phone number containing 10-15 digits.'); return
    }

    setSaving(true)
    const table = record.type === 'student' ? 'students' : 'student_nominations'
    const payload = {
      student_name: values.student_name.trim(),
      phone_number: phoneNumber,
      class_teacher_name: values.class_teacher_name.trim() || null,
      strengths: values.strengths.trim() || null,
      areas_for_development: values.areas_for_development.trim() || null,
      special_notes: values.special_notes.trim() || null,
    }
    if (record.type === 'nomination') payload.consent_status = values.consent_status
    const result = await supabase.from(table).update(payload).eq('id', record.id)
    if (result.error) setError(result.error.message)
    else await onSaved()
    setSaving(false)
  }

  return <Modal title="Edit student details" subtitle={record.student_name} onClose={onClose} wide>
    <form className="form-grid" onSubmit={submit}>
      <Field label="Student name"><input name="student_name" required minLength="2" defaultValue={record.student_name}/></Field>
      <Field label="Phone number" hint="10-15 digits">
        <input name="phone_number" type="tel" inputMode="tel" autoComplete="tel" maxLength="20" required defaultValue={record.phone_number}/>
      </Field>
      <Field label="Class teacher name" span><input name="class_teacher_name" defaultValue={record.class_teacher_name || ''}/></Field>
      {record.type === 'nomination' && <Field label="Consent status" span><select name="consent_status" defaultValue={record.consent_status}>
        <option value="pending">Pending</option><option value="received">Received</option>
        <option value="not_required">Not required</option><option value="declined">Declined</option>
      </select></Field>}
      <Field label="Strengths" span><textarea name="strengths" rows="2" defaultValue={record.strengths || ''}/></Field>
      <Field label="Areas for development" span><textarea name="areas_for_development" rows="2" defaultValue={record.areas_for_development || ''}/></Field>
      <Field label="Special notes" span><textarea name="special_notes" rows="2" defaultValue={record.special_notes || ''}/></Field>
      {error && <div className="span"><Notice tone="danger">{error}</Notice></div>}
      <div className="form-actions span"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
        <Button type="submit" icon={Edit3} disabled={saving}>{saving ? 'Saving...' : 'Save student details'}</Button></div>
    </form>
  </Modal>
}

const projectProgressStatuses = ['not_started', 'in_progress', 'submitted', 'needs_improvement', 'completed']

function ProjectProgressEditor({ enrollment, profileId, onClose, onSaved }) {
  const [projects, setProjects] = useState(() => (enrollment.student_project_progress || []).map((item) => ({ ...item })))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const changeProject = (id, field, value) => {
    setProjects((current) => current.map((item) => item.id === id ? { ...item, [field]: value } : item))
  }

  const submit = async (event) => {
    event.preventDefault(); setSaving(true); setError('')
    for (const project of projects) {
      const original = enrollment.student_project_progress.find((item) => item.id === project.id)
      const completedAt = project.status === 'completed'
        ? (original?.status === 'completed' && original.completed_at ? original.completed_at : new Date().toISOString())
        : null
      const result = await supabase.from('student_project_progress').update({
        status: project.status,
        evidence_summary: project.evidence_summary?.trim() || null,
        trainer_feedback: project.trainer_feedback?.trim() || null,
        completed_at: completedAt,
        updated_by: profileId,
      }).eq('id', project.id)
      if (result.error) {
        setError(`${project.projects?.name || 'Project'} could not be updated: ${result.error.message}`)
        setSaving(false)
        return
      }
    }
    await onSaved()
    setSaving(false)
  }

  return <Modal title="Update project progress" subtitle={`${enrollment.students?.student_name} — ${enrollment.batches?.batch_code}`} onClose={onClose} wide>
    {projects.length ? <form onSubmit={submit}>
      <div className="project-progress-editor">
        {projects.map((item) => <section key={item.id} className="project-progress-card">
          <header><div><BookOpenCheck size={18}/><span><strong>{item.projects?.name || 'Project'}</strong><small>{item.projects?.project_code}</small></span></div><Badge>{item.status}</Badge></header>
          <div className="form-grid">
            <Field label="Progress status" span><select value={item.status} onChange={(event) => changeProject(item.id, 'status', event.target.value)}>
              {projectProgressStatuses.map((status) => <option key={status} value={status}>{labelize(status)}</option>)}
            </select></Field>
            <Field label="Evidence / work summary" span><textarea rows="2" value={item.evidence_summary || ''} onChange={(event) => changeProject(item.id, 'evidence_summary', event.target.value)} placeholder="What the student submitted or demonstrated"/></Field>
            <Field label="Feedback" span><textarea rows="2" value={item.trainer_feedback || ''} onChange={(event) => changeProject(item.id, 'trainer_feedback', event.target.value)} placeholder="Feedback or next steps"/></Field>
          </div>
        </section>)}
      </div>
      {error && <Notice tone="danger">{error}</Notice>}
      <div className="form-actions"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
        <Button type="submit" icon={ClipboardCheck} disabled={saving}>{saving ? 'Saving...' : 'Save project progress'}</Button></div>
    </form> : <><Empty title="No projects assigned" detail="Assign projects to this batch before recording student progress."/>
      <div className="form-actions"><Button type="button" variant="secondary" onClick={onClose}>Close</Button></div></>}
  </Modal>
}

function NominationConsentEditor({ nomination, onClose, onSaved }) {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const submit = async (event) => {
    event.preventDefault(); setSaving(true); setError('')
    const values = Object.fromEntries(new FormData(event.currentTarget))
    const result = await supabase.from('student_nominations')
      .update({ consent_status: values.consent_status }).eq('id', nomination.id)
    if (result.error) setError(result.error.message)
    else await onSaved()
    setSaving(false)
  }

  return <Modal title="Record student consent" subtitle={nomination.student_name} onClose={onClose}>
    <form className="form-grid" onSubmit={submit}>
      <Field label="Consent status" span><select name="consent_status" defaultValue={nomination.consent_status}>
        <option value="received">Received</option>
        <option value="not_required">Not required</option>
        <option value="pending">Pending</option>
        <option value="declined">Declined</option>
      </select></Field>
      <div className="span"><Notice>Approve and enroll becomes available only when consent is Received or Not required.</Notice></div>
      {error && <div className="span"><Notice tone="danger">{error}</Notice></div>}
      <div className="form-actions span"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
        <Button type="submit" icon={Check} disabled={saving}>{saving ? 'Saving...' : 'Save consent status'}</Button></div>
    </form>
  </Modal>
}

function SessionPlannerModal({ batches, onClose, onGenerated }) {
  const [batchId, setBatchId] = useState(batches[0]?.id || '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState(null)
  const batch = batches.find((item) => item.id === batchId)

  const generate = async () => {
    if (!batchId) { setError('Select a batch.'); return }
    setSaving(true); setError('')
    const response = await supabase.rpc('generate_batch_sessions', { p_batch_id: batchId })
    if (response.error) setError(response.error.message)
    else {
      setResult(response.data)
      await onGenerated()
    }
    setSaving(false)
  }

  return <Modal title="Generate planned sessions" subtitle="Create the weekly delivery schedule from the batch plan." onClose={onClose}>
    {!result ? <>
      <div className="form-grid">
        <Field label="Batch" span><select value={batchId} onChange={(event)=>setBatchId(event.target.value)}>
          <option value="">Select batch</option>
          {batches.map((item)=><option key={item.id} value={item.id}>{item.batch_code} - {item.name}</option>)}
        </select></Field>
      </div>
      {batch && <Notice>
        This will create up to {batch.planned_session_count} weekly sessions starting {formatDate(batch.starts_on)}.
        Existing session numbers will be kept and only missing sessions will be generated.
      </Notice>}
      {!batches.length && <Notice tone="danger">No eligible assigned batches are available.</Notice>}
      {error && <Notice tone="danger">{error}</Notice>}
      <div className="form-actions"><Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button icon={Plus} onClick={generate} disabled={saving || !batchId}>{saving ? 'Generating...' : 'Generate sessions'}</Button></div>
    </> : <div className="invite-result">
      <Notice tone="success">{result.generated_count} session{result.generated_count === 1 ? '' : 's'} generated. {result.total_count} planned sessions now exist for this batch.</Notice>
      <Button onClick={onClose}>Done</Button>
    </div>}
  </Modal>
}

const localDateTimeValue = (value) => {
  if (!value) return ''
  const date = new Date(value)
  const offset = date.getTimezoneOffset() * 60000
  return new Date(date.getTime() - offset).toISOString().slice(0,16)
}

function SessionEditorModal({ session, onClose, onSaved }) {
  const [status, setStatus] = useState(session.status)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const submit = async (event) => {
    event.preventDefault(); setSaving(true); setError('')
    const values = Object.fromEntries(new FormData(event.currentTarget))
    const plannedStartsAt = new Date(values.planned_starts_at)
    if (Number.isNaN(plannedStartsAt.getTime())) {
      setError('Enter a valid planned date and time.'); setSaving(false); return
    }
    const reason = values.cancellation_or_reschedule_reason.trim()
    if (['rescheduled','cancelled'].includes(status) && !reason) {
      setError('Provide a reason when a session is rescheduled or cancelled.'); setSaving(false); return
    }
    const duration = Number(values.planned_duration_minutes)
    const payload = {
      topic: values.topic.trim(),
      intended_outcome: values.intended_outcome.trim() || null,
      planned_starts_at: plannedStartsAt.toISOString(),
      planned_duration_minutes: duration,
      status,
      cancellation_or_reschedule_reason: ['rescheduled','cancelled'].includes(status) ? reason : null,
      delivered_outcome: values.delivered_outcome.trim() || null,
    }
    if (status === 'completed') {
      payload.actual_starts_at = session.actual_starts_at || plannedStartsAt.toISOString()
      payload.actual_duration_minutes = session.actual_duration_minutes || duration
    }
    const result = await supabase.from('sessions').update(payload).eq('id',session.id)
    if (result.error) setError(result.error.message)
    else await onSaved()
    setSaving(false)
  }

  return <Modal title={`Edit session ${session.session_number}`} subtitle={`${session.batches?.batch_code} - ${session.batches?.name}`} onClose={onClose} wide>
    <form className="form-grid" onSubmit={submit}>
      <Field label="Topic" span><input name="topic" required minLength="2" defaultValue={session.topic}/></Field>
      <Field label="Planned date and time"><input name="planned_starts_at" type="datetime-local" required defaultValue={localDateTimeValue(session.planned_starts_at)}/></Field>
      <Field label="Planned duration (minutes)"><input name="planned_duration_minutes" type="number" min="15" max="480" required defaultValue={session.planned_duration_minutes}/></Field>
      <Field label="Status" span><select value={status} onChange={(event)=>setStatus(event.target.value)}>
        {['planned','completed','rescheduled','cancelled'].map((item)=><option key={item} value={item}>{labelize(item)}</option>)}
      </select></Field>
      {['rescheduled','cancelled'].includes(status) && <Field label="Reason" span><textarea name="cancellation_or_reschedule_reason" required rows="2" defaultValue={session.cancellation_or_reschedule_reason || ''}/></Field>}
      {!['rescheduled','cancelled'].includes(status) && <input type="hidden" name="cancellation_or_reschedule_reason" value=""/>}
      <Field label="Intended outcome" span><textarea name="intended_outcome" rows="2" defaultValue={session.intended_outcome || ''}/></Field>
      <Field label="Delivered outcome" span><textarea name="delivered_outcome" rows="2" defaultValue={session.delivered_outcome || ''}/></Field>
      {error && <div className="span"><Notice tone="danger">{error}</Notice></div>}
      <div className="form-actions span"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
        <Button type="submit" icon={Edit3} disabled={saving}>{saving ? 'Saving...' : 'Save session'}</Button></div>
    </form>
  </Modal>
}

const contains = (value, query) => String(value || '').toLowerCase().includes(query.trim().toLowerCase())
const dateKey = (value) => {
  if (!value) return ''
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value
  const date = new Date(value)
  const pad = (number) => String(number).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}
const onOrAfter = (value, date) => !date || dateKey(value) >= date
const onOrBefore = (value, date) => !date || dateKey(value) <= date

function AttendanceModal({ session, profileId, onClose }) {
  const [enrollments, setEnrollments] = useState([])
  const [records, setRecords] = useState({})
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const load = async () => {
      setLoading(true)
      const [enrollmentResult, attendanceResult] = await Promise.all([
        supabase.from('batch_enrollments').select('id,students(student_name)').eq('batch_id', session.batch_id).eq('status','active'),
        supabase.from('attendance_records').select('enrollment_id,status,activity_completed,participation_rating').eq('session_id', session.id),
      ])
      if (enrollmentResult.error || attendanceResult.error) {
        setError(enrollmentResult.error?.message || attendanceResult.error?.message)
      } else {
        setEnrollments(enrollmentResult.data || [])
        const current = {}
        ;(attendanceResult.data || []).forEach((item) => { current[item.enrollment_id] = item })
        setRecords(current)
      }
      setLoading(false)
    }
    load()
  }, [session.id])

  const update = (id, status) => setRecords((current) => ({
    ...current, [id]: { ...current[id], status, activity_completed: status !== 'absent' },
  }))

  const save = async () => {
    setSaving(true); setError('')
    const rows = enrollments.map((enrollment) => ({
      school_id: session.school_id, session_id: session.id, enrollment_id: enrollment.id,
      status: records[enrollment.id]?.status || 'present',
      participation_rating: records[enrollment.id]?.status === 'absent' ? null : records[enrollment.id]?.participation_rating || 3,
      activity_completed: records[enrollment.id]?.status !== 'absent',
      recorded_by: profileId, recorded_at: new Date().toISOString(),
    }))
    const result = await supabase.from('attendance_records').upsert(rows, { onConflict: 'session_id,enrollment_id' })
    if (result.error) setError(result.error.message); else onClose()
    setSaving(false)
  }

  return <Modal title="Record attendance" subtitle={session.batches?.batch_code + ' - Session ' + session.session_number} onClose={onClose} wide>
    {error && <Notice tone="danger">{error}</Notice>}
    {loading ? <Loading label="Loading enrolled students..."/> : <>
      <div className="attendance-list">{enrollments.map((enrollment) => {
        const status = records[enrollment.id]?.status || 'present'
        return <div className="attendance-row" key={enrollment.id}><strong>{enrollment.students?.student_name}</strong>
          <div className="attendance-options">{['present','late','absent','excused'].map((option) =>
            <button type="button" key={option} className={status === option ? 'active ' + option : option} onClick={() => update(enrollment.id,option)}>{labelize(option)}</button>)}</div>
        </div>
      })}</div>
      <div className="form-actions"><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={save} disabled={saving}>{saving ? 'Saving...' : 'Save attendance'}</Button></div>
    </>}
  </Modal>
}

export function SchoolsPage() {
  const { schoolId, selectSchool, role, refreshPortal } = useAuth()
  const [editor, setEditor] = useState(false)
  const [search, setSearch] = useState('')
  const [recordState, setRecordState] = useState('')
  const [programmeStatus, setProgrammeStatus] = useState('')
  const [academicYear, setAcademicYear] = useState('')
  const isSuper = role === 'seedlore_super_admin'
  const state = useRows(async () => {
    const { data, error } = await supabase.from('schools').select('*').order('name')
    if (error) throw error
    return data
  }, [])

  const schoolYears = useMemo(() => [...new Set(state.rows.map((school) => school.academic_year_label).filter(Boolean))].sort(), [state.rows])
  const programmeStatuses = useMemo(() => [...new Set(state.rows.map((school) => school.status).filter(Boolean))].sort(), [state.rows])
  const filteredSchools = useMemo(() => state.rows.filter((school) => {
    const matchesSearch = !search || [school.name, school.school_code, school.campus_location, school.primary_contact_name]
      .some((value) => contains(value, search))
    const matchesRecord = !recordState || (recordState === 'active' ? school.is_active : !school.is_active)
    return matchesSearch && matchesRecord && (!programmeStatus || school.status === programmeStatus)
      && (!academicYear || school.academic_year_label === academicYear)
  }), [state.rows, search, recordState, programmeStatus, academicYear])

  const clearFilters = () => { setSearch(''); setRecordState(''); setProgrammeStatus(''); setAcademicYear('') }

  const saved = async (school) => {
    await state.refresh()
    await refreshPortal()
    selectSchool(school.id)
    setEditor(false)
  }

  const archiveSchool = async (school) => {
    if (!confirm('Archive ' + school.name + '? It will be removed from active school selectors.')) return
    const result = await supabase.from('schools').update({
      is_active: false, status: 'inactive', archived_at: new Date().toISOString(),
    }).eq('id', school.id)
    if (result.error) alert(result.error.message)
    else { await state.refresh(); await refreshPortal() }
  }

  const deleteSchool = async (school) => {
    if (!confirm('Permanently delete ' + school.name + '? This only succeeds when no protected operational records depend on it.')) return
    const result = await supabase.rpc('delete_empty_school', { p_school_id: school.id })
    if (result.error) alert('School could not be deleted. Archive it instead if operational records exist.\n\n' + result.error.message)
    else { await state.refresh(); await refreshPortal() }
  }

  return <>
    <PageHeader eyebrow="TENANT MANAGEMENT" title="Schools" description="Create, update and govern school tenants and onboarding."
      actions={<>{isSuper && <Button icon={Plus} onClick={() => setEditor('new')}>Add school</Button>}
        <Button variant="secondary" icon={RefreshCw} onClick={state.refresh}>Refresh</Button></>} />
    <ErrorLine error={state.error}/>
    <FilterBar count={filteredSchools.length} onClear={clearFilters}>
      <FilterField label='Search' wide><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder='Name, code, location or contact'/></FilterField>
      <FilterField label='Record'><select value={recordState} onChange={(event) => setRecordState(event.target.value)}><option value=''>Active & archived</option><option value='active'>Active</option><option value='archived'>Archived</option></select></FilterField>
      <FilterField label='Programme status'><select value={programmeStatus} onChange={(event) => setProgrammeStatus(event.target.value)}><option value=''>All statuses</option>{programmeStatuses.map((status) => <option key={status} value={status}>{labelize(status)}</option>)}</select></FilterField>
      <FilterField label='Academic year'><select value={academicYear} onChange={(event) => setAcademicYear(event.target.value)}><option value=''>All years</option>{schoolYears.map((year) => <option key={year}>{year}</option>)}</select></FilterField>
    </FilterBar>
    {state.loading ? <Loading/> : filteredSchools.length ? <div className="school-card-grid">{filteredSchools.map((school) => <article className={'school-card ' + (school.id === schoolId ? 'selected' : '')} key={school.id}>
      <div className="school-card-head"><div className="school-logo"><School size={23}/></div><Badge>{school.status}</Badge></div>
      <h2>{school.name}</h2><p><MapPin size={15}/>{school.campus_location}</p>
      <div className="school-facts"><div><span>School code</span><b>{school.school_code}</b></div>
        <div><span>Academic year</span><b>{school.academic_year_label}</b></div>
        <div><span>Capacity</span><b>{school.expected_student_capacity}</b></div>
        <div><span>Start date</span><b>{formatDate(school.operational_start_date)}</b></div></div>
      <footer className="school-card-footer"><div><span title={school.primary_contact_name || ''}>{school.primary_contact_name || 'No primary contact'}</span>
        {school.primary_contact_email && <small title={school.primary_contact_email}>{school.primary_contact_email}</small>}</div>
        <div className="card-actions"><Button variant="table" onClick={() => selectSchool(school.id)}>Select</Button>
          <Button variant="table" icon={Edit3} onClick={() => setEditor(school)}>Edit</Button>
          {isSuper && school.is_active && <Button variant="table" icon={Archive} onClick={() => archiveSchool(school)}>Archive</Button>}
          {isSuper && <Button variant="danger-table" icon={Trash2} onClick={() => deleteSchool(school)}>Delete</Button>}</div></footer>
    </article>)}</div> : <Empty title={state.rows.length ? 'No schools match these filters' : 'No schools created'} detail={state.rows.length ? 'Clear or adjust the filters to see more schools.' : isSuper ? 'Use Add school to create the first school tenant.' : 'Ask a Super Admin to create a school.'}/>}
    {editor && <SchoolEditorModal school={editor === 'new' ? null : editor} onClose={() => setEditor(false)} onSaved={saved}/>}
  </>
}

export function PeoplePage() {
  const { role: currentRole } = useAuth()
  const isSuper = currentRole === 'seedlore_super_admin'
  const [selectedProfile, setSelectedProfile] = useState(null)
  const [passwordProfile, setPasswordProfile] = useState(null)
  const [inviteOpen, setInviteOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [schoolFilter, setSchoolFilter] = useState('')
  const [roleFilter, setRoleFilter] = useState('')
  const [authFilter, setAuthFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const state = useRows(async () => {
    const { data, error } = await supabase.from('profiles').select(
      '*,platform_roles:platform_roles!platform_roles_profile_id_fkey(role),school_memberships:school_memberships!school_memberships_profile_id_fkey(id,school_id,profile_id,role,status,ended_at,schools(name,school_code))'
    ).order('full_name')
    if (error) throw error
    return data
  }, [])
  const schoolOptions = useMemo(() => {
    const options = new Map()
    state.rows.forEach((profile) => (profile.school_memberships || []).forEach((membership) => {
      if (membership.status === 'active' && !membership.ended_at && membership.schools) {
        options.set(membership.school_id, membership.schools)
      }
    }))
    return [...options.entries()].map(([id, school]) => ({ id, ...school })).sort((a,b) => a.name.localeCompare(b.name))
  }, [state.rows])
  const filteredPeople = useMemo(() => state.rows.filter((profile) => {
    const memberships = (profile.school_memberships || []).filter((item) => item.status === 'active' && !item.ended_at)
    const roles = [...(profile.platform_roles || []).map((item) => item.role), ...memberships.map((item) => item.role), profile.invited_role].filter(Boolean)
    return (!search || [profile.full_name, profile.email, profile.phone_number].some((value) => contains(value, search)))
      && (!schoolFilter || memberships.some((item) => item.school_id === schoolFilter))
      && (!roleFilter || roles.includes(roleFilter))
      && (!authFilter || (authFilter === 'linked' ? profile.auth_user_id : !profile.auth_user_id))
      && (!statusFilter || profile.status === statusFilter)
  }), [state.rows, search, schoolFilter, roleFilter, authFilter, statusFilter])
  const clearFilters = () => { setSearch(''); setSchoolFilter(''); setRoleFilter(''); setAuthFilter(''); setStatusFilter('') }
  const columns = [
    { key: 'person', label: 'Person', render: (r) => <div className="person-cell"><div className="avatar small">{r.full_name.slice(0,1)}</div><div><strong>{r.full_name}</strong><small>{r.email}</small></div></div> },
    { key: 'role', label: 'Role', render: (r) => {
      const platformRole = r.platform_roles?.[0]?.role
      const activeMemberships = (r.school_memberships || []).filter((item) => item.status === 'active' && !item.ended_at)
      return <div className="access-tags">{platformRole && <Badge>{roleLabels[platformRole]}</Badge>}
        {activeMemberships.map((item) => <Badge key={item.id}>{roleLabels[item.role]}</Badge>)}
        {!platformRole && !activeMemberships.length && r.invited_role && <Badge>Invited {roleLabels[r.invited_role]}</Badge>}
        {!platformRole && !activeMemberships.length && !r.invited_role && <Badge>unassigned</Badge>}</div>
    }},
    { key: 'school', label: 'School', render: (r) => r.platform_roles?.some((item) => ['seedlore_super_admin','seedlore_admin'].includes(item.role)) ? <span className="global-access">All schools</span>
      : <div className="school-tags">{(r.school_memberships || []).filter((item) => item.status === 'active' && !item.ended_at)
        .map((item) => <span key={item.id}>{item.schools?.name}</span>)}
        {!r.school_memberships?.some((item) => item.status === 'active' && !item.ended_at)
          && (r.platform_roles?.some((item) => item.role === 'seedlore_trainer') ? 'Assign from Trainers' : 'Not assigned')}</div> },
    { key: 'auth', label: 'Auth', render: (r) => <span className={r.auth_user_id ? 'auth-linked' : 'auth-pending'}>{r.auth_user_id ? <CheckCircle2 size={15}/> : <Clock3 size={15}/>} {r.auth_user_id ? 'Linked' : 'Invite pending'}</span> },
    { key: 'status', label: 'Status', render: (r) => <Badge>{r.status}</Badge> },
    { key: 'actions', label: '', render: (r) => {
      const isTrainer = r.platform_roles?.some((item) => item.role === 'seedlore_trainer')
      const isTeacher = (r.school_memberships || []).some((item) =>
        item.role === 'school_teacher' && item.status === 'active' && !item.ended_at)
      return <div className="row-actions">
        {isTrainer ? <span className="cell-sub">Use Trainers → Assign</span>
          : <Button variant="table" icon={School}
            onClick={(event) => { event.stopPropagation(); setSelectedProfile(r) }}>Manage school access</Button>}
        {isSuper && (isTeacher || isTrainer) && <Button variant="secondary" icon={KeyRound}
          onClick={(event) => { event.stopPropagation(); setPasswordProfile(r) }}>Password access</Button>}
      </div>
    } },
  ]
  return <>
    <PageHeader eyebrow="IDENTITY & ACCESS" title="People and access" description="Invite school users, assign roles, and configure school, class and batch access."
      actions={<>{isSuper && <Button icon={UserPlus} onClick={() => setInviteOpen(true)}>Invite teacher or trainer</Button>}
        <Button variant="secondary" icon={RefreshCw} onClick={state.refresh}>Refresh</Button></>} />
    <ErrorLine error={state.error}/>
    <div className="stats-strip"><div><Users/><span><b>{state.rows.length}</b> Profiles</span></div>
      <div><UserCheck/><span><b>{state.rows.filter((r) => r.auth_user_id).length}</b> Auth linked</span></div>
      <div><Send/><span><b>{state.rows.filter((r) => !r.auth_user_id).length}</b> Pending</span></div></div>
    <FilterBar count={filteredPeople.length} onClear={clearFilters}>
      <FilterField label="Search" wide><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Name, email or phone"/></FilterField>
      <FilterField label="School"><select value={schoolFilter} onChange={(event) => setSchoolFilter(event.target.value)}><option value="">All schools</option>{schoolOptions.map((school) => <option key={school.id} value={school.id}>{school.school_code} - {school.name}</option>)}</select></FilterField>
      <FilterField label="Role"><select value={roleFilter} onChange={(event) => setRoleFilter(event.target.value)}><option value="">All roles</option>{Object.entries(roleLabels).map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></FilterField>
      <FilterField label="Auth"><select value={authFilter} onChange={(event) => setAuthFilter(event.target.value)}><option value="">All Auth states</option><option value="linked">Linked</option><option value="pending">Invite pending</option></select></FilterField>
      <FilterField label="Account"><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="">All account states</option>{['invited','active','suspended','inactive'].map((status) => <option key={status} value={status}>{labelize(status)}</option>)}</select></FilterField>
    </FilterBar>
    <Panel><DataTable columns={columns} rows={filteredPeople} emptyTitle={state.rows.length ? 'No profiles match these filters' : 'No profiles found'}/></Panel>
    {selectedProfile && <AccessAssignmentModal profile={selectedProfile} onClose={() => setSelectedProfile(null)}
      onSaved={state.refresh}/>}
    {passwordProfile && <PasswordAccessModal profile={passwordProfile}
      onClose={() => setPasswordProfile(null)} onSaved={state.refresh}/>}
    {inviteOpen && <InvitePortalUserModal onClose={() => setInviteOpen(false)} onSaved={state.refresh}/>}
  </>
}

export function BatchesPage() {
  const { schoolId, role } = useAuth()
  const [editor, setEditor] = useState(false)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [gradeFilter, setGradeFilter] = useState('')
  const [courseFilter, setCourseFilter] = useState('')
  const [periodFilter, setPeriodFilter] = useState('')
  const [teacherFilter, setTeacherFilter] = useState('')
  const [trainerFilter, setTrainerFilter] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const canManage = ['seedlore_super_admin','seedlore_admin'].includes(role)
  const isSuper = role === 'seedlore_super_admin'
  const state = useRows(async () => {
    if (!schoolId) return []
    const { data, error } = await supabase.from('batches')
      .select('*,batch_classes(class_id,school_classes(id,class_code,display_name,grade,section)),academic_periods(academic_year,term_name),courses(id,name),batch_teachers(teacher_membership_id,school_memberships!batch_teachers_teacher_membership_id_fkey(profiles!school_memberships_profile_id_fkey(full_name))),batch_trainers(trainer_profile_id,is_lead,profiles!batch_trainers_trainer_profile_id_fkey(full_name)),batch_projects(project_id)')
      .eq('school_id', schoolId).is('archived_at', null).order('starts_on')
    if (error) throw error
    return data
  }, [schoolId])

  const batchOptions = useMemo(() => ({
    statuses: [...new Set(state.rows.map((batch) => batch.status))].filter(Boolean).sort(),
    grades: [...new Set(state.rows.flatMap((batch) => (batch.batch_classes || []).map((item) => item.school_classes?.grade)))].filter(Boolean).sort((a,b) => a-b),
    courses: [...new Map(state.rows.filter((batch) => batch.courses).map((batch) => [batch.courses.id, batch.courses])).values()].sort((a,b) => a.name.localeCompare(b.name)),
    periods: [...new Map(state.rows.filter((batch) => batch.academic_periods).map((batch) => [batch.academic_period_id, batch.academic_periods])).entries()],
    teachers: [...new Map(state.rows.flatMap((batch) => (batch.batch_teachers || []).map((item) => [item.teacher_membership_id, item.school_memberships?.profiles?.full_name]).filter(([,name]) => name))).entries()].sort((a,b) => a[1].localeCompare(b[1])),
    trainers: [...new Map(state.rows.flatMap((batch) => (batch.batch_trainers || []).map((item) => [item.trainer_profile_id, item.profiles?.full_name]).filter(([,name]) => name))).entries()].sort((a,b) => a[1].localeCompare(b[1])),
  }), [state.rows])
  const filteredBatches = useMemo(() => state.rows.filter((batch) =>
    (!search || [batch.batch_code, batch.name].some((value) => contains(value, search)))
    && (!statusFilter || batch.status === statusFilter)
    && (!gradeFilter || (batch.batch_classes || []).some((item) => String(item.school_classes?.grade) === gradeFilter))
    && (!courseFilter || batch.course_id === courseFilter)
    && (!periodFilter || batch.academic_period_id === periodFilter)
    && (!teacherFilter || (batch.batch_teachers || []).some((item) => item.teacher_membership_id === teacherFilter))
    && (!trainerFilter || (batch.batch_trainers || []).some((item) => item.trainer_profile_id === trainerFilter))
    && onOrAfter(batch.starts_on, dateFrom) && onOrBefore(batch.starts_on, dateTo)
  ), [state.rows, search, statusFilter, gradeFilter, courseFilter, periodFilter, teacherFilter, trainerFilter, dateFrom, dateTo])
  const clearFilters = () => {
    setSearch(''); setStatusFilter(''); setGradeFilter(''); setCourseFilter(''); setPeriodFilter('')
    setTeacherFilter(''); setTrainerFilter(''); setDateFrom(''); setDateTo('')
  }

  const saved = async () => { setEditor(false); await state.refresh() }

  const archiveBatch = async (batch) => {
    if (!confirm('Archive ' + batch.batch_code + '?')) return
    const result = await supabase.from('batches').update({
      archived_at: new Date().toISOString(), status: 'cancelled',
    }).eq('id', batch.id)
    if (result.error) alert(result.error.message); else state.refresh()
  }

  const deleteBatch = async (batch) => {
    if (!confirm('Permanently delete ' + batch.batch_code + '? This only succeeds if no protected delivery or student records depend on it.')) return
    const result = await supabase.from('batches').delete().eq('id', batch.id)
    if (result.error) alert('Batch could not be deleted. Archive it instead when historical records exist.\n\n' + result.error.message)
    else state.refresh()
  }

  return <>
    <PageHeader eyebrow="PROGRAMME PLANNING" title="Batches" description="Create and manage cohort capacity, schedule, ownership and delivery status."
      actions={<>{canManage && schoolId && <Button icon={Plus} onClick={() => setEditor('new')}>Add batch</Button>}
        <Button variant="secondary" icon={RefreshCw} onClick={state.refresh}>Refresh</Button></>} />
    <ErrorLine error={state.error}/>
    {schoolId && <FilterBar count={filteredBatches.length} onClear={clearFilters}>
      <FilterField label="Search" wide><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Batch code or name"/></FilterField>
      <FilterField label="Status"><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="">All statuses</option>{batchOptions.statuses.map((status) => <option key={status} value={status}>{labelize(status)}</option>)}</select></FilterField>
      <FilterField label="Grade"><select value={gradeFilter} onChange={(event) => setGradeFilter(event.target.value)}><option value="">All grades</option>{batchOptions.grades.map((grade) => <option key={grade} value={grade}>Class {grade}</option>)}</select></FilterField>
      <FilterField label="Course"><select value={courseFilter} onChange={(event) => setCourseFilter(event.target.value)}><option value="">All courses</option>{batchOptions.courses.map((course) => <option key={course.id} value={course.id}>{course.name}</option>)}</select></FilterField>
      <FilterField label="Academic period"><select value={periodFilter} onChange={(event) => setPeriodFilter(event.target.value)}><option value="">All periods</option>{batchOptions.periods.map(([id,period]) => <option key={id} value={id}>{period.academic_year} - {period.term_name}</option>)}</select></FilterField>
      {canManage && <FilterField label="Teacher"><select value={teacherFilter} onChange={(event) => setTeacherFilter(event.target.value)}><option value="">All teachers</option>{batchOptions.teachers.map(([id,name]) => <option key={id} value={id}>{name}</option>)}</select></FilterField>}
      {canManage && <FilterField label="Trainer"><select value={trainerFilter} onChange={(event) => setTrainerFilter(event.target.value)}><option value="">All trainers</option>{batchOptions.trainers.map(([id,name]) => <option key={id} value={id}>{name}</option>)}</select></FilterField>}
      <FilterField label="Starts from"><input type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)}/></FilterField>
      <FilterField label="Starts by"><input type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)}/></FilterField>
    </FilterBar>}
    {!schoolId ? <Empty title="Select a school first" detail="Choose an active school from the top selector before managing batches."/>
      : state.loading ? <Loading/> : filteredBatches.length ? <div className="batch-card-grid">{filteredBatches.map((batch) => <article className="batch-card" key={batch.id}>
      <header><div><span className="batch-code">{batch.batch_code}</span><h2>{batch.name}</h2></div><Badge>{batch.status}</Badge></header>
      <div className="batch-card-course"><BookOpenCheck size={17}/><span>{batch.courses?.name}</span></div>
      <div className="batch-card-stats"><div><span>Classes</span><b>{(batch.batch_classes || []).map((item) => item.school_classes?.class_code || item.school_classes?.display_name).filter(Boolean).join(', ') || 'No eligible classes'}</b></div>
        <div><span>Capacity</span><b>{batch.max_capacity}</b></div><div><span>Sessions</span><b>{batch.planned_session_count}</b></div>
        <div><span>Hours</span><b>{batch.planned_hours}</b></div></div>
      <Progress value={batch.status === 'completed' ? 100 : batch.status === 'active' ? 32 : 0} label="Programme window"/>
      <footer className="batch-card-footer"><div><span>{formatDate(batch.starts_on)} - {formatDate(batch.ends_on)}</span>
        <small>{batch.batch_teachers?.length || 0} teachers | {batch.batch_trainers?.length || 0} trainers</small></div>
        {canManage && <div className="card-actions"><Button variant="table" icon={Edit3} onClick={() => setEditor(batch)}>Edit</Button>
          {isSuper && <Button variant="table" icon={Archive} onClick={() => archiveBatch(batch)}>Archive</Button>}
          {isSuper && <Button variant="danger-table" icon={Trash2} onClick={() => deleteBatch(batch)}>Delete</Button>}</div>}</footer>
    </article>)}</div> : <Empty title={state.rows.length ? 'No batches match these filters' : 'No active batches'} detail={state.rows.length ? 'Clear or adjust the filters to see more batches.' : canManage ? 'Use Add batch to create the first cohort for this school.' : 'No assigned batches are available.'}/>}
    {editor && <BatchEditorModal batch={editor === 'new' ? null : editor} schoolId={schoolId} onClose={() => setEditor(false)} onSaved={saved}/>}
  </>
}

export function NominationsPage() {
  const nominationEligibleStatuses = ['nominations_open','selection_in_progress','ready_to_start','active']
  const { schoolId, role, portal } = useAuth()
  const isSuperAdmin = role === 'seedlore_super_admin'
  const canCreate = role === 'school_teacher'
  const canApprove = ['school_teacher','seedlore_admin','seedlore_super_admin'].includes(role)
  const [open, setOpen] = useState(false)
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)
  const [batches, setBatches] = useState([])
  const [batchLoadError, setBatchLoadError] = useState('')
  const [detailsEditor, setDetailsEditor] = useState(null)
  const [consentEditor, setConsentEditor] = useState(null)
  const [nominationBatchId, setNominationBatchId] = useState('')
  const [search, setSearch] = useState('')
  const [batchFilter, setBatchFilter] = useState('')
  const [gradeFilter, setGradeFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [consentFilter, setConsentFilter] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const state = useRows(async () => {
    if (!schoolId) return []
    const { data, error } = await supabase.from('student_nominations')
      .select('*,batches(batch_code,name),school_classes(grade,section)')
      .eq('school_id', schoolId).order('created_at', { ascending: false })
    if (error) throw error
    return data
  }, [schoolId])

  const nominationOptions = useMemo(() => ({
    batches: [...new Map(state.rows.filter((item) => item.batches).map((item) => [item.batch_id, item.batches])).entries()],
    grades: [...new Set(state.rows.map((item) => item.school_classes?.grade))].filter(Boolean).sort((a,b) => a-b),
    statuses: [...new Set(state.rows.map((item) => item.status))].filter(Boolean).sort(),
    consents: [...new Set(state.rows.map((item) => item.consent_status))].filter(Boolean).sort(),
  }), [state.rows])
  const filteredNominations = useMemo(() => state.rows.filter((item) =>
    (!search || [item.student_name, item.phone_number].some((value) => contains(value, search)))
    && (!batchFilter || item.batch_id === batchFilter)
    && (!gradeFilter || String(item.school_classes?.grade) === gradeFilter)
    && (!statusFilter || (statusFilter === 'needs_review'
      ? ['submitted','under_review','consent_pending'].includes(item.status) : item.status === statusFilter))
    && (!consentFilter || item.consent_status === consentFilter)
    && onOrAfter(item.submitted_at || item.created_at, dateFrom)
    && onOrBefore(item.submitted_at || item.created_at, dateTo)
  ), [state.rows, search, batchFilter, gradeFilter, statusFilter, consentFilter, dateFrom, dateTo])
  const clearFilters = () => {
    setSearch(''); setBatchFilter(''); setGradeFilter(''); setStatusFilter(''); setConsentFilter(''); setDateFrom(''); setDateTo('')
  }

  useEffect(() => {
    if (!schoolId) return
    setBatchLoadError('')
    supabase.from('batches')
      .select('id,batch_code,name,class_id,status,batch_classes(class_id,school_classes(id,class_code,display_name))')
      .eq('school_id', schoolId).is('archived_at', null).order('batch_code')
      .then(({ data, error }) => {
        if (error) {
          setBatches([])
          setBatchLoadError('Assigned batches could not be loaded: ' + error.message)
        } else setBatches(data || [])
      })
  }, [schoolId, open])

  const submit = async (event) => {
    event.preventDefault(); setSaving(true); setFormError('')
    const values = Object.fromEntries(new FormData(event.currentTarget))
    const membership = portal.school_memberships.find((m) => m.school_id === schoolId && m.role === 'school_teacher')
    const payload = {
      school_id: schoolId, class_id: values.class_id, batch_id: values.batch_id,
      student_name: values.student_name.trim(), phone_number: values.phone_number.trim(),
      strengths: values.strengths || null, areas_for_development: values.areas_for_development || null,
      special_notes: values.special_notes || null, status: 'submitted', consent_status: values.consent_status,
      nominated_by_membership_id: membership?.membership_id, submitted_at: new Date().toISOString(),
      class_teacher_name: portal.name,
    }
    const result = await supabase.from('student_nominations').insert(payload)
    if (result.error) setFormError(result.error.message)
    else { setOpen(false); setNominationBatchId(''); state.refresh() }
    setSaving(false)
  }

  const nominationClasses = (batches.find((batch) => batch.id === nominationBatchId)?.batch_classes || [])
    .map((item) => item.school_classes).filter(Boolean)

  const approve = async (id) => {
    const result = await supabase.rpc('approve_and_enroll_nomination', { p_nomination_id: id, p_decision_notes: 'Approved in Schools Portal' })
    if (result.error) alert(result.error.message)
    else state.refresh()
  }

  const columns = [
    { key:'student', label:'Student', render:(r)=><div><strong>{r.student_name}</strong><small className="cell-sub"><Phone size={12}/>{r.phone_number}</small></div> },
    { key:'batch', label:'Batch', render:(r)=><div><strong>{r.batches?.batch_code}</strong><small className="cell-sub">Class {r.school_classes?.grade}-{r.school_classes?.section}</small></div> },
    { key:'consent', label:'Consent', render:(r)=><Badge>{r.consent_status}</Badge> },
    { key:'status', label:'Nomination', render:(r)=><Badge>{r.status}</Badge> },
    { key:'submitted', label:'Submitted', render:(r)=>formatDate(r.submitted_at) },
    { key:'actions', label:'', render:(r)=> {
      const canApproveRow = canApprove && ['submitted','under_review','consent_pending','approved'].includes(r.status)
      if (!isSuperAdmin && !canApproveRow) return null
      return <div className="table-actions">
        {isSuperAdmin && r.status !== 'enrolled' && <Button variant="table" icon={Edit3} onClick={(event)=>{
          event.stopPropagation(); setDetailsEditor({ type:'nomination', ...r })
        }}>Edit details</Button>}
        {canApproveRow && !['received','not_required'].includes(r.consent_status) && <Button variant="table" icon={Edit3} onClick={(event)=>{
          event.stopPropagation(); setConsentEditor(r)
        }}>Record consent</Button>}
        {canApproveRow && <Button variant="table" icon={Check} onClick={(event)=>{event.stopPropagation();approve(r.id)}}
          disabled={!['received','not_required'].includes(r.consent_status)}
          title={!['received','not_required'].includes(r.consent_status) ? 'Record consent before enrolling this student.' : ''}>Approve & enroll</Button>}
      </div>
    } },
  ]
  return <>
    <PageHeader eyebrow="STUDENT INTAKE" title="Nominations" description="Teacher nominations, consent readiness, review and capacity-safe enrollment."
      actions={<>{canCreate && <Button icon={Plus} onClick={()=>setOpen(true)}>New nomination</Button>}<Button variant="secondary" icon={RefreshCw} onClick={state.refresh}>Refresh</Button></>} />
    <ErrorLine error={state.error}/>
    <FilterBar count={filteredNominations.length} onClear={clearFilters}>
      <FilterField label="Student search" wide><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Student name or phone"/></FilterField>
      <FilterField label="Batch"><select value={batchFilter} onChange={(event) => setBatchFilter(event.target.value)}><option value="">All batches</option>{nominationOptions.batches.map(([id,batch]) => <option key={id} value={id}>{batch.batch_code}</option>)}</select></FilterField>
      <FilterField label="Grade"><select value={gradeFilter} onChange={(event) => setGradeFilter(event.target.value)}><option value="">All grades</option>{nominationOptions.grades.map((grade) => <option key={grade} value={grade}>Class {grade}</option>)}</select></FilterField>
      <FilterField label="Nomination"><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="">All statuses</option><option value="needs_review">Needs review</option>{nominationOptions.statuses.map((status) => <option key={status} value={status}>{labelize(status)}</option>)}</select></FilterField>
      <FilterField label="Consent"><select value={consentFilter} onChange={(event) => setConsentFilter(event.target.value)}><option value="">All consent states</option>{nominationOptions.consents.map((status) => <option key={status} value={status}>{labelize(status)}</option>)}</select></FilterField>
      <FilterField label="Submitted from"><input type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)}/></FilterField>
      <FilterField label="Submitted by"><input type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)}/></FilterField>
    </FilterBar>
    <Panel>{state.loading ? <Loading/> : <DataTable columns={columns} rows={filteredNominations} emptyTitle={state.rows.length ? 'No nominations match these filters' : 'No nominations found'}/>}</Panel>
    {open && <Modal title="Nominate a student" subtitle="Submit a student from one of your assigned classes to an eligible batch." onClose={()=>{setOpen(false);setNominationBatchId('')}}>
      <form onSubmit={submit} className="form-grid"><Field label="Batch" span><select name="batch_id" required value={nominationBatchId} onChange={(event)=>setNominationBatchId(event.target.value)}><option value="">Select batch</option>
        {batches.map((b)=>{
          const eligible = nominationEligibleStatuses.includes(b.status)
          return <option key={b.id} value={b.id} disabled={!eligible}>{b.batch_code} - {b.name}{eligible ? '' : ` (${labelize(b.status)} - nominations not open)`}</option>
        })}</select></Field>
        {batchLoadError && <div className="span"><Notice tone="danger">{batchLoadError}</Notice></div>}
        {!batchLoadError && batches.length === 0 && <div className="span"><Notice>No batches are assigned to your teacher account. Ask an administrator to assign you to a batch.</Notice></div>}
        {!batchLoadError && batches.length > 0 && !batches.some((batch)=>nominationEligibleStatuses.includes(batch.status)) && <div className="span"><Notice>
          Your assigned {batches.length === 1 ? 'batch is' : 'batches are'} not open for nominations yet. An administrator must change the batch status to Nominations Open.
        </Notice></div>}
        <Field label="Student class" span><select name="class_id" required disabled={!nominationBatchId}><option value="">Select the student's class</option>{nominationClasses.map((schoolClass) => <option key={schoolClass.id} value={schoolClass.id}>{schoolClass.class_code || schoolClass.display_name}</option>)}</select></Field>
        <Field label="Student name"><input name="student_name" required minLength="2"/></Field>
        <Field label="Phone number"><input name="phone_number" required placeholder="+91..."/></Field>
        <Field label="Consent status"><select name="consent_status" defaultValue="pending"><option value="pending">Pending</option><option value="received">Received</option><option value="not_required">Not required</option></select></Field>
        <Field label="Strengths" span><textarea name="strengths" rows="2"/></Field>
        <Field label="Areas for development" span><textarea name="areas_for_development" rows="2"/></Field>
        <Field label="Special notes" span><textarea name="special_notes" rows="2"/></Field>
        {formError && <div className="span"><Notice tone="danger">{formError}</Notice></div>}
        <div className="form-actions span"><Button type="button" variant="secondary" onClick={()=>{setOpen(false);setNominationBatchId('')}}>Cancel</Button><Button type="submit" disabled={saving}>{saving ? 'Submitting...' : 'Submit nomination'}</Button></div>
      </form>
    </Modal>}
    {detailsEditor && <StudentDetailsEditor
      record={detailsEditor}
      onClose={()=>setDetailsEditor(null)}
      onSaved={async()=>{ setDetailsEditor(null); await state.refresh() }}/>
    }
    {consentEditor && <NominationConsentEditor
      nomination={consentEditor}
      onClose={()=>setConsentEditor(null)}
      onSaved={async()=>{ setConsentEditor(null); await state.refresh() }}/>
    }
  </>
}

export function DeliveryPage() {
  const { schoolId, role, profileId } = useAuth()
  const canDeliver = ['seedlore_super_admin','seedlore_admin','seedlore_trainer'].includes(role)
  const canGenerateSessions = ['seedlore_super_admin','seedlore_trainer'].includes(role)
  const [attendance, setAttendance] = useState(null)
  const [editingSession, setEditingSession] = useState(null)
  const [plannerOpen, setPlannerOpen] = useState(false)
  const [plannableBatches, setPlannableBatches] = useState([])
  const [search, setSearch] = useState('')
  const [batchFilter, setBatchFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [periodFilter, setPeriodFilter] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const state = useRows(async () => {
    if (!schoolId) return []
    const { data, error } = await supabase.from('sessions').select('*,batches(batch_code,name)').eq('school_id',schoolId).order('planned_starts_at')
    if (error) throw error
    return data
  }, [schoolId])
  useEffect(() => {
    if (!schoolId || !canGenerateSessions) { setPlannableBatches([]); return }
    supabase.from('batches')
      .select('id,batch_code,name,starts_on,ends_on,schedule_day,schedule_start_time,schedule_end_time,timezone,planned_session_count,status')
      .eq('school_id',schoolId).is('archived_at',null).order('batch_code')
      .then(({ data, error }) => {
        if (error) setPlannableBatches([])
        else setPlannableBatches((data || []).filter((batch)=>!['completed','cancelled'].includes(batch.status)))
      })
  }, [schoolId, canGenerateSessions])
  const sessionOptions = useMemo(() => ({
    batches: [...new Map(state.rows.filter((item) => item.batches).map((item) => [item.batch_id, item.batches])).entries()],
    statuses: [...new Set(state.rows.map((item) => item.status))].filter(Boolean).sort(),
  }), [state.rows])
  const filteredSessions = useMemo(() => {
    const now = new Date()
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate())
    const todayEnd = new Date(todayStart); todayEnd.setHours(23,59,59,999)
    const weekEnd = new Date(todayEnd); weekEnd.setDate(weekEnd.getDate() + 7)
    return state.rows.filter((session) => {
      const planned = new Date(session.planned_starts_at)
      const matchesPeriod = !periodFilter
        || (periodFilter === 'upcoming' && planned >= now && session.status === 'planned')
        || (periodFilter === 'today' && planned >= todayStart && planned <= todayEnd)
        || (periodFilter === 'week' && planned >= todayStart && planned <= weekEnd)
        || (periodFilter === 'completed' && session.status === 'completed')
      return (!search || contains(session.topic, search))
        && (!batchFilter || session.batch_id === batchFilter)
        && (!statusFilter || session.status === statusFilter)
        && matchesPeriod && onOrAfter(session.planned_starts_at, dateFrom) && onOrBefore(session.planned_starts_at, dateTo)
    })
  }, [state.rows, search, batchFilter, statusFilter, periodFilter, dateFrom, dateTo])
  const clearFilters = () => { setSearch(''); setBatchFilter(''); setStatusFilter(''); setPeriodFilter(''); setDateFrom(''); setDateTo('') }
  const complete = async (session) => {
    const result = await supabase.from('sessions').update({
      status:'completed', actual_starts_at:session.planned_starts_at,
      actual_duration_minutes:session.planned_duration_minutes,
      delivered_outcome:session.delivered_outcome || 'Session completed as planned.',
    }).eq('id',session.id)
    if (result.error) alert(result.error.message); else state.refresh()
  }
  const columns = [
    {key:'number',label:'#',render:(r)=><span className={'session-index ' + r.status}>{r.session_number}</span>},
    {key:'session',label:'Session',render:(r)=><div><strong>{r.topic}</strong><small className="cell-sub">{r.batches?.batch_code}</small></div>},
    {key:'date',label:'Planned date',render:(r)=>formatDate(r.planned_starts_at,true)},
    {key:'duration',label:'Duration',render:(r)=>(r.actual_duration_minutes || r.planned_duration_minutes) + ' min'},
    {key:'status',label:'Status',render:(r)=><Badge>{r.status}</Badge>},
    {key:'action',label:'',render:(r)=>canDeliver ? <div className="table-actions">
      <Button variant="table" icon={Edit3} onClick={()=>setEditingSession(r)}>Edit</Button>
      {r.status === 'planned' && <Button variant="table" icon={ClipboardCheck} onClick={()=>setAttendance(r)}>Take attendance</Button>}
      {r.status === 'planned' && <Button variant="table" icon={Check} onClick={()=>complete(r)}>Mark complete</Button>}
      {r.status === 'completed' && <Button variant="table" icon={ClipboardCheck} onClick={()=>setAttendance(r)}>Edit attendance</Button>}
    </div> : null},
  ]
  return <>
    <PageHeader eyebrow="PROGRAMME DELIVERY" title="Session delivery" description="Session schedule, completion and delivered learning outcomes."
      actions={<>{canGenerateSessions && <Button icon={Plus} onClick={()=>setPlannerOpen(true)}>Generate planned sessions</Button>}
        <Button variant="secondary" icon={RefreshCw} onClick={state.refresh}>Refresh</Button></>}/>
    <ErrorLine error={state.error}/>
    <FilterBar count={filteredSessions.length} onClear={clearFilters}>
      <FilterField label="Topic search" wide><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Session topic"/></FilterField>
      <FilterField label="Batch"><select value={batchFilter} onChange={(event) => setBatchFilter(event.target.value)}><option value="">All batches</option>{sessionOptions.batches.map(([id,batch]) => <option key={id} value={id}>{batch.batch_code}</option>)}</select></FilterField>
      <FilterField label="Quick view"><select value={periodFilter} onChange={(event) => setPeriodFilter(event.target.value)}><option value="">All sessions</option><option value="upcoming">Upcoming</option><option value="today">Today</option><option value="week">Next 7 days</option><option value="completed">Completed</option></select></FilterField>
      <FilterField label="Status"><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="">All statuses</option>{sessionOptions.statuses.map((status) => <option key={status} value={status}>{labelize(status)}</option>)}</select></FilterField>
      <FilterField label="From"><input type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)}/></FilterField>
      <FilterField label="To"><input type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)}/></FilterField>
    </FilterBar>
    <Panel>{state.loading?<Loading/>:<DataTable columns={columns} rows={filteredSessions} emptyTitle={state.rows.length ? 'No sessions match these filters' : 'No sessions planned'}/>}</Panel>
    {attendance && <AttendanceModal session={attendance} profileId={profileId} onClose={()=>setAttendance(null)}/>}
    {editingSession && <SessionEditorModal
      session={editingSession}
      onClose={()=>setEditingSession(null)}
      onSaved={async()=>{ setEditingSession(null); await state.refresh() }}/>
    }
    {plannerOpen && <SessionPlannerModal
      batches={plannableBatches}
      onClose={()=>setPlannerOpen(false)}
      onGenerated={state.refresh}/>
    }
  </>
}

export function StudentsPage() {
  const { schoolId, role, profileId } = useAuth()
  const isSuperAdmin = role === 'seedlore_super_admin'
  const [detailsEditor, setDetailsEditor] = useState(null)
  const [progressEditor, setProgressEditor] = useState(null)
  const [search, setSearch] = useState('')
  const [batchFilter, setBatchFilter] = useState('')
  const [gradeFilter, setGradeFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [projectFilter, setProjectFilter] = useState('')
  const state = useRows(async () => {
    if (!schoolId) return []
    const { data, error } = await supabase.from('batch_enrollments')
      .select('id,batch_id,status,enrolled_at,students(id,student_name,phone_number,class_teacher_name,strengths,areas_for_development,special_notes,school_classes(grade,section,display_name,class_code)),batches(batch_code,name),student_project_progress(id,project_id,status,evidence_summary,trainer_feedback,completed_at,projects(project_code,name,sequence_number))')
      .eq('school_id',schoolId).order('enrolled_at',{ascending:false})
    if (error) throw error
    return data
  }, [schoolId])
  const studentOptions = useMemo(() => ({
    batches: [...new Map(state.rows.filter((item) => item.batches).map((item) => [item.batch_id, item.batches])).entries()],
    grades: [...new Set(state.rows.map((item) => item.students?.school_classes?.grade))].filter(Boolean).sort((a,b) => a-b),
    statuses: [...new Set(state.rows.map((item) => item.status))].filter(Boolean).sort(),
  }), [state.rows])
  const filteredStudents = useMemo(() => state.rows.filter((item) => {
    const progress = item.student_project_progress || []
    const matchesProject = !projectFilter || (projectFilter === 'needs_attention'
      ? progress.some((project) => ['in_progress','submitted','needs_improvement'].includes(project.status))
      : progress.some((project) => project.status === projectFilter))
    return (!search || [item.students?.student_name, item.students?.phone_number].some((value) => contains(value, search)))
      && (!batchFilter || item.batch_id === batchFilter)
      && (!gradeFilter || String(item.students?.school_classes?.grade) === gradeFilter)
      && (!statusFilter || item.status === statusFilter) && matchesProject
  }), [state.rows, search, batchFilter, gradeFilter, statusFilter, projectFilter])
  const clearFilters = () => { setSearch(''); setBatchFilter(''); setGradeFilter(''); setStatusFilter(''); setProjectFilter('') }
  const columns = [
    {key:'student',label:'Student',render:(r)=><div className="person-cell"><div className="avatar small">{r.students?.student_name?.slice(0,1)}</div><div><strong>{r.students?.student_name}</strong><small>{r.students?.phone_number}</small></div></div>},
    {key:'batch',label:'Batch',render:(r)=><div><strong>{r.batches?.batch_code}</strong><small className="cell-sub">{r.batches?.name} · {r.students?.school_classes?.class_code || r.students?.school_classes?.display_name}</small></div>},
    {key:'projects',label:'Project progress',render:(r)=>{
      const all=r.student_project_progress||[]; const done=all.filter((p)=>p.status==='completed').length; const value=all.length?100*done/all.length:0
      return <div className="table-progress"><Progress value={value} tone="green"/><small>{done}/{all.length} completed</small></div>
    }},
    {key:'enrolled',label:'Enrolled',render:(r)=>formatDate(r.enrolled_at)},
    {key:'status',label:'Status',render:(r)=><Badge>{r.status}</Badge>},
    {key:'actions',label:'Actions',render:(r)=>isSuperAdmin ? <div className="row-actions">
      <Button variant="table" icon={ClipboardCheck} onClick={(event)=>{ event.stopPropagation(); setProgressEditor(r) }}>Update projects</Button>
      <Button variant="table" icon={Edit3} onClick={(event)=>{ event.stopPropagation(); setDetailsEditor({ type:'student', ...r.students }) }}>Edit details</Button>
    </div> : null},
  ]
  return <>
    <PageHeader eyebrow="LEARNING RECORDS" title="Student progress" description="Authorized student enrollment and project completion view."
      actions={<Button variant="secondary" icon={RefreshCw} onClick={state.refresh}>Refresh</Button>}/>
    <ErrorLine error={state.error}/>
    <FilterBar count={filteredStudents.length} onClear={clearFilters}>
      <FilterField label="Student search" wide><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Student name or phone"/></FilterField>
      <FilterField label="Batch"><select value={batchFilter} onChange={(event) => setBatchFilter(event.target.value)}><option value="">All batches</option>{studentOptions.batches.map(([id,batch]) => <option key={id} value={id}>{batch.batch_code}</option>)}</select></FilterField>
      <FilterField label="Grade"><select value={gradeFilter} onChange={(event) => setGradeFilter(event.target.value)}><option value="">All grades</option>{studentOptions.grades.map((grade) => <option key={grade} value={grade}>Class {grade}</option>)}</select></FilterField>
      <FilterField label="Enrollment"><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="">All enrollment states</option>{studentOptions.statuses.map((status) => <option key={status} value={status}>{labelize(status)}</option>)}</select></FilterField>
      <FilterField label="Project state"><select value={projectFilter} onChange={(event) => setProjectFilter(event.target.value)}><option value="">All project states</option><option value="needs_attention">Needs attention</option>{['not_started','in_progress','submitted','needs_improvement','completed'].map((status) => <option key={status} value={status}>{labelize(status)}</option>)}</select></FilterField>
    </FilterBar>
    <Panel>{state.loading?<Loading/>:<DataTable columns={columns} rows={filteredStudents} emptyTitle={state.rows.length ? 'No students match these filters' : 'No enrolled students'}/>}</Panel>
    {detailsEditor && <StudentDetailsEditor
      record={detailsEditor}
      onClose={()=>setDetailsEditor(null)}
      onSaved={async()=>{ setDetailsEditor(null); await state.refresh() }}/>
    }
    {progressEditor && <ProjectProgressEditor
      enrollment={progressEditor}
      profileId={profileId}
      onClose={()=>setProgressEditor(null)}
      onSaved={async()=>{ setProgressEditor(null); await state.refresh() }}/>
    }
  </>
}
