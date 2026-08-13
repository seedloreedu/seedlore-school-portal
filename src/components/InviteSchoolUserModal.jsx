import { useState } from 'react'
import { Send } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { invitationRedirectUrl } from '../lib/appUrl'
import { useAuth } from '../context/AuthContext'
import { Button, Field, Modal, Notice } from './UI'
import { roleLabels } from '../lib/format'

const phonePattern = /^\+?[0-9 ()-]+$/

export default function InviteSchoolUserModal({ onClose, onSaved }) {
  const { schools, schoolId } = useAuth()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState(null)

  const submit = async (event) => {
    event.preventDefault(); setError(''); setResult(null)
    const values = Object.fromEntries(new FormData(event.currentTarget))
    const phoneNumber = values.phone_number.trim()
    const phoneDigits = phoneNumber.replace(/\D/g, '')
    if (phoneNumber && (!phonePattern.test(phoneNumber) || phoneDigits.length < 7 || phoneDigits.length > 15)) {
      setError('Phone number must contain 7-15 digits and may use a leading +, spaces, hyphens or parentheses.'); return
    }
    setSaving(true)
    let redirectTo
    try {
      redirectTo = invitationRedirectUrl()
    } catch (redirectError) {
      setError(redirectError.message); setSaving(false); return
    }
    const response = await supabase.functions.invoke('invite-school-user', {
      body: {
        email: values.email.trim().toLowerCase(),
        full_name: values.full_name.trim(),
        phone_number: phoneNumber || null,
        school_id: values.school_id,
        role: values.role,
        redirect_to: redirectTo,
      },
    })
    let responseError = response.data?.error || ''
    if (!responseError && response.error?.context?.clone) {
      try {
        const errorBody = await response.error.context.clone().json()
        responseError = errorBody?.error || ''
      } catch {
        responseError = ''
      }
    }
    if (response.error || responseError) setError(responseError || response.error.message)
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
      <Field label="Phone number" hint="7-15 digits; +, spaces, hyphens and parentheses are allowed" span><input name="phone_number"
        type="tel" inputMode="tel" autoComplete="tel" maxLength="20" pattern="\+?[0-9 ()-]{7,20}"
        title="Enter 7-15 digits; a leading +, spaces, hyphens and parentheses are allowed." placeholder="+91 98765 43210"/></Field>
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
