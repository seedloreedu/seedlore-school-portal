import { useEffect, useState } from 'react'
import { Plus, Save, School, Trash2, Users } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { Button, Field, Modal, Notice } from './UI'
import { labelize } from '../lib/format'

const MAX_SCHOOL_CAPACITY = 100000
const phonePattern = /^\+?[0-9 ()-]+$/
const newContact = () => ({
  _key: crypto.randomUUID(),
  full_name: '',
  designation: '',
  email: '',
  phone_number: '',
  receives_notifications: false,
  is_active: true,
})

const statuses = [
  'identified','discussion_in_progress','agreement_confirmed','account_setup',
  'representatives_invited','classes_and_teachers_configured','batches_planned',
  'nominations_open','program_active','program_completed','renewal_planning','inactive',
]

function AdditionalContactEditor({ contact, index, onChange, onRemove, label = 'Additional contact', showSettings = true }) {
  return <article>
    <div className="school-contact-editor-heading">
      <strong>{label + ' ' + (index + 1)}</strong>
      <button type="button" onClick={onRemove}
        aria-label={'Remove ' + label.toLowerCase() + ' ' + (index + 1)}><Trash2 size={15}/></button>
    </div>
    <div className="form-grid">
      <Field label="Name"><input value={contact.full_name} required minLength="2"
        onChange={(event) => onChange('full_name', event.target.value)}/></Field>
      <Field label="Designation"><input value={contact.designation} placeholder="Coordinator, Principal..."
        onChange={(event) => onChange('designation', event.target.value)}/></Field>
      <Field label="Email"><input value={contact.email} type="email"
        onChange={(event) => onChange('email', event.target.value)}/></Field>
      <Field label="Phone"><input value={contact.phone_number} type="tel" inputMode="tel" maxLength="20"
        onChange={(event) => onChange('phone_number', event.target.value)}/></Field>
      {showSettings&&<><label className="school-contact-check"><input type="checkbox" checked={contact.receives_notifications}
        onChange={(event) => onChange('receives_notifications', event.target.checked)}/>
        Receives notifications</label>
      <label className="school-contact-check"><input type="checkbox" checked={contact.is_active}
        onChange={(event) => onChange('is_active', event.target.checked)}/>
        Active contact</label></>}
    </div>
  </article>
}

