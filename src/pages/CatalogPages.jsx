import { useEffect, useMemo, useState } from 'react'
import { Archive, BookOpenCheck, Edit3, Link2, Plus, RefreshCw, RotateCcw, Trash2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { Badge, Button, DataTable, Empty, Field, FilterBar, FilterField, Loading, Modal, Notice, PageHeader, Panel } from '../components/UI'

const contains = (value, query) => String(value || '').toLowerCase().includes(query.trim().toLowerCase())
const cleanCode = (value) => value.trim().toUpperCase().replace(/[^A-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '')

function ClassEditor({ row, schoolId, periods, onClose, onSaved }) {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const submit = async (event) => {
    event.preventDefault(); setSaving(true); setError('')
    const values = Object.fromEntries(new FormData(event.currentTarget))
    const payload = {
      school_id: schoolId,
      academic_period_id: values.academic_period_id,
      grade: Number(values.grade),
      section: values.section.trim().toUpperCase(),
      description: values.description.trim() || null,
      is_active: values.is_active === 'true',
    }
    const result = row
      ? await supabase.from('school_classes').update(payload).eq('id', row.id).select().single()
      : await supabase.from('school_classes').insert(payload).select().single()
    if (result.error) setError(result.error.message)
    else onSaved(result.data)
    setSaving(false)
  }
  return <Modal title={row ? 'Edit class' : 'Add class'} subtitle="The class code is generated from the school code, grade, section and description." onClose={onClose}>
    <form className="form-grid" onSubmit={submit}>
      <Field label="Academic period" span><select name="academic_period_id" required defaultValue={row?.academic_period_id || periods.find((item) => item.is_current)?.id || periods[0]?.id || ''}>
        <option value="">Select academic period</option>{periods.map((period) => <option key={period.id} value={period.id}>{period.academic_year} — {period.term_name}</option>)}
      </select></Field>
      <Field label="Grade"><input name="grade" type="number" min="1" max="12" required defaultValue={row?.grade || 5}/></Field>
      <Field label="Section"><input name="section" required maxLength="12" defaultValue={row?.section || 'A'}/></Field>
      <Field label="Description" span hint="Optional; for example Primary, Middle or Science."><input name="description" maxLength="80" defaultValue={row?.description || ''}/></Field>
      <Field label="Status" span><select name="is_active" defaultValue={String(row?.is_active ?? true)}><option value="true">Active</option><option value="false">Archived</option></select></Field>
      {error && <div className="span"><Notice tone="danger">{error}</Notice></div>}
      <div className="form-actions span"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
        <Button type="submit" disabled={saving}>{saving ? 'Saving...' : row ? 'Save class' : 'Create class'}</Button></div>
    </form>
  </Modal>
}

export function ClassesPage() {
  const { schoolId: activeSchoolId } = useAuth()
  const [schools, setSchools] = useState([])
  const [schoolId, setSchoolId] = useState(activeSchoolId || '')
  const [periods, setPeriods] = useState([])
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [editor, setEditor] = useState(null)
  const [search, setSearch] = useState('')
  const [periodFilter, setPeriodFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('active')

  useEffect(() => {
    supabase.from('schools').select('id,name,school_code,is_active').order('name').then(({ data, error: loadError }) => {
      if (loadError) setError(loadError.message)
      else {
        setSchools(data || [])
        setSchoolId((current) => current || data?.[0]?.id || '')
      }
    })
  }, [])
  useEffect(() => { if (activeSchoolId) setSchoolId(activeSchoolId) }, [activeSchoolId])

  const load = async () => {
    if (!schoolId) { setRows([]); setPeriods([]); setLoading(false); return }
    setLoading(true); setError('')
    const [classResult, periodResult] = await Promise.all([
      supabase.from('school_classes').select('*,academic_periods(academic_year,term_name,is_current)').eq('school_id', schoolId).order('grade').order('section'),
      supabase.from('academic_periods').select('id,academic_year,term_name,is_current,starts_on').eq('school_id', schoolId).order('starts_on', { ascending: false }),
    ])
    if (classResult.error || periodResult.error) setError(classResult.error?.message || periodResult.error?.message)
    else { setRows(classResult.data || []); setPeriods(periodResult.data || []) }
    setLoading(false)
  }
  useEffect(() => { load() }, [schoolId])

  const filtered = useMemo(() => rows.filter((row) =>
    (!search || [row.class_code, row.display_name, row.description].some((value) => contains(value, search)))
    && (!periodFilter || row.academic_period_id === periodFilter)
    && (!statusFilter || (statusFilter === 'active' ? row.is_active : !row.is_active)),
  ), [rows, search, periodFilter, statusFilter])

  const setActive = async (row, isActive) => {
    const result = await supabase.from('school_classes').update({ is_active: isActive }).eq('id', row.id)
    if (result.error) setError(result.error.message); else load()
  }
  const remove = async (row) => {
    if (!confirm(`Permanently delete ${row.class_code}? This succeeds only when no records depend on it.`)) return
    const result = await supabase.from('school_classes').delete().eq('id', row.id)
    if (result.error) setError(`Class could not be deleted. Archive it when history exists. ${result.error.message}`)
    else load()
  }
  const columns = [
    { key: 'class', label: 'Class', render: (row) => <div className="primary-cell"><b>{row.class_code}</b><small>{row.display_name}{row.description ? ` — ${row.description}` : ''}</small></div> },
    { key: 'period', label: 'Academic period', render: (row) => `${row.academic_periods?.academic_year || '—'} / ${row.academic_periods?.term_name || '—'}` },
    { key: 'status', label: 'Status', render: (row) => <Badge>{row.is_active ? 'active' : 'archived'}</Badge> },
    { key: 'actions', label: 'Actions', render: (row) => <div className="row-actions"><Button variant="secondary" icon={Edit3} onClick={() => setEditor(row)}>Edit</Button>
      {row.is_active ? <Button variant="secondary" icon={Archive} onClick={() => setActive(row, false)}>Archive</Button>
        : <Button variant="secondary" icon={RotateCcw} onClick={() => setActive(row, true)}>Restore</Button>}
      <Button variant="danger" icon={Trash2} onClick={() => remove(row)}>Delete</Button></div> },
  ]
  return <>
    <PageHeader eyebrow="ACADEMIC STRUCTURE" title="Classes" description="Create and manage school-specific classes and academic-period identities."
      actions={<><Button icon={Plus} onClick={() => setEditor('new')} disabled={!schoolId || !periods.length}>Add class</Button><Button variant="secondary" icon={RefreshCw} onClick={load}>Refresh</Button></>}/>
    {error && <Notice tone="danger">{error}</Notice>}
    <FilterBar count={filtered.length} onClear={() => { setSearch(''); setPeriodFilter(''); setStatusFilter('active') }}>
      <FilterField label="School" wide><select value={schoolId} onChange={(event) => setSchoolId(event.target.value)}><option value="">Select school</option>{schools.map((school) => <option key={school.id} value={school.id}>{school.school_code} — {school.name}</option>)}</select></FilterField>
      <FilterField label="Search" wide><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Class code or description"/></FilterField>
      <FilterField label="Academic period"><select value={periodFilter} onChange={(event) => setPeriodFilter(event.target.value)}><option value="">All periods</option>{periods.map((period) => <option key={period.id} value={period.id}>{period.academic_year} — {period.term_name}</option>)}</select></FilterField>
      <FilterField label="Status"><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="">Active & archived</option><option value="active">Active</option><option value="archived">Archived</option></select></FilterField>
    </FilterBar>
    {!periods.length && !loading && schoolId && <Notice>No academic period exists for this school. Create the school academic period before adding classes.</Notice>}
    <Panel>{loading ? <Loading/> : <DataTable columns={columns} rows={filtered} emptyTitle="No classes match this selection"/>}</Panel>
    {editor && <ClassEditor row={editor === 'new' ? null : editor} schoolId={schoolId} periods={periods} onClose={() => setEditor(null)} onSaved={() => { setEditor(null); load() }}/>}
  </>
}

function CourseEditor({ assignment, school, profileId, onClose, onSaved }) {
  const course = assignment?.courses
  const [saving, setSaving] = useState(false), [error, setError] = useState('')
  const submit = async (event) => {
    event.preventDefault(); setSaving(true); setError('')
    const values = Object.fromEntries(new FormData(event.currentTarget))
    const definition = { course_code: cleanCode(values.course_code), name: values.name.trim(), description: values.description.trim() || null }
    const assignmentActive = values.is_active === 'true'
    if (!definition.course_code) { setError('Enter a valid course code.'); setSaving(false); return }
    if (course) {
      const courseResult = await supabase.from('courses').update(definition).eq('id', course.id)
      const assignmentResult = courseResult.error ? null : await supabase.from('school_courses').update({ is_active: assignmentActive }).eq('id', assignment.id)
      if (courseResult.error || assignmentResult?.error) setError(courseResult.error?.message || assignmentResult.error.message)
      else onSaved()
    } else {
      const courseResult = await supabase.from('courses').insert({ ...definition, is_active: true, created_by: profileId }).select().single()
      if (courseResult.error) setError(courseResult.error.message)
      else {
        const assignmentResult = await supabase.from('school_courses').insert({ school_id: school.id, course_id: courseResult.data.id, is_active: assignmentActive, assigned_by: profileId })
        if (assignmentResult.error) {
          await supabase.from('courses').delete().eq('id', courseResult.data.id)
          setError(assignmentResult.error.message)
        } else onSaved()
      }
    }
    setSaving(false)
  }
  return <Modal title={course ? 'Edit course' : 'Create school course'} subtitle={school?.name} onClose={onClose}>
    <form className="form-grid" onSubmit={submit}>
      <Field label="Course code"><input name="course_code" required defaultValue={course?.course_code || `${school?.school_code || 'SCHOOL'}-`}/></Field>
      <Field label="Status"><select name="is_active" defaultValue={String(assignment?.is_active ?? true)}><option value="true">Active</option><option value="false">Archived</option></select></Field>
      <Field label="Course name" span><input name="name" required minLength="2" defaultValue={course?.name || ''}/></Field>
      <Field label="Description" span><textarea name="description" rows="3" defaultValue={course?.description || ''}/></Field>
      {course && <div className="span"><Notice>Course definition edits affect every school sharing this catalog course. Archive the school assignment to change only this school’s availability.</Notice></div>}
      {error && <div className="span"><Notice tone="danger">{error}</Notice></div>}
      <div className="form-actions span"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save course'}</Button></div>
    </form>
  </Modal>
}

function AssignCourseModal({ school, assignedCourseIds, onClose, onSaved }) {
  const [courses, setCourses] = useState([])
  const [courseId, setCourseId] = useState('')
  const [includeProjects, setIncludeProjects] = useState(true)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    supabase.from('courses').select('id,course_code,name,description,is_active').eq('is_active', true).order('name')
      .then(({ data, error: loadError }) => {
        if (loadError) setError(loadError.message)
        else {
          const available = (data || []).filter((course) => !assignedCourseIds.includes(course.id))
          setCourses(available)
          setCourseId(available[0]?.id || '')
        }
        setLoading(false)
      })
  }, [school.id, assignedCourseIds.join(',')])
  const assign = async () => {
    if (!courseId) return
    setSaving(true); setError('')
    const result = await supabase.rpc('assign_course_to_school', {
      p_school_id: school.id, p_course_id: courseId, p_include_projects: includeProjects,
    })
    if (result.error) setError(result.error.message)
    else onSaved()
    setSaving(false)
  }
  return <Modal title="Assign existing course" subtitle={school.name} onClose={onClose}>
    {loading ? <Loading label="Loading catalog courses..."/> : <>
      {courses.length ? <div className="form-grid">
        <Field label="Catalog course" span><select value={courseId} onChange={(event) => setCourseId(event.target.value)}>{courses.map((course) => <option key={course.id} value={course.id}>{course.course_code} — {course.name}</option>)}</select></Field>
        <label className="catalog-checkbox span"><input type="checkbox" checked={includeProjects} onChange={(event) => setIncludeProjects(event.target.checked)}/><span><strong>Assign active projects</strong><small>Add all active projects currently defined for this course. They can be archived individually afterward.</small></span></label>
      </div> : <Empty title="No unassigned courses" detail="Every active catalog course is already assigned to this school."/>}
      {error && <Notice tone="danger">{error}</Notice>}
      <div className="form-actions"><Button variant="secondary" onClick={onClose}>Cancel</Button><Button icon={Link2} onClick={assign} disabled={saving || !courseId}>{saving ? 'Assigning...' : 'Assign course'}</Button></div>
    </>}
  </Modal>
}

function ProjectEditor({ assignment, schoolCourse, school, profileId, onClose, onSaved }) {
  const project = assignment?.projects
  const [saving, setSaving] = useState(false), [error, setError] = useState('')
  const [sequence, setSequence] = useState(project?.sequence_number || '')
  useEffect(() => {
    if (project || !schoolCourse?.course_id) return
    supabase.from('projects').select('sequence_number').eq('course_id', schoolCourse.course_id)
      .order('sequence_number', { ascending: false }).limit(1).maybeSingle()
      .then(({ data, error: sequenceError }) => {
        if (sequenceError) setError(sequenceError.message)
        else setSequence((data?.sequence_number || 0) + 1)
      })
  }, [project?.id, schoolCourse?.course_id])
  const projectError = (message, selectedSequence) => message?.includes('course_project_sequence_unique')
    ? `Sequence ${selectedSequence} is already used by another project in this course. Choose a different sequence.`
    : message
  const submit = async (event) => {
    event.preventDefault(); setSaving(true); setError('')
    const values = Object.fromEntries(new FormData(event.currentTarget))
    const definition = {
      course_id: schoolCourse.course_id, project_code: cleanCode(values.project_code), name: values.name.trim(),
      description: values.description.trim() || null, sequence_number: Number(values.sequence_number),
      is_required: values.is_required === 'true',
    }
    const assignmentActive = values.is_active === 'true'
    if (!definition.project_code) { setError('Enter a valid project code.'); setSaving(false); return }
    if (project) {
      const projectResult = await supabase.from('projects').update(definition).eq('id', project.id)
      const assignmentResult = projectResult.error ? null : await supabase.from('school_projects').update({ is_active: assignmentActive }).eq('id', assignment.id)
      if (projectResult.error || assignmentResult?.error) setError(projectError(projectResult.error?.message || assignmentResult.error.message, definition.sequence_number))
      else onSaved()
    } else {
      const projectResult = await supabase.from('projects').insert({ ...definition, is_active: true }).select().single()
      if (projectResult.error) setError(projectError(projectResult.error.message, definition.sequence_number))
      else {
        const assignmentResult = await supabase.from('school_projects').insert({ school_id: school.id, school_course_id: schoolCourse.id, project_id: projectResult.data.id, is_active: assignmentActive, assigned_by: profileId })
        if (assignmentResult.error) {
          await supabase.from('projects').delete().eq('id', projectResult.data.id)
          setError(assignmentResult.error.message)
        } else onSaved()
      }
    }
    setSaving(false)
  }
  return <Modal title={project ? 'Edit project' : 'Add school project'} subtitle={`${schoolCourse.courses?.name} — ${school?.name}`} onClose={onClose}>
    <form className="form-grid" onSubmit={submit}>
      <Field label="Project code"><input name="project_code" required defaultValue={project?.project_code || `${school?.school_code || 'SCHOOL'}-${schoolCourse.courses?.course_code || 'COURSE'}-P`}/></Field>
      <Field label="Sequence"><input name="sequence_number" type="number" min="1" required value={sequence} onChange={(event) => setSequence(event.target.value)}/></Field>
      <Field label="Project name" span><input name="name" required minLength="2" defaultValue={project?.name || ''}/></Field>
      <Field label="Required"><select name="is_required" defaultValue={String(project?.is_required ?? true)}><option value="true">Required</option><option value="false">Optional</option></select></Field>
      <Field label="Status"><select name="is_active" defaultValue={String(assignment?.is_active ?? true)}><option value="true">Active</option><option value="false">Archived</option></select></Field>
      <Field label="Description" span><textarea name="description" rows="3" defaultValue={project?.description || ''}/></Field>
      {project && <div className="span"><Notice>Project definition edits affect every school sharing this catalog project. Archive its school assignment to change only this school.</Notice></div>}
      {error && <div className="span"><Notice tone="danger">{error}</Notice></div>}
      <div className="form-actions span"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save project'}</Button></div>
    </form>
  </Modal>
}

export function LearningCatalogPage() {
  const { schoolId, schools, profileId } = useAuth()
  const [selectedSchoolId, setSelectedSchoolId] = useState(schoolId || schools[0]?.id || '')
  const [rows, setRows] = useState([]), [loading, setLoading] = useState(true), [error, setError] = useState('')
  const [courseEditor, setCourseEditor] = useState(null), [projectEditor, setProjectEditor] = useState(null)
  const [assignOpen, setAssignOpen] = useState(false), [message, setMessage] = useState('')
  const [search, setSearch] = useState(''), [status, setStatus] = useState('active')
  useEffect(() => { if (!selectedSchoolId && schools.length) setSelectedSchoolId(schools[0].id) }, [schools.length])
  useEffect(() => { if (schoolId) setSelectedSchoolId(schoolId) }, [schoolId])
  const school = schools.find((item) => item.id === selectedSchoolId)
  const load = async () => {
    if (!selectedSchoolId) { setRows([]); setLoading(false); return }
    setLoading(true); setError('')
    const { data, error: loadError } = await supabase.from('school_courses').select(
      'id,school_id,course_id,is_active,archived_at,courses(id,course_code,name,description,is_active),school_projects(id,project_id,is_active,archived_at,projects(id,project_code,name,description,sequence_number,is_required,is_active))'
    ).eq('school_id', selectedSchoolId)
    if (loadError) setError(loadError.message)
    else setRows((data || []).map((row) => ({ ...row, school_projects: [...(row.school_projects || [])].sort((a,b) => (a.projects?.sequence_number || 0) - (b.projects?.sequence_number || 0)) })).sort((a,b) => (a.courses?.name || '').localeCompare(b.courses?.name || '')))
    setLoading(false)
  }
  useEffect(() => { load() }, [selectedSchoolId])
  const filtered = useMemo(() => rows.filter((row) =>
    (!search || [row.courses?.course_code, row.courses?.name, ...(row.school_projects || []).flatMap((item) => [item.projects?.project_code, item.projects?.name])].some((value) => contains(value, search)))
    && (!status || (status === 'active' ? row.is_active : !row.is_active))
  ), [rows, search, status])

  const setCourseActive = async (row, active) => {
    const result = await supabase.from('school_courses').update({ is_active: active }).eq('id', row.id)
    if (result.error) setError(result.error.message); else load()
  }
  const setProjectActive = async (item, active) => {
    const result = await supabase.from('school_projects').update({ is_active: active }).eq('id', item.id)
    if (result.error) setError(result.error.message); else load()
  }
  const removeProject = async (item) => {
    if (!confirm(`Delete ${item.projects?.project_code} from this school? Used projects must be archived instead.`)) return
    const result = await supabase.from('school_projects').delete().eq('id', item.id)
    if (result.error) { setError(result.error.message); return }
    const remaining = await supabase.from('school_projects').select('id', { count: 'exact', head: true }).eq('project_id', item.project_id)
    if (!remaining.error && remaining.count === 0) await supabase.from('projects').delete().eq('id', item.project_id)
    load()
  }
  const removeCourse = async (row) => {
    if (!confirm(`Remove ${row.courses?.course_code} from ${school?.name}? The shared catalog course will remain available to other schools.`)) return
    setError(''); setMessage('')
    const result = await supabase.rpc('remove_course_from_school', {
      p_school_id: selectedSchoolId, p_course_id: row.course_id,
    })
    if (result.error) setError(result.error.message)
    else {
      setMessage(result.data === 'archived'
        ? 'The course has batch or student history, so it was archived for this school instead of deleted.'
        : 'The course assignment was removed from this school. The catalog course remains available for reassignment.')
      load()
    }
  }
  return <>
    <PageHeader eyebrow="LEARNING CATALOG" title="Courses & projects" description="Create, assign and govern each school's learning catalogue."
      actions={<><Button icon={Link2} onClick={() => setAssignOpen(true)} disabled={!school}>Assign existing</Button><Button variant="secondary" icon={Plus} onClick={() => setCourseEditor('new')} disabled={!school}>Create new</Button><Button variant="secondary" icon={RefreshCw} onClick={load}>Refresh</Button></>}/>
    {error && <Notice tone="danger">{error}</Notice>}
    {message && <Notice tone="success">{message}</Notice>}
    <FilterBar count={filtered.length} onClear={() => { setSearch(''); setStatus('active') }}>
      <FilterField label="School" wide><select value={selectedSchoolId} onChange={(event) => setSelectedSchoolId(event.target.value)}>{schools.map((item) => <option key={item.id} value={item.id}>{item.code} — {item.name}</option>)}</select></FilterField>
      <FilterField label="Search" wide><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Course or project"/></FilterField>
      <FilterField label="Status"><select value={status} onChange={(event) => setStatus(event.target.value)}><option value="">Active & archived</option><option value="active">Active</option><option value="archived">Archived</option></select></FilterField>
    </FilterBar>
    {loading ? <Loading/> : filtered.length ? <div className="catalog-grid">{filtered.map((row) => <Panel key={row.id} title={`${row.courses?.course_code} — ${row.courses?.name}`} subtitle={`${(row.school_projects || []).filter((item) => item.is_active).length} active projects`} action={<div className="row-actions"><Badge>{row.is_active ? 'active' : 'archived'}</Badge><Button variant="secondary" icon={Edit3} onClick={() => setCourseEditor(row)}>Edit</Button>{row.is_active ? <Button variant="secondary" icon={Archive} onClick={() => setCourseActive(row,false)}>Archive</Button> : <Button variant="secondary" icon={RotateCcw} onClick={() => setCourseActive(row,true)}>Restore</Button>}<Button variant="danger" icon={Trash2} onClick={() => removeCourse(row)}>Remove</Button></div>}>
        <div className="catalog-project-head"><span>Projects assigned to this school</span><Button variant="secondary" icon={Plus} disabled={!row.is_active} onClick={() => setProjectEditor({ course: row, assignment: null })}>Add project</Button></div>
        {(row.school_projects || []).length ? <div className="catalog-project-list">{row.school_projects.map((item) => <article key={item.id}><div><BookOpenCheck size={17}/><span><strong>{item.projects?.project_code} — {item.projects?.name}</strong><small>Sequence {item.projects?.sequence_number} · {item.projects?.is_required ? 'Required' : 'Optional'}</small></span></div><div className="row-actions"><Badge>{item.is_active ? 'active' : 'archived'}</Badge><Button variant="secondary" icon={Edit3} onClick={() => setProjectEditor({ course: row, assignment: item })}>Edit</Button>{item.is_active ? <Button variant="secondary" icon={Archive} onClick={() => setProjectActive(item,false)}>Archive</Button> : <Button variant="secondary" icon={RotateCcw} onClick={() => setProjectActive(item,true)}>Restore</Button>}<Button variant="danger" icon={Trash2} onClick={() => removeProject(item)}>Delete</Button></div></article>)}</div>
          : <Empty title="No projects assigned" detail="Add the first school-specific project for this course."/>}
      </Panel>)}</div> : <Empty title="No school courses match this selection" detail="Create a course for the selected school."/>}
    {assignOpen && school && <AssignCourseModal school={school} assignedCourseIds={rows.map((row) => row.course_id)} onClose={() => setAssignOpen(false)} onSaved={() => { setAssignOpen(false); setMessage('The existing course and selected projects were assigned to this school.'); load() }}/>}
    {courseEditor && <CourseEditor assignment={courseEditor === 'new' ? null : courseEditor} school={school} profileId={profileId} onClose={() => setCourseEditor(null)} onSaved={() => { setCourseEditor(null); load() }}/>}
    {projectEditor && <ProjectEditor assignment={projectEditor.assignment} schoolCourse={projectEditor.course} school={school} profileId={profileId} onClose={() => setProjectEditor(null)} onSaved={() => { setProjectEditor(null); load() }}/>}
  </>
}
