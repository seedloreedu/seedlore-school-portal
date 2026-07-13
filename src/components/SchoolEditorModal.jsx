import { useState } from 'react'
import { Save, School } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { Button, Field, Modal, Notice } from './UI'
import { labelize } from '../lib/format'

const statuses = [
  'identified','discussion_in_progress','agreement_confirmed','account_setup',
  'representatives_invited','classes_and_teachers_configured','batches_planned',
  'nominations_open','program_active','program_completed','renewal_planning','inactive',
]

export default function SchoolEditorModal({ school, onClose, onSaved }) {
  const { profileId } = useAuth()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [selectedGrades, setSelectedGrades] = useState([6,7,8,9,10,11,12])

  const submit = async (event) => {
    event.preventDefault(); setSaving(true); setError('')
    const values = Object.fromEntries(new FormData(event.currentTarget))
    const payload = {
      school_code: values.school_code.trim().toUpperCase(),
      name: values.name.trim(),
      campus_location: values.campus_location.trim(),
      primary_contact_name: values.primary_contact_name.trim() || null,
      primary_contact_phone: values.primary_contact_phone.trim() || null,
      primary_contact_email: values.primary_contact_email.trim().toLowerCase() || null,
      academic_year_label: values.academic_year_label.trim(),
      status: values.status,
      expected_student_capacity: Number(values.expected_student_capacity || 0),
      operational_start_date: values.operational_start_date || null,
      onboarding_notes: values.onboarding_notes.trim() || null,
      is_active: values.is_active === 'true',
    }

    let result
    if (school) {
      result = await supabase.from('schools').update(payload).eq('id', school.id).select().single()
    } else {
      if (!selectedGrades.length) {
        setError('Select at least one participating grade.'); setSaving(false); return
      }
      const createResult = await supabase.rpc('create_school_with_classes', {
        p_school: payload,
        p_period_starts_on: values.period_starts_on,
        p_period_ends_on: values.period_ends_on,
        p_grades: selectedGrades,
      })
      if (createResult.error) result = createResult
      else result = await supabase.from('schools').select('*').eq('id', createResult.data).single()
    }

    if (result.error) setError(result.error.message)
    else await onSaved(result.data)
    setSaving(false)
  }

  return <Modal title={school ? 'Edit school' : 'Add school'}
    subtitle={school ? 'Update school onboarding and operating details.' : 'Create a new school tenant and onboarding record.'}
    onClose={onClose} wide>
    <form className="form-grid" onSubmit={submit}>
      <Field label="School code" hint="2-24 uppercase letters, numbers, underscore or hyphen">
        <input name="school_code" required pattern="[A-Za-z0-9_-]{2,24}" defaultValue={school?.school_code}/>
      </Field>
      <Field label="School name"><input name="name" required minLength="2" defaultValue={school?.name}/></Field>
      <Field label="Campus / location" span><input name="campus_location" required defaultValue={school?.campus_location}/></Field>
      <Field label="Primary contact name"><input name="primary_contact_name" defaultValue={school?.primary_contact_name}/></Field>
      <Field label="Primary contact phone"><input name="primary_contact_phone" defaultValue={school?.primary_contact_phone}/></Field>
      <Field label="Primary contact email"><input name="primary_contact_email" type="email" defaultValue={school?.primary_contact_email}/></Field>
      <Field label="Academic year"><input name="academic_year_label" required placeholder="2026-27" defaultValue={school?.academic_year_label || '2026-27'}/></Field>
      {!school && <><Field label="Academic period starts"><input name="period_starts_on" type="date" required defaultValue="2026-04-01"/></Field>
        <Field label="Academic period ends"><input name="period_ends_on" type="date" required defaultValue="2027-03-31"/></Field>
        <section className="assignment-section span"><header><div><span><strong>Initial participating grades</strong><small>Creates Section A classes so batches can be planned immediately.</small></span></div><b>{selectedGrades.length} selected</b></header>
          <div className="grade-selector">{[6,7,8,9,10,11,12].map((grade) => <button type="button" key={grade}
            className={selectedGrades.includes(grade) ? 'selected' : ''} onClick={() => setSelectedGrades((current) =>
              current.includes(grade) ? current.filter((item) => item !== grade) : [...current, grade].sort())}>Class {grade}</button>)}</div>
        </section></>}
      <Field label="Programme status"><select name="status" defaultValue={school?.status || 'identified'}>
        {statuses.map((status) => <option key={status} value={status}>{labelize(status)}</option>)}
      </select></Field>
      <Field label="Expected student capacity"><input name="expected_student_capacity" type="number" min="0" defaultValue={school?.expected_student_capacity || 0}/></Field>
      <Field label="Operational start date"><input name="operational_start_date" type="date" defaultValue={school?.operational_start_date || ''}/></Field>
      <Field label="Record status"><select name="is_active" defaultValue={String(school?.is_active ?? true)}>
        <option value="true">Active</option><option value="false">Inactive</option>
      </select></Field>
      <Field label="Onboarding notes" span><textarea name="onboarding_notes" rows="4" defaultValue={school?.onboarding_notes}/></Field>
      {error && <div className="span"><Notice tone="danger">{error}</Notice></div>}
      <div className="form-actions span">
        <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
        <Button type="submit" icon={school ? Save : School} disabled={saving}>{saving ? 'Saving...' : school ? 'Save changes' : 'Create school'}</Button>
      </div>
    </form>
  </Modal>
}
