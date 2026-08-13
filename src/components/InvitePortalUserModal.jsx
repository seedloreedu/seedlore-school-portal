import { useState } from 'react'
import { Send } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { invitationRedirectUrl } from '../lib/appUrl'
import { Button, Field, Modal, Notice } from './UI'

export default function InvitePortalUserModal({ onClose, onSaved }) {
  const [role, setRole] = useState('school_teacher')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState(null)

  const submit = async (event) => {
    event.preventDefault(); setSaving(true); setError(''); setResult(null)
    const values = Object.fromEntries(new FormData(event.currentTarget))
    let redirectTo
    try {
      redirectTo = invitationRedirectUrl()
    } catch (redirectError) {
      setError(redirectError.message); setSaving(false); return
    }
    const response = await supabase.functions.invoke('invite-portal-user', {
      body: {
        email: values.email.trim().toLowerCase(),
        role,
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

  return <Modal title="Invite portal user" subtitle="Create an email identity first; school access is assigned separately." onClose={onClose}>
    {!result ? <form className="form-grid" onSubmit={submit}>
      <Field label="Email address" span><input name="email" type="email" autoComplete="email" required
        placeholder="person@school.org"/></Field>
      <Field label="Portal role" span><select value={role} onChange={(event) => setRole(event.target.value)}>
        <option value="school_teacher">School Teacher</option>
        <option value="seedlore_trainer">Seedlore Trainer</option>
      </select></Field>
      <div className="span"><Notice>
        {role === 'school_teacher'
          ? 'After inviting, use Manage school access to assign the teacher’s school, classes and batches.'
          : 'After inviting, open Trainers to complete the trainer profile and assign authorized schools.'}
      </Notice></div>
      {error && <div className="span"><Notice tone="danger">{error}</Notice></div>}
      <div className="form-actions span"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
        <Button type="submit" icon={Send} disabled={saving}>{saving ? 'Sending invitation...' : 'Send invitation'}</Button></div>
    </form> : <div className="invite-result">
      <Notice tone="success">{result.message}</Notice>
      <p>{result.email}</p>
      <p>{result.role === 'school_teacher'
        ? 'Next: select Manage school access for this profile.'
        : 'Next: open Trainers and assign this trainer to a school.'}</p>
      <Button onClick={onClose}>Done</Button>
    </div>}
  </Modal>
}
