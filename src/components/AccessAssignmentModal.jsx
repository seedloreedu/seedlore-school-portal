import { useEffect, useMemo, useState } from 'react'
import { BookOpenCheck, Check, GraduationCap, School, ShieldCheck, Users } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { Badge, Button, Empty, Field, Loading, Modal, Notice } from './UI'
import { roleLabels } from '../lib/format'

const schoolRoles = ['school_teacher']

export default function AccessAssignmentModal({ profile, onClose, onSaved }) {
  const { schools, schoolId: currentSchoolId, profileId: actorProfileId } = useAuth()
  const firstMembership = profile.school_memberships?.find((item) => item.status === 'active')
  const [schoolId, setSchoolId] = useState(firstMembership?.school_id || currentSchoolId || schools[0]?.id || '')
  const [role, setRole] = useState(firstMembership?.role || 'school_teacher')
  const [classes, setClasses] = useState([])
  const [batches, setBatches] = useState([])
  const [selectedClasses, setSelectedClasses] = useState([])
  const [selectedBatches, setSelectedBatches] = useState([])
  const [existingClassIds, setExistingClassIds] = useState([])
  const [existingBatchIds, setExistingBatchIds] = useState([])
  const [membershipId, setMembershipId] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  useEffect(() => {
    if (!schoolId) return
    const loadSchool = async () => {
      setLoading(true); setError('')
      const [classResult, batchResult, membershipResult] = await Promise.all([
        supabase.from('school_classes')
          .select('id,class_code,display_name,grade,section,teacher_class_assignments(id,ended_at)')
          .eq('school_id', schoolId).eq('is_active', true).order('grade'),
        supabase.from('batches')
          .select('id,batch_code,name,class_id,status,batch_classes(class_id)')
          .eq('school_id', schoolId).is('archived_at', null).order('batch_code'),
        supabase.from('school_memberships')
          .select('id,role,status,ended_at').eq('profile_id', profile.id).eq('school_id', schoolId),
      ])
      const loadError = classResult.error || batchResult.error || membershipResult.error
      if (loadError) setError(loadError.message)
      else {
        setClasses(classResult.data || [])
        setBatches(batchResult.data || [])
        const active = (membershipResult.data || []).find((item) => item.status === 'active' && !item.ended_at)
        setRole(active?.role || 'school_teacher')
      }
      setLoading(false)
    }
    loadSchool()
  }, [schoolId, profile.id])

  useEffect(() => {
    if (!schoolId || !role) return
    const loadAssignments = async () => {
      setError(''); setSuccess('')
      const result = await supabase.from('school_memberships')
        .select('id,status,teacher_class_assignments(class_id,ended_at),batch_teachers(batch_id)')
        .eq('profile_id', profile.id).eq('school_id', schoolId).eq('role', role).maybeSingle()
      if (result.error) {
        setError(result.error.message)
        return
      }
      const membership = result.data
      setMembershipId(membership?.id || '')
      if (role === 'school_teacher' && membership) {
        const classIds = (membership.teacher_class_assignments || [])
          .filter((item) => !item.ended_at).map((item) => item.class_id)
        const batchIds = (membership.batch_teachers || []).map((item) => item.batch_id)
        setSelectedClasses(classIds); setExistingClassIds(classIds)
        setSelectedBatches(batchIds); setExistingBatchIds(batchIds)
      } else {
        setSelectedClasses([]); setExistingClassIds([])
        setSelectedBatches([]); setExistingBatchIds([])
      }
    }
    loadAssignments()
  }, [schoolId, role, profile.id])

  const eligibleBatches = useMemo(
    () => batches.filter((batch) => (batch.batch_classes || []).some((item) => selectedClasses.includes(item.class_id))),
    [batches, selectedClasses],
  )

  const activeTeacherCount = (schoolClass) =>
    (schoolClass.teacher_class_assignments || []).filter((assignment) => !assignment.ended_at).length

  const toggleClass = (classId) => {
    const removing = selectedClasses.includes(classId)
    if (removing) {
      const remainingClassIds = selectedClasses.filter((id) => id !== classId)
      setSelectedClasses(remainingClassIds)
      const noLongerEligibleIds = batches.filter((batch) =>
        !(batch.batch_classes || []).some((item) => remainingClassIds.includes(item.class_id))
      ).map((batch) => batch.id)
      setSelectedBatches((current) => current.filter((id) => !noLongerEligibleIds.includes(id)))
    } else {
      setSelectedClasses((current) => [...current, classId])
      const classBatchIds = batches.filter((batch) => (batch.batch_classes || []).some((item) => item.class_id === classId)).map((batch) => batch.id)
      setSelectedBatches((current) => [...new Set([...current, ...classBatchIds])])
    }
  }

  const toggleBatch = (batchId) => {
    setSelectedBatches((current) =>
      current.includes(batchId) ? current.filter((id) => id !== batchId) : [...current, batchId],
    )
  }

  const save = async () => {
    if (!schoolId) { setError('Select a school.'); return }
    if (role === 'school_teacher' && selectedClasses.length === 0) {
      setError('Select at least one class for the teacher.'); return
    }
    setSaving(true); setError(''); setSuccess('')
    const now = new Date().toISOString()

    const membershipResult = await supabase.from('school_memberships').upsert({
      school_id: schoolId, profile_id: profile.id, role, status: 'active',
      invited_by: actorProfileId, activated_at: now, ended_at: null,
    }, { onConflict: 'school_id,profile_id,role' }).select('id').single()

    if (membershipResult.error) {
      setError(membershipResult.error.message); setSaving(false); return
    }

    const nextMembershipId = membershipResult.data.id
    setMembershipId(nextMembershipId)

    if (role !== 'school_teacher') {
      const oldTeacherResult = await supabase.from('school_memberships').select('id')
        .eq('profile_id', profile.id).eq('school_id', schoolId).eq('role', 'school_teacher').maybeSingle()
      if (oldTeacherResult.error) {
        setError(oldTeacherResult.error.message); setSaving(false); return
      }
      if (oldTeacherResult.data?.id) {
        const oldTeacherMembershipId = oldTeacherResult.data.id
        const removeOldBatches = await supabase.from('batch_teachers').delete()
          .eq('teacher_membership_id', oldTeacherMembershipId)
        if (removeOldBatches.error) {
          setError(removeOldBatches.error.message); setSaving(false); return
        }
        const endOldClasses = await supabase.from('teacher_class_assignments')
          .update({ ended_at: now }).eq('teacher_membership_id', oldTeacherMembershipId).is('ended_at', null)
        if (endOldClasses.error) {
          setError(endOldClasses.error.message); setSaving(false); return
        }
      }
    }

    const otherRoleResult = await supabase.from('school_memberships')
      .update({ status: 'inactive', ended_at: now })
      .eq('profile_id', profile.id).eq('school_id', schoolId).neq('role', role)
    if (otherRoleResult.error) {
      setError(otherRoleResult.error.message); setSaving(false); return
    }

    if (role === 'school_teacher') {
      const removedBatchIds = existingBatchIds.filter((id) => !selectedBatches.includes(id))
      if (removedBatchIds.length) {
        const removeBatchResult = await supabase.from('batch_teachers').delete()
          .eq('teacher_membership_id', nextMembershipId).in('batch_id', removedBatchIds)
        if (removeBatchResult.error) {
          setError(removeBatchResult.error.message); setSaving(false); return
        }
      }

      const removedClassIds = existingClassIds.filter((id) => !selectedClasses.includes(id))
      if (removedClassIds.length) {
        const endClassResult = await supabase.from('teacher_class_assignments')
          .update({ ended_at: now }).eq('teacher_membership_id', nextMembershipId).in('class_id', removedClassIds)
        if (endClassResult.error) {
          setError(endClassResult.error.message); setSaving(false); return
        }
      }

      const classRows = selectedClasses.map((classId) => ({
        school_id: schoolId, class_id: classId, teacher_membership_id: nextMembershipId,
        is_primary: false, assigned_by: actorProfileId, ended_at: null,
      }))
      const classResult = await supabase.from('teacher_class_assignments').upsert(classRows, {
        onConflict: 'class_id,teacher_membership_id',
      })
      if (classResult.error) {
        setError(classResult.error.message); setSaving(false); return
      }

      const validBatchIds = selectedBatches.filter((batchId) =>
        eligibleBatches.some((batch) => batch.id === batchId),
      )
      if (validBatchIds.length) {
        const batchRows = validBatchIds.map((batchId) => ({
          batch_id: batchId, school_id: schoolId, teacher_membership_id: nextMembershipId,
          assigned_by: actorProfileId,
        }))
        const batchResult = await supabase.from('batch_teachers').upsert(batchRows, {
          onConflict: 'batch_id,teacher_membership_id',
        })
        if (batchResult.error) {
          setError(batchResult.error.message); setSaving(false); return
        }
      }
    }

    if (profile.invited_role) {
      const profileResult = await supabase.from('profiles').update({ invited_role: null }).eq('id', profile.id)
      if (profileResult.error) {
        setError(profileResult.error.message); setSaving(false); return
      }
    }

    setExistingClassIds(selectedClasses)
    setExistingBatchIds(selectedBatches)
    setSuccess(profile.full_name + ' is now assigned to the selected school.')
    setSaving(false)
    await onSaved()
  }

  const activeRoles = (profile.school_memberships || [])
    .filter((item) => item.status === 'active' && !item.ended_at)

  return <Modal title="Assign school access" subtitle="Tag a person to a school and configure their operational scope." onClose={onClose} wide>
    <div className="assignment-person">
      <div className="avatar">{profile.full_name.slice(0,1)}</div>
      <div><strong>{profile.full_name}</strong><span>{profile.email}</span></div>
      {profile.platform_roles?.length ? <Badge>{roleLabels[profile.platform_roles[0].role]}</Badge> : null}
    </div>

    {profile.platform_roles?.length ? <Notice>
      This person has platform-wide Seedlore access. School roles are normally assigned only to school users.
    </Notice> : null}

    <div className="form-grid assignment-controls">
      <Field label="School"><select value={schoolId} onChange={(event) => setSchoolId(event.target.value)}>
        <option value="">Select school</option>
        {schools.map((school) => <option key={school.id} value={school.id}>{school.name}</option>)}
      </select></Field>
      <Field label="School role"><select value={role} onChange={(event) => setRole(event.target.value)}>
        {schoolRoles.map((item) => <option key={item} value={item}>{roleLabels[item]}</option>)}
      </select></Field>
    </div>

    {activeRoles.length > 0 && <div className="current-access">
      <span>Current school access</span>
      <div>{activeRoles.map((item) => <Badge key={item.id}>{roleLabels[item.role] + ' - ' + (item.schools?.school_code || 'School')}</Badge>)}</div>
    </div>}

    {loading ? <Loading label="Loading school configuration..."/> : role === 'school_teacher' ? <>
      <section className="assignment-section">
        <header><div><GraduationCap size={18}/><span><strong>Assign classes</strong><small>A class can have at most three active teachers.</small></span></div>
          <b>{selectedClasses.length} selected</b></header>
        {classes.length ? <div className="assignment-grid">{classes.map((schoolClass) => {
          const checked = selectedClasses.includes(schoolClass.id)
          const count = activeTeacherCount(schoolClass)
          const full = count >= 3 && !checked
          return <button type="button" key={schoolClass.id} disabled={full}
            className={'assignment-option ' + (checked ? 'selected' : '')}
            onClick={() => toggleClass(schoolClass.id)}>
            <span className="assignment-check">{checked && <Check size={14}/>}</span>
            <span><strong>{schoolClass.class_code || schoolClass.display_name}</strong><small>{schoolClass.display_name} · {count}/3 active teachers{full ? ' - full' : ''}</small></span>
          </button>
        })}</div> : <Empty title="No active classes" detail="Configure school classes before assigning a teacher."/>}
      </section>

      <section className="assignment-section">
        <header><div><BookOpenCheck size={18}/><span><strong>Assign batches</strong><small>Batches linked to any selected class are eligible for nominations.</small></span></div>
          <b>{selectedBatches.length} selected</b></header>
        {eligibleBatches.length ? <div className="assignment-grid batches">{eligibleBatches.map((batch) => {
          const checked = selectedBatches.includes(batch.id)
          return <button type="button" key={batch.id} className={'assignment-option ' + (checked ? 'selected' : '')}
            onClick={() => toggleBatch(batch.id)}>
            <span className="assignment-check">{checked && <Check size={14}/>}</span>
            <span><strong>{batch.batch_code}</strong><small>{batch.name} - {batch.status.replaceAll('_',' ')}</small></span>
          </button>
        })}</div> : <Empty title="No eligible batches" detail="Select a class to see its batches."/>}
      </section>
    </> : <div className="role-summary">
      {role === 'school_management' ? <Users size={24}/> : <ShieldCheck size={24}/>}
      <div><strong>{roleLabels[role]}</strong>
        <p>{role === 'school_management'
          ? 'Can view the assigned school dashboard and management-level programme information.'
          : 'Read-only access to the assigned school dashboard for oversight and review.'}</p></div>
    </div>}

    {error && <Notice tone="danger">{error}</Notice>}
    {success && <Notice tone="success">{success}</Notice>}
    <div className="form-actions">
      <Button variant="secondary" onClick={onClose}>Close</Button>
      <Button onClick={save} disabled={saving || loading} icon={School}>{saving ? 'Saving assignment...' : 'Save school assignment'}</Button>
    </div>
  </Modal>
}
