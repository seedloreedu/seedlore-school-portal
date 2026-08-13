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
const errorMessage = (error: unknown, fallback: string) => {
  if (error instanceof Error) return error.message
  if (error && typeof error === 'object' && 'message' in error && typeof error.message === 'string') {
    return error.message
  }
  return fallback
}

const inferredName = (email: string) => {
  const localPart = email.split('@')[0]
  const words = localPart.split(/[._-]+/).filter(Boolean)
  const name = words.map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(' ')
  return name.length >= 2 ? name.slice(0, 120) : 'Invited User'
}

const trainerCode = (email: string) => {
  const stem = email.split('@')[0].replace(/[^a-z0-9]/gi, '').toUpperCase().slice(0, 10) || 'TRAINER'
  return ('TR-' + stem + '-' + crypto.randomUUID().replace(/-/g, '').slice(0, 6).toUpperCase()).slice(0, 24)
}

const isValidEmail = (email: string) => {
  if (!email || email.includes(' ')) return false

  const atIndex = email.indexOf('@')
  if (atIndex < 1 || atIndex !== email.lastIndexOf('@')) return false

  const domain = email.slice(atIndex + 1)
  return domain.length >= 3
    && domain.includes('.')
    && !domain.startsWith('.')
    && !domain.endsWith('.')
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  try {
    const url = Deno.env.get('SUPABASE_URL')
    const publicKey = Deno.env.get('SUPABASE_ANON_KEY')
    const secretKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    const authorization = request.headers.get('Authorization')

    if (!url || !publicKey || !secretKey) return json({ error: 'Function environment is incomplete.' }, 500)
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
      return json({ error: 'Only Seedlore Super Admin may invite portal users.' }, 403)
    }

    const body = await request.json()
    const email = String(body.email || '').trim().toLowerCase()
    const invitedRole = String(body.role || '')
    const redirectTo = body.redirect_to ? String(body.redirect_to) : undefined

    if (!isValidEmail(email)) return json({ error: 'A valid email address is required.' }, 400)
    if (!['school_teacher', 'seedlore_trainer'].includes(invitedRole)) {
      return json({ error: 'Role must be School Teacher or Seedlore Trainer.' }, 400)
    }

    const { data: existingProfile, error: profileError } = await adminClient.from('profiles')
      .select('id,email,full_name,auth_user_id,status')
      .eq('email', email)
      .maybeSingle()
    if (profileError) throw profileError

    if (existingProfile) {
      const { data: memberships, error: membershipError } = await adminClient
        .from('school_memberships')
        .select('role,schools(name)')
        .eq('profile_id', existingProfile.id)
        .eq('status', 'active')
        .is('ended_at', null)
      if (membershipError) throw membershipError

      const { data: trainer, error: trainerError } = await adminClient
        .from('trainers')
        .select('id')
        .eq('profile_id', existingProfile.id)
        .maybeSingle()
      if (trainerError) throw trainerError

      let trainerAssignments: Array<{ schools: { name: string } | null }> = []
      if (trainer) {
        const { data, error } = await adminClient
          .from('trainer_school_assignments')
          .select('schools(name)')
          .eq('trainer_id', trainer.id)
          .eq('status', 'active')
          .is('ended_at', null)
        if (error) throw error
        trainerAssignments = data || []
      }

      const schoolNames = [
        ...(memberships || []).map((item) => item.schools?.name),
        ...trainerAssignments.map((item) => item.schools?.name),
      ].filter((name): name is string => Boolean(name))
      const uniqueSchoolNames = [...new Set(schoolNames)]

      if (uniqueSchoolNames.length > 0) {
        return json({
          error: 'This email already exists and is associated with: ' + uniqueSchoolNames.join(', ') + '.',
          code: 'email_already_assigned',
        }, 409)
      }

      return json({
        error: 'A portal user already exists for this email. Use Manage school access or Trainers to update their assignment.',
        code: 'email_already_exists',
      }, 409)
    }

    const inviteResult = await adminClient.auth.admin.inviteUserByEmail(email, {
      data: { full_name: inferredName(email), invited_role: invitedRole },
      redirectTo,
    })
    if (inviteResult.error) {
      const inviteMessage = inviteResult.error.message.toLowerCase()
      if (inviteMessage.includes('already') || inviteMessage.includes('registered') || inviteMessage.includes('exists')) {
        return json({
          error: 'An authentication user already exists for this email. Link or manage the existing user instead of sending another invitation.',
          code: 'auth_email_already_exists',
        }, 409)
      }
      throw inviteResult.error
    }
    const authUserId = inviteResult.data.user?.id || null

    const insertResult = await adminClient.from('profiles').insert({
      email,
      full_name: inferredName(email),
      auth_user_id: authUserId,
      invited_role: invitedRole,
      status: 'active',
    }).select('id,email,full_name,auth_user_id,status,invited_role').single()
    if (insertResult.error) throw insertResult.error
    const profile = insertResult.data

    let createdTrainer = false
    if (invitedRole === 'seedlore_trainer') {
      const roleResult = await adminClient.from('platform_roles').upsert({
        profile_id: profile.id,
        role: 'seedlore_trainer',
        assigned_by: actor.id,
      }, { onConflict: 'profile_id,role' })
      if (roleResult.error) throw roleResult.error

      const existingTrainer = await adminClient.from('trainers')
        .select('id')
        .eq('profile_id', profile.id)
        .maybeSingle()
      if (existingTrainer.error) throw existingTrainer.error
      if (!existingTrainer.data) {
        const trainerResult = await adminClient.from('trainers').insert({
          profile_id: profile.id,
          trainer_code: trainerCode(email),
          expertise: [],
          status: 'invited',
          created_by: actor.id,
        }).select('id').single()
        if (trainerResult.error) throw trainerResult.error
        createdTrainer = true
      }
    }

    return json({
      email,
      role: invitedRole,
      profile_id: profile.id,
      invitation_sent: true,
      trainer_created: createdTrainer,
      message: 'Invitation sent. Assign the user to a school before they access school data.',
    })
  } catch (error) {
    const message = errorMessage(error, 'Portal invitation failed.')
    return json({ error: message }, 400)
  }
})
