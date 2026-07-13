import { useState } from 'react'
import { Send } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { Button, Field, Modal, Notice } from './UI'
import { roleLabels } from '../lib/format'

export default function InviteSchoolUserModal({ onClose, onSaved }) {
  const { schools, schoolId } = useAuth()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState(null)

  const submit = async (event) => {
    event.preventDefault(); setSaving(true); setError(''); setResult(null)
    const values = Object.fromEntries(new FormData(event.currentTarget))
    const response = await supabase.functions.invoke('invite-school-user', {
      body: {
        email: values.email.trim().toLowerCase(),
        full_name: values.full_name.trim(),
        phone_number: values.phone_number.trim() || null,
        school_id: values.school_id,
        role: values.role,
        redirect_to: window.location.origin,
      },
    })
    if (response.error) setError(response.error.message)
    else if (response.data?.error) setError(response.data.error)
    else {
      setResult(response.data)
      await onSaved()
    }
    setSaving(false)
  }

  return <Modal title="Invite school user" subtitle="Securely create or invite a school representative through a trusted Edge Function." onClose={onClose}>
    {!result ? <form className="form-grid" onSubmit={submit}>
      <Field label="Full name" span><input name="full_name" required minLength="2"/></Field>
      <Field label="Email address" span><input name="email" type="email" required/></Field>
      <Field label="Phone number" span><input name="phone_number" placeholder="+91..."/></Field>
      <Field label="School" span><select name="school_id" required defaultValue={schoolId}>
        <option value="">Select school</option>{schools.map((school) => <option key={school.id} value={school.id}>{school.name}</option>)}
      </select></Field>
      <Field label="School role" span><select name="role" defaultValue="school_teacher">
        {['school_teacher','school_management','committee_viewer'].map((role) => <option key={role} value={role}>{roleLabels[role]}</option>)}
      </select></Field>
      <div className="span"><Notice>The invitation creates the Auth account, profile and school membership. Assign teacher classes and batches from Manage school access after the profile appears.</Notice></div>
      {error && <div className="span"><Notice tone="danger">{error}</Notice></div>}
      <div className="form-actions span"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
        <Button type="submit" icon={Send} disabled={saving}>{saving ? 'Sending invitation...' : 'Send invitation'}</Button></div>
    </form> : <div className="invite-result"><Notice tone="success">{result.message || 'Invitation created successfully.'}</Notice>
      <p>{result.email}</p><Button onClick={onClose}>Done</Button></div>}
  </Modal>
}