export default function SchoolEditorModal({ school, onClose, onSaved }) {
  const { profileId } = useAuth()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [selectedGrades, setSelectedGrades] = useState([6,7,8,9,10,11,12])
  const [capacity, setCapacity] = useState(String(school?.expected_student_capacity ?? 0))
  const [additionalContacts, setAdditionalContacts] = useState([])
  const [originalContactIds, setOriginalContactIds] = useState([])
  const [contactsLoading, setContactsLoading] = useState(Boolean(school))
  const [additionalSeedloreContacts, setAdditionalSeedloreContacts] = useState(() =>
    (school?.seedlore_additional_contacts || []).map((contact) => ({
      ...newContact(),full_name:contact.name||'',designation:contact.designation||'',email:contact.email||'',phone_number:contact.phone||'',
    })))

  useEffect(() => {
    if (!school?.id) {
      setAdditionalContacts([])
      setOriginalContactIds([])
      setContactsLoading(false)
      return
    }

    let cancelled = false
    const loadContacts = async () => {
      setContactsLoading(true)
      const { data, error: loadError } = await supabase.from('school_contacts')
        .select('id,full_name,designation,email,phone_number,receives_notifications,is_active,sort_order')
        .eq('school_id', school.id)
        .order('sort_order')
        .order('full_name')
      if (cancelled) return
      if (loadError) setError(loadError.message)
      else {
        const rows = (data || []).map((contact) => ({ ...contact, _key: contact.id }))
        setAdditionalContacts(rows)
        setOriginalContactIds(rows.map((contact) => contact.id))
      }
      setContactsLoading(false)
    }
    loadContacts()
    return () => { cancelled = true }
  }, [school?.id])

  const updateContact = (key, field, value) => {
    setAdditionalContacts((current) => current.map((contact) =>
      contact._key === key ? { ...contact, [field]: value } : contact
    ))
  }
  const updateSeedloreContact = (key, field, value) => {
    setAdditionalSeedloreContacts((current) => current.map((contact) =>
      contact._key === key ? { ...contact, [field]: value } : contact
    ))
  }

  const adjustCapacity = (change) => {
    setCapacity((current) => String(Math.min(MAX_SCHOOL_CAPACITY, Math.max(0, (Number(current) || 0) + change))))
  }

  const submit = async (event) => {
    event.preventDefault(); setError('')
    const values = Object.fromEntries(new FormData(event.currentTarget))
    const schoolCode = values.school_code.trim().toUpperCase()
    const academicYear = values.academic_year_label.trim()
    const academicYearMatch = academicYear.match(/^(\d{4})-(\d{2})$/)
    const expectedCapacity = Number(values.expected_student_capacity)
    const contactPhone = values.primary_contact_phone.trim()
    const contactPhoneDigits = contactPhone.replace(/\D/g, '')
    const seedloreContactPhone = values.seedlore_primary_contact_phone.trim()
    const seedloreContactPhoneDigits = seedloreContactPhone.replace(/\D/g, '')
    const normalizedContacts = additionalContacts.map((contact) => ({
      ...contact,
      full_name: contact.full_name.trim(),
      designation: contact.designation.trim(),
      email: contact.email.trim().toLowerCase(),
      phone_number: contact.phone_number.trim(),
    }))
    const normalizedSeedloreContacts = additionalSeedloreContacts.map((contact) => ({
      ...contact,full_name:contact.full_name.trim(),designation:contact.designation.trim(),
      email:contact.email.trim().toLowerCase(),phone_number:contact.phone_number.trim(),
    }))

    if (!/^[A-Z0-9_-]{2,24}$/.test(schoolCode)) {
      setError('School code must contain 2-24 letters, numbers, underscores or hyphens.'); return
    }
    if (!academicYearMatch || Number(academicYearMatch[2]) !== (Number(academicYearMatch[1]) + 1) % 100) {
      setError('Academic year must use consecutive years in YYYY-YY format, for example 2026-27.'); return
    }
    if (!Number.isInteger(expectedCapacity) || expectedCapacity < 0 || expectedCapacity > MAX_SCHOOL_CAPACITY) {
      setError('Expected student capacity must be a whole number from 0 to 100,000.'); return
    }
    if (contactPhone && (!phonePattern.test(contactPhone) || contactPhoneDigits.length < 7 || contactPhoneDigits.length > 15)) {
      setError('Primary contact phone must contain 7-15 digits and may use a leading +, spaces, hyphens or parentheses.'); return
    }
    if (seedloreContactPhone && (!phonePattern.test(seedloreContactPhone) || seedloreContactPhoneDigits.length < 7 || seedloreContactPhoneDigits.length > 15)) {
      setError('Seedlore primary contact phone must contain 7-15 digits.'); return
    }
    for (const [index, contact] of normalizedSeedloreContacts.entries()) {
      const digits = contact.phone_number.replace(/\D/g, '')
      if (contact.full_name.length < 2) { setError('Enter a name for additional Seedlore contact ' + (index + 1) + '.'); return }
      if (!contact.email && !contact.phone_number) { setError('Enter an email or phone for additional Seedlore contact ' + (index + 1) + '.'); return }
      if (contact.phone_number && (!phonePattern.test(contact.phone_number) || digits.length < 7 || digits.length > 15)) {
        setError('Additional Seedlore contact ' + (index + 1) + ' must have a valid 7-15 digit phone number.'); return
      }
    }
    for (const [index, contact] of normalizedContacts.entries()) {
      const digits = contact.phone_number.replace(/\D/g, '')
      if (contact.full_name.length < 2) {
        setError('Enter a name for additional contact ' + (index + 1) + '.'); return
      }
      if (!contact.email && !contact.phone_number) {
        setError('Enter an email or phone number for additional contact ' + (index + 1) + '.'); return
      }
      if (contact.phone_number && (!phonePattern.test(contact.phone_number) || digits.length < 7 || digits.length > 15)) {
        setError('Additional contact ' + (index + 1) + ' must have a valid 7-15 digit phone number.'); return
      }
    }

    setSaving(true)
    const payload = {
      school_code: schoolCode,
      name: values.name.trim(),
      campus_location: values.campus_location.trim(),
      coordinator_profile_id: null,
      seedlore_primary_contact_name: values.seedlore_primary_contact_name.trim() || null,
      seedlore_primary_contact_phone: seedloreContactPhone || null,
      seedlore_primary_contact_email: values.seedlore_primary_contact_email.trim().toLowerCase() || null,
      seedlore_additional_contacts: normalizedSeedloreContacts.map((contact) => ({
        name:contact.full_name,designation:contact.designation||null,email:contact.email||null,phone:contact.phone_number||null,
      })),
      primary_contact_name: values.primary_contact_name.trim() || null,
      primary_contact_phone: contactPhone || null,
      primary_contact_email: values.primary_contact_email.trim().toLowerCase() || null,
      academic_year_label: academicYear,
      status: values.status,
      expected_student_capacity: expectedCapacity,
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
      else {
        result = await supabase.from('schools').update({
          coordinator_profile_id: null,
          seedlore_primary_contact_name: payload.seedlore_primary_contact_name,
          seedlore_primary_contact_phone: payload.seedlore_primary_contact_phone,
          seedlore_primary_contact_email: payload.seedlore_primary_contact_email,
          seedlore_additional_contacts: payload.seedlore_additional_contacts,
        }).eq('id', createResult.data).select().single()
      }
    }

    if (result.error) setError(result.error.message)
    else {
      const schoolId = result.data.id
      const contactRows = normalizedContacts.map((contact, index) => ({
        id: contact.id,
        school_id: schoolId,
        full_name: contact.full_name,
        designation: contact.designation || null,
        email: contact.email || null,
        phone_number: contact.phone_number || null,
        receives_notifications: contact.receives_notifications,
        is_active: contact.is_active,
        sort_order: index,
        updated_at: new Date().toISOString(),
      }))
      const existingRows = contactRows.filter((contact) => contact.id)
      const newRows = contactRows.filter((contact) => !contact.id)
        .map(({ id, ...contact }) => ({ ...contact, created_by: profileId }))
      const existingResult = existingRows.length
        ? await supabase.from('school_contacts').upsert(existingRows).select('id')
        : { data: [], error: null }
      if (existingResult.error) {
        setError('School details were saved, but additional contacts could not be updated: ' + existingResult.error.message)
        setSaving(false)
        return
      }

      const newResult = newRows.length
        ? await supabase.from('school_contacts').insert(newRows).select('id')
        : { data: [], error: null }
      if (newResult.error) {
        setError('School details were saved, but new contacts could not be added: ' + newResult.error.message)
        setSaving(false)
        return
      }

      const savedIds = new Set([...(existingResult.data || []), ...(newResult.data || [])]
        .map((contact) => contact.id))
      const removedIds = originalContactIds.filter((id) => !savedIds.has(id))
      if (removedIds.length) {
        const removeResult = await supabase.from('school_contacts').delete().in('id', removedIds)
        if (removeResult.error) {
          setError('Contacts were saved, but removed contacts could not be deleted: ' + removeResult.error.message)
          setSaving(false)
          return
        }
      }
      await onSaved(result.data)
    }
    setSaving(false)
  }

  return <Modal title={school ? 'Edit school' : 'Add school'}
    subtitle={school ? 'Update school onboarding and operating details.' : 'Create a new school tenant and onboarding record.'}
    onClose={onClose} wide>
    <form className="form-grid" onSubmit={submit}>
      <Field label="School code" hint="2-24 uppercase letters, numbers, underscore or hyphen">
        <input name="school_code" required minLength="2" maxLength="24" pattern="[A-Za-z0-9_-]{2,24}"
          autoCapitalize="characters" title="Use 2-24 letters, numbers, underscores or hyphens." defaultValue={school?.school_code}/>
      </Field>
      <Field label="School name"><input name="name" required minLength="2" defaultValue={school?.name}/></Field>
      <Field label="Campus / location" span><input name="campus_location" required defaultValue={school?.campus_location}/></Field>
      <Field label="Seedlore primary contact name"><input name="seedlore_primary_contact_name" defaultValue={school?.seedlore_primary_contact_name}/></Field>
      <Field label="Seedlore primary contact phone" hint="7-15 digits"><input name="seedlore_primary_contact_phone" type="tel" inputMode="tel"
        maxLength="20" pattern="\+?[0-9 ()-]{7,20}" defaultValue={school?.seedlore_primary_contact_phone}/></Field>
      <Field label="Seedlore primary contact email" span><input name="seedlore_primary_contact_email" type="email" defaultValue={school?.seedlore_primary_contact_email}/></Field>
      <section className="assignment-section school-contacts-editor span"><header>
        <div><Users size={18}/><span><strong>Additional Seedlore contacts</strong><small>Shown to teachers and authorized school users in Quick Summary.</small></span></div>
        <Button type="button" variant="secondary" icon={Plus} onClick={()=>setAdditionalSeedloreContacts((current)=>[...current,newContact()])}>Add contact</Button>
      </header>{additionalSeedloreContacts.length?<div className="school-contact-editor-list">{additionalSeedloreContacts.map((contact,index)=><AdditionalContactEditor
        key={contact._key} contact={contact} index={index} label="Additional Seedlore contact" showSettings={false}
        onChange={(field,value)=>updateSeedloreContact(contact._key,field,value)}
        onRemove={()=>setAdditionalSeedloreContacts((current)=>current.filter((item)=>item._key!==contact._key))}/>)}</div>
        :<p className="school-contacts-empty">No additional Seedlore contacts added.</p>}</section>
      <Field label="School primary contact name"><input name="primary_contact_name" defaultValue={school?.primary_contact_name}/></Field>
      <Field label="School primary contact phone" hint="7-15 digits; +, spaces, hyphens and parentheses are allowed"><input name="primary_contact_phone"
        type="tel" inputMode="tel" autoComplete="tel" maxLength="20" pattern="\+?[0-9 ()-]{7,20}"
        title="Enter 7-15 digits; a leading +, spaces, hyphens and parentheses are allowed." defaultValue={school?.primary_contact_phone}/></Field>
      <Field label="School primary contact email"><input name="primary_contact_email" type="email" defaultValue={school?.primary_contact_email}/></Field>
      <section className="assignment-section school-contacts-editor span">
        <header>
          <div><Users size={18}/><span><strong>Additional school contacts</strong>
            <small>Add coordinators or alternate contacts. These contacts do not receive portal access.</small></span></div>
          <Button type="button" variant="secondary" icon={Plus}
            onClick={() => setAdditionalContacts((current) => [...current, newContact()])}
            disabled={saving || contactsLoading}>Add contact</Button>
        </header>
        {contactsLoading ? <p className="school-contacts-empty">Loading contacts...</p>
          : additionalContacts.length ? <div className="school-contact-editor-list">
            {additionalContacts.map((contact, index) => <AdditionalContactEditor key={contact._key}
              contact={contact} index={index}
              onChange={(field, value) => updateContact(contact._key, field, value)}
              onRemove={() => setAdditionalContacts((current) =>
                current.filter((item) => item._key !== contact._key))}/>)}
          </div> : <p className="school-contacts-empty">No additional contacts added.</p>}
      </section>
      <Field label="Academic year" hint="Use consecutive years in YYYY-YY format"><input name="academic_year_label" required
        inputMode="numeric" maxLength="7" pattern="[0-9]{4}-[0-9]{2}" placeholder="2026-27"
        title="Enter consecutive years in YYYY-YY format, for example 2026-27." defaultValue={school?.academic_year_label || '2026-27'}/></Field>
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
      <Field label="Expected student capacity" hint="Whole number from 0 to 100,000">
        <div className="number-stepper">
          <button type="button" onClick={() => adjustCapacity(-1)} disabled={saving || Number(capacity) <= 0} aria-label="Decrease capacity">-</button>
          <input name="expected_student_capacity" type="number" inputMode="numeric" min="0" max={MAX_SCHOOL_CAPACITY}
            step="1" required value={capacity} onChange={(event) => setCapacity(event.target.value)}/>
          <button type="button" onClick={() => adjustCapacity(1)} disabled={saving || Number(capacity) >= MAX_SCHOOL_CAPACITY} aria-label="Increase capacity">+</button>
        </div>
      </Field>
      <Field label="Operational start date"><input name="operational_start_date" type="date" defaultValue={school?.operational_start_date || ''}/></Field>
      <Field label="Record status"><select name="is_active" defaultValue={String(school?.is_active ?? true)}>
        <option value="true">Active</option><option value="false">Inactive</option>
      </select></Field>
      <Field label="Onboarding notes" span><textarea name="onboarding_notes" rows="4" defaultValue={school?.onboarding_notes}/></Field>
      {error && <div className="span"><Notice tone="danger">{error}</Notice></div>}
      <div className="form-actions span">
        <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
        <Button type="submit" icon={school ? Save : School} disabled={saving || contactsLoading}>{saving ? 'Saving...' : school ? 'Save changes' : 'Create school'}</Button>
      </div>
    </form>
  </Modal>
}
