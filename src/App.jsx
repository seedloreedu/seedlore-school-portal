import { useEffect, useState } from 'react'
import { ArrowRight, BookOpenCheck, Database, KeyRound, ListChecks, Mail } from 'lucide-react'
import AppShell from './components/AppShell'
import { Button, Loading, Modal, Notice } from './components/UI'
import { AuthProvider, useAuth } from './context/AuthContext'
import { clearSupabaseAuthStorage, isSupabaseConfigured, supabase } from './lib/supabase'
import DashboardPage from './pages/DashboardPage'
import { BatchesPage, DeliveryPage, NominationsPage, PeoplePage, SchoolsPage, StudentsPage } from './pages/ResourcePages'
import { ActionCenterPage, CertificatesPage, DevelopmentPage, TrainerCalendarPage, TrainersPage } from './pages/AdvancedPages'
import { ClassesPage, LearningCatalogPage } from './pages/CatalogPages'

function ConfigurationRequired() {
  return <div className="setup-page"><div className="setup-card"><div className="setup-icon"><Database size={31}/></div>
    <span className="eyebrow">ONE-TIME FRONTEND SETUP</span><h1>Connect the Supabase project</h1>
    <p>Copy the environment example, add the project's publishable key, and restart the development server.</p>
    <pre>Copy-Item .env.example .env.local</pre>
    <p className="setup-detail">Then replace <b>VITE_SUPABASE_ANON_KEY</b> in <b>.env.local</b> with the Publishable key from Supabase Project Settings - API Keys.</p>
  </div></div>
}

