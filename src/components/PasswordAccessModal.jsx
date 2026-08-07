import { useState } from 'react'
import { Copy, KeyRound, RotateCcw, ShieldOff } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { Button, Modal, Notice } from './UI'

const temporaryPassword = () =>
  'Temp!A7-' + crypto.randomUUID().replaceAll('-', '').slice(0, 16)

const functionError = async (response) => {
  if (response.data?.error) return response.data.error
  if (response.error?.context?.clone) {
    try {
      const body = await response.error.context.clone().json()
      if (body?.error) return body.error
    } catch {
      // Fall through to the client error.
    }
  }
  return response.error?.message || ''
}

export default function PasswordAccessModal({ profile, onClose, onSaved }) {
  const [enabled, setEnabled] = useState(Boolean(profile.password_login_enabled))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [generatedPassword, setGeneratedPassword] = useState('')
  const [copied, setCopied] = useState(false)

  const changeAccess = async (action) => {
    if (action === 'disable' && !window.confirm(
      'Disable password login for ' + profile.full_name + '? Email OTP will remain available.'
    )) return

    setBusy(true); setError(''); setMessage(''); setCopied(false)
    const nextPassword = action === 'disable' ? '' : temporaryPassword()
    const response = await supabase.functions.invoke('manage-password-access', {
      body: {
        profile_id: profile.id,
        action,
        temporary_password: nextPassword,
      },
    })
    const responseError = await functionError(response)
    if (response.error || responseError) {
      setError(responseError || 'Password access could not be changed.')
    } else {
      const isEnabled = Boolean(response.data?.password_login_enabled)
      setEnabled(isEnabled)
      setGeneratedPassword(isEnabled ? nextPassword : '')
      setMessage(response.data?.message || 'Password access updated.')
      await onSaved()
    }
    setBusy(false)
  }

  const copyPassword = async () => {
    await navigator.clipboard.writeText(generatedPassword)
    setCopied(true)
  }

  return <Modal title="Exceptional password access"
    subtitle={profile.full_name + ' - ' + profile.email} onClose={onClose}>
    <div className="password-access-content">
      <Notice>
        Password access is an exception controlled by Super Admin. Email OTP remains available.
      </Notice>

      <div className="password-access-status">
        <span>Status</span>
        <strong className={enabled ? 'enabled' : 'disabled'}>
          {enabled ? 'Password login enabled' : 'Password login disabled'}
        </strong>
      </div>

      {generatedPassword && <section className="temporary-password">
        <span>Temporary password — shown only now</span>
        <div><code>{generatedPassword}</code>
          <Button type="button" variant="secondary" icon={Copy} onClick={copyPassword}>
            {copied ? 'Copied' : 'Copy'}
          </Button></div>
        <p>Share this securely by phone or in person. The user must replace it after signing in.</p>
      </section>}

      {message && <Notice tone="success">{message}</Notice>}
      {error && <Notice tone="danger">{error}</Notice>}

      <div className="form-actions">
        <Button type="button" variant="secondary" onClick={onClose}>Close</Button>
        {enabled ? <>
          <Button type="button" variant="secondary" icon={RotateCcw} disabled={busy}
            onClick={() => changeAccess('reset')}>{busy ? 'Working...' : 'Reset temporary password'}</Button>
          <Button type="button" variant="danger" icon={ShieldOff} disabled={busy}
            onClick={() => changeAccess('disable')}>Disable password login</Button>
        </> : <Button type="button" icon={KeyRound} disabled={busy}
          onClick={() => changeAccess('enable')}>{busy ? 'Enabling...' : 'Enable password login'}</Button>}
      </div>
    </div>
  </Modal>
}
