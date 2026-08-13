import { useEffect, useState } from 'react'
import {
  Award, BarChart3, Bell, BellRing, BookCopy, BookOpenCheck, CalendarClock, CalendarDays, ChevronDown, ClipboardPlus, GraduationCap,
  ClipboardList, LayoutDashboard, LogOut, Menu, School, ShieldCheck, UserRoundCog, Users, X,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { roleLabels } from '../lib/format'
import SchoolSummaryDrawer from './SchoolSummaryDrawer'

const allNav = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, roles: 'all' },
  { id: 'schools', label: 'Schools', icon: School, roles: ['seedlore_super_admin','seedlore_admin'] },
  { id: 'classes', label: 'Classes', icon: GraduationCap, roles: ['seedlore_super_admin'] },
  { id: 'catalog', label: 'Courses & projects', icon: BookCopy, roles: ['seedlore_super_admin'] },
  { id: 'people', label: 'People & access', icon: Users, roles: ['seedlore_super_admin','seedlore_admin'] },
  { id: 'trainers', label: 'Trainers', icon: UserRoundCog, roles: ['seedlore_super_admin','seedlore_admin'] },
  { id: 'batches', label: 'Batches', icon: GraduationCap, roles: ['seedlore_super_admin','seedlore_admin','seedlore_trainer','school_teacher'] },
  { id: 'nominations', label: 'Nominations', icon: BookOpenCheck, roles: ['seedlore_super_admin','seedlore_admin','school_teacher'] },
  { id: 'delivery', label: 'Session delivery', icon: CalendarDays, roles: ['seedlore_super_admin','seedlore_admin','seedlore_trainer','school_teacher'] },
  { id: 'students', label: 'Student progress', icon: BarChart3, roles: ['seedlore_super_admin','seedlore_admin','seedlore_trainer','school_teacher'] },
  { id: 'development', label: 'Student development', icon: ClipboardPlus, roles: ['seedlore_super_admin','seedlore_admin','seedlore_trainer','school_teacher','school_management'] },
  { id: 'certificates', label: 'Certificates', icon: Award, roles: ['seedlore_super_admin','seedlore_admin','seedlore_trainer','school_teacher','school_management'] },
  { id: 'calendar', label: 'Trainer calendar', icon: CalendarClock, roles: ['seedlore_super_admin','seedlore_admin','seedlore_trainer'] },
  { id: 'actions', label: 'Action centre', icon: BellRing, roles: 'all' },
]

export default function AppShell({ page, onNavigate, children }) {
  const { portal, schools, schoolId, selectSchool, role, isGlobalAdmin, schoolError, signOut } = useAuth()
  const [open, setOpen] = useState(false)
  const [summaryOpen, setSummaryOpen] = useState(false)
  const nav = allNav.filter((item) => item.roles === 'all' || item.roles.includes(role))
  useEffect(() => { if (!nav.some((item) => item.id === page)) onNavigate('dashboard') }, [role])

  return <div className="app-shell">
    <aside className={'sidebar ' + (open ? 'open' : '')}>
      <div className="brand"><div className="brand-mark"><span>S</span></div><div><b>SEEDLORE</b><small>Schools Portal</small></div>
        <button className="mobile-close" onClick={() => setOpen(false)}><X size={20}/></button>
      </div>
      <div className="nav-label">WORKSPACE</div>
      <nav>{nav.map(({ id, label, icon: Icon }) =>
        <button key={id} className={page === id ? 'active' : ''} onClick={() => { onNavigate(id); setOpen(false) }}>
          <Icon size={18}/><span>{label}</span>
        </button>)}</nav>
      <div className="sidebar-foot"><div className="support-card"><ShieldCheck size={21}/><div><b>Secure workspace</b><small>Row-level access enabled</small></div></div>
        <div className="profile-chip"><div className="avatar">{portal?.name?.slice(0,1) || 'S'}</div>
          <div><b>{portal?.name}</b><small>{roleLabels[role] || role}</small></div>
          <button className="sign-out-button" onClick={signOut} title="Sign out" aria-label="Sign out">
            <LogOut size={17}/><span>Sign out</span>
          </button>
        </div></div>
    </aside>
    {open && <button className="scrim" onClick={() => setOpen(false)} />}
    <main className="main">
      <header className="topbar">
        <button className="menu-button" onClick={() => setOpen(true)}><Menu size={21}/></button>
        {isGlobalAdmin && <span className="global-scope">All schools</span>}
        <div className="school-select-wrap"><School size={17}/><select value={schoolId} disabled={!schools.length} onChange={(e) => selectSchool(e.target.value)}>
          {!schools.length && <option value="">{isGlobalAdmin ? 'No active schools' : 'No school membership'}</option>}
          {schools.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select><ChevronDown size={15}/></div>
        <div className="top-actions"><button className="icon-button" onClick={()=>onNavigate('actions')}><Bell size={19}/><span className="notification-dot"/></button>
          <button className="icon-button" type="button" onClick={()=>setSummaryOpen(true)}
            title="Selected school quick summary" aria-label="Open selected school quick summary" aria-expanded={summaryOpen}>
            <ClipboardList size={19}/></button></div>
      </header>
      <div className="content">{schoolError && <div className="school-error-banner">{schoolError}</div>}{children}</div>
    </main>
    <SchoolSummaryDrawer open={summaryOpen} schoolId={schoolId} onClose={()=>setSummaryOpen(false)}/>
  </div>
}