function LoginPage() {
  const { signIn } = useAuth()
  const [passwordMode, setPasswordMode] = useState(false)
  const [password, setPassword] = useState('')
  const [passwordBusy, setPasswordBusy] = useState(false)
  const [passwordError, setPasswordError] = useState('')
  const [otpEmail, setOtpEmail] = useState('')
  const [otpCode, setOtpCode] = useState('')
  const [otpSent, setOtpSent] = useState(false)
  const [otpBusy, setOtpBusy] = useState(false)
  const [otpError, setOtpError] = useState('')
  const [otpMessage, setOtpMessage] = useState('')

  const sendOtp = async (event) => {
    event.preventDefault(); setOtpBusy(true); setOtpError(''); setOtpMessage('')
    const normalizedEmail = otpEmail.trim().toLowerCase()
    // Login must always start without a stale session left by an interrupted
    // or failed logout, otherwise the previous account can be restored.
    clearSupabaseAuthStorage()
    const { error } = await supabase.auth.signInWithOtp({
      email: normalizedEmail,
      options: { shouldCreateUser: false },
    })
    if (error) setOtpError(error.message)
    else {
      setOtpEmail(normalizedEmail)
      setOtpSent(true)
      setOtpMessage('A one-time code was sent to your registered email address.')
    }
    setOtpBusy(false)
  }

  const verifyOtp = async (event) => {
    event.preventDefault(); setOtpBusy(true); setOtpError('')
    const { error } = await supabase.auth.verifyOtp({
      email: otpEmail,
      token: otpCode.trim(),
      type: 'email',
    })
    if (error) setOtpError(error.message)
    setOtpBusy(false)
  }

  const passwordSignIn = async (event) => {
    event.preventDefault(); setPasswordBusy(true); setPasswordError('')
    const result = await signIn(otpEmail.trim().toLowerCase(), password)
    if (result.error) setPasswordError('Email or password could not be verified.')
    else {
      const accessResult = await supabase.rpc('my_password_access_status')
      if (accessResult.error || !accessResult.data?.password_login_enabled) {
        await supabase.auth.signOut()
        setPasswordError('Email or password could not be verified.')
      }
    }
    setPasswordBusy(false)
  }

  return <div className="login-page">
    <section className="login-story">
      <div className="login-brand"><div className="brand-mark large"><span>S</span></div><div><b>SEEDLORE</b><small>Schools Portal</small></div></div>
      <div className="story-content"><span className="story-kicker">BETTER PROGRAMMES. CLEARER PROGRESS.</span>
        <h1>One workspace for every school partnership.</h1>
        <p>Plan batches, manage nominations, track live delivery and share the progress that matters.</p>
        <div className="story-proof"><div><BookOpenCheck size={21}/><span><b>Complete programme overview</b><small>Track batches, students, sessions and courses from one workspace.</small></span></div>
          <div><ListChecks size={21}/><span><b>Priorities made visible</b><small>See pending actions, delivery progress and upcoming milestones at a glance.</small></span></div></div>
      </div>
      <small className="login-footnote">Seedlore Education | Schools Programme Operations</small>
    </section>
    <section className="login-form-side"><div className="login-card">
      <div className="login-card-head"><span className="eyebrow">WELCOME BACK</span><h2>Sign in to your portal</h2></div>
      {!passwordMode ? <form className="login-method otp-login" onSubmit={otpSent ? verifyOtp : sendOtp}>
        <label className="field"><span>Email address</span><input type="email" value={otpEmail}
          onChange={(event)=>setOtpEmail(event.target.value)} disabled={otpSent} autoComplete="email" required/></label>
        {otpSent && <label className="field"><span>One-time code</span><input value={otpCode}
          onChange={(event)=>setOtpCode(event.target.value.replace(/[^0-9]/g,''))} inputMode="numeric"
          autoComplete="one-time-code" minLength="6" maxLength="10" pattern="[0-9]{6,10}" required/></label>}
        {otpMessage && <Notice tone="success">{otpMessage}</Notice>}
        {otpError && <Notice tone="danger">{otpError}</Notice>}
        <Button type="submit" className="login-submit" icon={otpSent ? ArrowRight : Mail} disabled={otpBusy}>
          {otpBusy ? 'Please wait...' : otpSent ? 'Verify code' : 'Send login code'}</Button>
        {otpSent && <button className="otp-change-email" type="button" onClick={()=>{
          setOtpSent(false);setOtpCode('');setOtpMessage('');setOtpError('')
        }}>Use a different email</button>}
        {!otpSent && <button className="otp-change-email" type="button" onClick={()=>{
          setPasswordMode(true);setOtpError('');setOtpMessage('')
        }}>Use password instead</button>}
      </form> : <form className="login-method password-login" onSubmit={passwordSignIn}>
        <label className="field"><span>Email address</span><input type="email" value={otpEmail}
          onChange={(event)=>setOtpEmail(event.target.value)} autoComplete="email" required/></label>
        <label className="field"><span>Password</span><input type="password" value={password}
          onChange={(event)=>setPassword(event.target.value)} autoComplete="current-password" required/></label>
        {passwordError && <Notice tone="danger">{passwordError}</Notice>}
        <Button type="submit" className="login-submit" icon={KeyRound} disabled={passwordBusy}>
          {passwordBusy ? 'Signing in...' : 'Sign in with password'}</Button>
        <button className="otp-change-email" type="button" onClick={()=>{
          setPasswordMode(false);setPassword('');setPasswordError('')
        }}>Use email code instead</button>
      </form>}
    </div></section>
  </div>
}

function PasswordChangeRequired() {
  const { refreshPortal, signOut } = useAuth()
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async (event) => {
    event.preventDefault(); setError('')
    const strong = password.length >= 12
      && /[a-z]/.test(password)
      && /[A-Z]/.test(password)
      && /[0-9]/.test(password)
      && /[^A-Za-z0-9]/.test(password)
    if (!strong) {
      setError('Use at least 12 characters with uppercase, lowercase, a number and a symbol.')
      return
    }
    if (password !== confirmation) {
      setError('The passwords do not match.')
      return
    }

    setBusy(true)
    const updateResult = await supabase.auth.updateUser({ password })
    if (updateResult.error) {
      setError(updateResult.error.message)
      setBusy(false)
      return
    }
    const completionResult = await supabase.rpc('complete_password_setup')
    if (completionResult.error) {
      setError('Password changed, but setup could not be completed: ' + completionResult.error.message)
      setBusy(false)
      return
    }
    await refreshPortal()
    setBusy(false)
  }

  return <div className="setup-page"><div className="setup-card password-change-card">
    <div className="setup-icon"><KeyRound size={31}/></div>
    <span className="eyebrow">PASSWORD SETUP REQUIRED</span>
    <h1>Choose your permanent password</h1>
    <p>Your temporary password must be replaced before opening the portal.</p>
    <form className="form-grid" onSubmit={submit}>
      <label className="field span"><span>New password</span><input type="password" value={password}
        onChange={(event)=>setPassword(event.target.value)} autoComplete="new-password" required/></label>
      <label className="field span"><span>Confirm new password</span><input type="password" value={confirmation}
        onChange={(event)=>setConfirmation(event.target.value)} autoComplete="new-password" required/></label>
      {error && <div className="span"><Notice tone="danger">{error}</Notice></div>}
      <div className="form-actions span">
        <Button type="button" variant="secondary" onClick={signOut}>Sign out</Button>
        <Button type="submit" icon={KeyRound} disabled={busy}>{busy ? 'Saving...' : 'Save password'}</Button>
      </div>
    </form>
  </div></div>
}

