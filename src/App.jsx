import { useEffect, useState } from 'react'
import { ArrowRight, Database, Eye, EyeOff, LoaderCircle, LockKeyhole, ShieldCheck } from 'lucide-react'
import AppShell from './components/AppShell'
import { Button, Loading, Notice } from './components/UI'
import { AuthProvider, useAuth } from './context/AuthContext'
import { isSupabaseConfigured } from './lib/supabase'
import DashboardPage from './pages/DashboardPage'
import { BatchesPage, DeliveryPage, NominationsPage, PeoplePage, SchoolsPage, StudentsPage } from './pages/ResourcePages'
import { ActionCenterPage, CertificatesPage, DevelopmentPage, TrainerCalendarPage, TrainersPage } from './pages/AdvancedPages'

const demoAccounts = [
  ['Super Admin','superadmin@seedlore.demo'],
  ['Seedlore Admin','admin@seedlore.demo'],
  ['Trainer','trainer1@seedlore.demo'],
  ['School Management','management.patha@school.demo'],
  ['School Teacher','teacher1.patha@school.demo'],
  ['Committee Viewer','committee.patha@school.demo'],
]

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
  const [email, setEmail] = useState('superadmin@seedlore.demo')
  const [password, setPassword] = useState('testsuperbase')
  const [visible, setVisible] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async (event) => {
    event.preventDefault(); setBusy(true); setError('')
    const result = await signIn(email.trim(), password)
    if (result.error) setError(result.error.message)
    setBusy(false)
  }

  return <div className="login-page">
    <section className="login-story">
      <div className="login-brand"><div className="brand-mark large"><span>S</span></div><div><b>SEEDLORE</b><small>Schools Portal</small></div></div>
      <div className="story-content"><span className="story-kicker">BETTER PROGRAMMES. CLEARER PROGRESS.</span>
        <h1>One workspace for every school partnership.</h1>
        <p>Plan batches, manage nominations, track live delivery and share the progress that matters.</p>
        <div className="story-proof"><div><ShieldCheck size={21}/><span><b>Role-aware by design</b><small>Every user sees only what they are allowed to access.</small></span></div>
          <div><Database size={21}/><span><b>Live operational data</b><small>Dashboard metrics come directly from your Supabase workflows.</small></span></div></div>
      </div>
      <small className="login-footnote">Seedlore Education | Schools Programme Operations</small>
    </section>
    <section className="login-form-side"><form className="login-card" onSubmit={submit}>
      <div className="login-card-head"><span className="eyebrow">WELCOME BACK</span><h2>Sign in to your portal</h2><p>Use an invited school or Seedlore account.</p></div>
      <label className="field"><span>Demo role</span><select value={email} onChange={(e)=>setEmail(e.target.value)}>
        {demoAccounts.map(([label,value])=><option key={value} value={value}>{label} - {value}</option>)}</select></label>
      <label className="field"><span>Email address</span><input type="email" value={email} onChange={(e)=>setEmail(e.target.value)} required/></label>
      <label className="field"><span>Password</span><div className="password-input"><input type={visible?'text':'password'} value={password} onChange={(e)=>setPassword(e.target.value)} required/>
        <button type="button" onClick={()=>setVisible(!visible)}>{visible?<EyeOff size={17}/>:<Eye size={17}/>}</button></div></label>
      {error && <Notice tone="danger">{error}</Notice>}
      <Button type="submit" className="login-submit" disabled={busy}>{busy?<><LoaderCircle className="spin" size={17}/>Signing in...</>:<>Sign in <ArrowRight size={17}/></>}</Button>
      <div className="login-security"><LockKeyhole size={14}/>Protected by Supabase Authentication and row-level security.</div>
    </form></section>
  </div>
}

function Portal() {
  const { session, loading, error } = useAuth()
  const initial = window.location.hash.replace('#/','') || 'dashboard'
  const [page, setPage] = useState(initial)
  useEffect(() => {
    const onHash = () => setPage(window.location.hash.replace('#/','') || 'dashboard')
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  const navigate = (next) => { setPage(next); window.location.hash = '#/' + next }
  if (loading) return <div className="full-loader"><Loading label="Opening your secure workspace..."/></div>
  if (!session) return <LoginPage/>
  if (error) return <div className="full-loader"><div className="setup-card"><Notice tone="danger">{error}</Notice>
    <Button variant="secondary" onClick={()=>location.reload()}>Try again</Button></div></div>

  const pages = {
    dashboard:<DashboardPage/>, schools:<SchoolsPage/>, people:<PeoplePage/>, batches:<BatchesPage/>,
    nominations:<NominationsPage/>, delivery:<DeliveryPage/>, students:<StudentsPage/>,
    trainers:<TrainersPage/>, certificates:<CertificatesPage/>, development:<DevelopmentPage/>,
    actions:<ActionCenterPage/>, calendar:<TrainerCalendarPage/>,
  }
  return <AppShell page={page} onNavigate={navigate}>{pages[page] || pages.dashboard}</AppShell>
}

export default function App() {
  if (!isSupabaseConfigured) return <ConfigurationRequired/>
  return <AuthProvider><Portal/></AuthProvider>
}
