import 'jsr:@supabase/functions-js/edge-runtime.d.ts'
import { createClient } from 'npm:@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const json = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })

const passwordIsStrong = (password: string) =>
  password.length >= 12
  && /[a-z]/.test(password)
  && /[A-Z]/.test(password)
  && /[0-9]/.test(password)
  && /[^A-Za-z0-9]/.test(password)

const inaccessiblePassword = () =>
  crypto.randomUUID() + '-xR7!' + crypto.randomUUID()

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405)

  try {
    const url = Deno.env.get('SUPABASE_URL')
    const publicKey = Deno.env.get('SUPABASE_ANON_KEY')
    const secretKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    const authorization = request.headers.get('Authorization')

    if (!url || !publicKey || !secretKey) {
      return json({ error: 'Function environment is incomplete.' }, 500)
    }
    if (!authorization) return json({ error: 'Authentication required.' }, 401)

    const callerClient = createClient(url, publicKey, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false },
    })
    const adminClient = createClient(url, secretKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    })

    const { data: userData, error: userError } = await callerClient.auth.getUser()
    if (userError || !userData.user) return json({ error: 'Invalid authenticated user.' }, 401)

    const { data: actor, error: actorError } = await adminClient.from('profiles')
      .select('id,status,platform_roles:platform_roles!platform_roles_profile_id_fkey(role)')
      .eq('auth_user_id', userData.user.id)
      .eq('status', 'active')
      .single()
    if (actorError || !actor) return json({ error: 'Active portal profile required.' }, 403)

    const actorRoles = (actor.platform_roles || []).map((item: { role: string }) => item.role)
    if (!actorRoles.includes('seedlore_super_admin')) {
      return json({ error: 'Only Seedlore Super Admin may manage password access.' }, 403)
    }

    const body = await request.json()
    const profileId = String(body.profile_id || '')
    const action = String(body.action || '')
    const temporaryPassword = String(body.temporary_password || '')

    if (!profileId) return json({ error: 'Select a portal user.' }, 400)
    if (!['enable', 'reset', 'disable'].includes(action)) {
      return json({ error: 'Unsupported password-access action.' }, 400)
    }

    const { data: target, error: targetError } = await adminClient.from('profiles')
      .select(
        'id,email,full_name,auth_user_id,status,password_login_enabled,'
        + 'platform_roles:platform_roles!platform_roles_profile_id_fkey(role),'
        + 'school_memberships:school_memberships!school_memberships_profile_id_fkey(role,status,ended_at)'
      )
      .eq('id', profileId)
      .single()
    if (targetError || !target) return json({ error: 'Portal user was not found.' }, 404)
    if (target.status !== 'active') return json({ error: 'The portal user must be active.' }, 400)
    if (!target.auth_user_id) {
      return json({ error: 'This profile is not linked to a Supabase Authentication user.' }, 400)
    }

    const targetPlatformRoles = (target.platform_roles || []).map((item: { role: string }) => item.role)
    const isTeacher = (target.school_memberships || []).some((item: {
      role: string
      status: string
      ended_at: string | null
    }) => item.role === 'school_teacher' && item.status === 'active' && !item.ended_at)
    const isTrainer = targetPlatformRoles.includes('seedlore_trainer')
    if (targetPlatformRoles.includes('seedlore_super_admin') || (!isTeacher && !isTrainer)) {
      return json({ error: 'Exceptional password access is limited to active School Teachers and Seedlore Trainers.' }, 400)
    }

    if (action === 'disable') {
      const authResult = await adminClient.auth.admin.updateUserById(target.auth_user_id, {
        password: inaccessiblePassword(),
      })
      if (authResult.error) throw authResult.error

      const profileResult = await adminClient.from('profiles').update({
        password_login_enabled: false,
        must_change_password: false,
      }).eq('id', target.id)
      if (profileResult.error) throw profileResult.error

      return json({
        profile_id: target.id,
        password_login_enabled: false,
        message: 'Password login disabled. Email OTP remains available.',
      })
    }

    if (action === 'enable' && target.password_login_enabled) {
      return json({ error: 'Password login is already enabled. Use Reset temporary password instead.' }, 409)
    }
    if (action === 'reset' && !target.password_login_enabled) {
      return json({ error: 'Password login is not enabled for this user.' }, 409)
    }
    if (!passwordIsStrong(temporaryPassword)) {
      return json({
        error: 'Temporary password must be at least 12 characters and include uppercase, lowercase, number and symbol.',
      }, 400)
    }

    const authResult = await adminClient.auth.admin.updateUserById(target.auth_user_id, {
      password: temporaryPassword,
    })
    if (authResult.error) throw authResult.error

    const profileResult = await adminClient.from('profiles').update({
      password_login_enabled: true,
      must_change_password: true,
    }).eq('id', target.id)
    if (profileResult.error) {
      await adminClient.auth.admin.updateUserById(target.auth_user_id, {
        password: inaccessiblePassword(),
      })
      throw profileResult.error
    }

    return json({
      profile_id: target.id,
      password_login_enabled: true,
      must_change_password: true,
      message: action === 'enable'
        ? 'Password login enabled. Share the temporary password securely.'
        : 'Temporary password reset. Share the new password securely.',
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Password access could not be changed.'
    return json({ error: message }, 400)
  }
})