function Portal() {
  const { session, loading, error, mustChangePassword } = useAuth()
  const [showInvitationWelcome, setShowInvitationWelcome] = useState(
    () => new URLSearchParams(window.location.search).get('invitation') === 'welcome',
  )
  const initial = window.location.hash.replace('#/','') || 'dashboard'
  const [page, setPage] = useState(initial)
  useEffect(() => {
    const onHash = () => setPage(window.location.hash.replace('#/','') || 'dashboard')
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  const navigate = (next) => { setPage(next); window.location.hash = '#/' + next }
  const closeInvitationWelcome = () => {
    setShowInvitationWelcome(false)
    const url = new URL(window.location.href)
    url.searchParams.delete('invitation')
    window.history.replaceState({}, '', url.pathname + url.search + url.hash)
  }
  if (loading) return <div className="full-loader"><Loading label="Opening your secure workspace..."/></div>
  if (!session) return <>
    <LoginPage/>
    {showInvitationWelcome && <Modal title="Welcome to the Seedlore Schools Portal" subtitle="Your invitation link is valid." onClose={closeInvitationWelcome}>
      <Notice>To finish opening your account, sign in with the invited email address. We will send a secure one-time code to your inbox.</Notice>
      <div className="form-actions"><Button onClick={closeInvitationWelcome}>Continue to sign in</Button></div>
    </Modal>}
  </>
  if (error) return <div className="full-loader"><div className="setup-card"><Notice tone="danger">{error}</Notice>
    <Button variant="secondary" onClick={()=>location.reload()}>Try again</Button></div></div>
  if (mustChangePassword) return <PasswordChangeRequired/>

  const pages = {
    dashboard:<DashboardPage/>, schools:<SchoolsPage/>, classes:<ClassesPage/>, catalog:<LearningCatalogPage/>, people:<PeoplePage/>, batches:<BatchesPage/>,
    nominations:<NominationsPage/>, delivery:<DeliveryPage/>, students:<StudentsPage/>,
    trainers:<TrainersPage/>, certificates:<CertificatesPage/>, development:<DevelopmentPage/>,
    actions:<ActionCenterPage/>, calendar:<TrainerCalendarPage/>,
  }
  const invitedRole = session.user?.user_metadata?.invited_role === 'seedlore_trainer'
    ? 'Seedlore Trainer'
    : session.user?.user_metadata?.school_role === 'school_teacher' || session.user?.user_metadata?.invited_role === 'school_teacher'
      ? 'School Teacher'
      : 'portal member'

  return <>
    <AppShell page={page} onNavigate={navigate}>{pages[page] || pages.dashboard}</AppShell>
    {showInvitationWelcome && <Modal title="Invitation accepted" subtitle="Welcome to the Seedlore Schools Portal" onClose={closeInvitationWelcome}>
      <Notice tone="success">Your {invitedRole} account is ready.</Notice>
      <p>You are securely signed in. Your available schools, classes and batches will appear after an administrator completes your assignments.</p>
      <div className="form-actions"><Button onClick={closeInvitationWelcome}>Open my portal</Button></div>
    </Modal>}
  </>
}

export default function App() {
  if (!isSupabaseConfigured) return <ConfigurationRequired/>
  return <AuthProvider><Portal/></AuthProvider>
}
