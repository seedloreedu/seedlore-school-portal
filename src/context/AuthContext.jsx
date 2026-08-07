import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'

const AuthContext = createContext(null)
const platformPriority = ['seedlore_super_admin', 'seedlore_admin', 'seedlore_trainer']
const globalRoles = ['seedlore_super_admin', 'seedlore_admin']
const isExpiredJwt = (error) => /jwt\s+expired|token\s+expired/i.test(error?.message || '')
let sessionRefreshPromise = null

const refreshExpiredSession = () => {
  if (!sessionRefreshPromise) {
    sessionRefreshPromise = supabase.auth.refreshSession().finally(() => { sessionRefreshPromise = null })
  }
  return sessionRefreshPromise
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null)
  const [portal, setPortal] = useState(null)
  const [schools, setSchools] = useState([])
  const [schoolId, setSchoolId] = useState(localStorage.getItem('seedlore-school') || '')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [schoolError, setSchoolError] = useState('')
  const [passwordLoginEnabled, setPasswordLoginEnabled] = useState(false)
  const [mustChangePassword, setMustChangePassword] = useState(false)

  const loadPortal = async (nextSession, quiet = false) => {
    if (!nextSession) {
      setPortal(null); setSchools([]); setSchoolId('')
      setPasswordLoginEnabled(false); setMustChangePassword(false)
      setLoading(false); return
    }
    if (!quiet) setLoading(true)
    setError(''); setSchoolError('')

    let contextResult = await supabase.rpc('my_portal_context')
    if (isExpiredJwt(contextResult.error)) {
      const { data: refreshData, error: refreshError } = await refreshExpiredSession()
      if (refreshError || !refreshData.session) {
        await supabase.auth.signOut({ scope: 'local' })
        setSession(null); setError(''); setLoading(false); return
      }
      nextSession = refreshData.session
      setSession(nextSession)
      contextResult = await supabase.rpc('my_portal_context')
    }

    const { data, error: contextError } = contextResult
    if (contextError || !data) {
      setError(contextError?.message || 'No active portal profile is linked to this account.')
      setLoading(false); return
    }

    setPortal(data)
    const passwordResult = await supabase.rpc('my_password_access_status')
    if (passwordResult.error) {
      setError('Password access settings could not be loaded: ' + passwordResult.error.message)
      setLoading(false); return
    }
    setPasswordLoginEnabled(Boolean(passwordResult.data.password_login_enabled))
    setMustChangePassword(Boolean(passwordResult.data.must_change_password))
    const platformRoles = data.platform_roles || []
    const isGlobal = platformRoles.some((role) => globalRoles.includes(role))
    let available = (data.school_memberships || [])
      .filter((membership) => membership.status === 'active')
      .map((membership) => ({
        id: membership.school_id, name: membership.school_name, code: membership.school_code,
      }))

    if (isGlobal) {
      const result = await supabase.from('schools')
        .select('id,name,school_code,is_active').eq('is_active', true).order('name')
      if (result.error) {
        setSchoolError('Your account has global access, but the school list could not be loaded: ' + result.error.message)
        available = []
      } else {
        available = (result.data || []).map((school) => ({
          id: school.id, name: school.name, code: school.school_code,
        }))
      }
    } else if (platformRoles.includes('seedlore_trainer')) {
      const result = await supabase.from('trainer_school_assignments')
        .select('school_id,schools(name,school_code)').eq('status','active').is('ended_at',null)
      if (result.error) {
        setSchoolError('Assigned trainer schools could not be loaded: ' + result.error.message)
        available = []
      } else {
        available = (result.data || []).map((row) => ({
          id: row.school_id, name: row.schools?.name || 'Assigned school', code: row.schools?.school_code || '',
        }))
      }
    }

    available = [...new Map(available.map((school) => [school.id, school])).values()]
    setSchools(available)
    setSchoolId((current) => {
      const next = available.some((school) => school.id === current) ? current : available[0]?.id || ''
      if (next) localStorage.setItem('seedlore-school', next)
      else localStorage.removeItem('seedlore-school')
      return next
    })
    setLoading(false)
  }

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      loadPortal(data.session)
    })
    const { data: listener } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next)
      setTimeout(() => loadPortal(next), 0)
    })
    return () => listener.subscription.unsubscribe()
  }, [])

  const role = useMemo(() => {
    const platform = platformPriority.find((item) => portal?.platform_roles?.includes(item))
    if (platform) return platform
    const membership = portal?.school_memberships?.find((item) =>
      item.status === 'active' && (!schoolId || item.school_id === schoolId))
    return membership?.role || portal?.school_memberships?.find((item) => item.status === 'active')?.role || ''
  }, [portal, schoolId])

  const isGlobalAdmin = globalRoles.includes(role)

  const selectSchool = (id) => {
    setSchoolId(id)
    if (id) localStorage.setItem('seedlore-school', id)
  }

  const value = {
    session, portal, schools, schoolId, selectSchool, role, isGlobalAdmin,
    passwordLoginEnabled, mustChangePassword,
    loading, error, schoolError, profileId: portal?.profile_id,
    signIn: (email, password) => supabase.auth.signInWithPassword({ email, password }),
    signOut: () => supabase.auth.signOut(),
    refreshPortal: () => loadPortal(session, true),
  }
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export const useAuth = () => useContext(AuthContext)
