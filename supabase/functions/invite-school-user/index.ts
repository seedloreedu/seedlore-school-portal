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
      .eq('auth_user_id', userData.user.id).eq('status', 'active').single()
    if (actorError || !actor) return json({ error: 'Active portal profile required.' }, 403)

    const actorRoles = (actor.platform_roles || []).map((item: { role: string }) => item.role)
    if (!actorRoles.some((role: string) => ['seedlore_super_admin','seedlore_admin'].includes(role))) {
      return json({ error: 'Only Seedlore Admin or Super Admin may invite school users.' }, 403)
    }

    const body = await request.json()
    const email = String(body.email || '').trim().toLowerCase()
    const fullName = String(body.full_name || '').trim()
    const phoneNumber = body.phone_number ? String(body.phone_number).trim() : null
    const schoolId = String(body.school_id || '')
    const role = String(body.role || '')
    const redirectTo = body.redirect_to ? String(body.redirect_to) : undefined

    if (!/^\S+@\S+\.\S+$/.test(email)) return json({ error: 'A valid email address is required.' }, 400)
    if (fullName.length < 2 || fullName.length > 120) return json({ error: 'Full name must contain 2-120 characters.' }, 400)
    if (phoneNumber) {
      const phoneDigits = phoneNumber.replace(/\D/g, '')
      if (!/^\+?[0-9 ()-]+$/.test(phoneNumber) || phoneDigits.length < 7 || phoneDigits.length > 15) {
        return json({ error: 'Phone number must contain 7-15 digits and may use a leading +, spaces, hyphens or parentheses.' }, 400)
      }
    }
    if (!['school_teacher','school_management','committee_viewer'].includes(role)) {
      return json({ error: 'Invalid school role.' }, 400)
    }

    const { data: school, error: schoolError } = await adminClient.from('schools')
      .select('id,name').eq('id', schoolId).eq('is_active', true).single()
    if (schoolError || !school) return json({ error: 'Active school not found.' }, 400)

    let { data: profile, error: profileError } = await adminClient.from('profiles')
      .select('id,email,auth_user_id,status').eq('email', email).maybeSingle()
    if (profileError) throw profileError

    let authUserId = profile?.auth_user_id || null
    let invitationSent = false

    if (!authUserId) {
      const inviteResult = await adminClient.auth.admin.inviteUserByEmail(email, {
        data: { full_name: fullName, school_id: schoolId, school_role: role },
        redirectTo,
      })
      if (inviteResult.error) throw inviteResult.error
      authUserId = inviteResult.data.user?.id || null
      invitationSent = true
    }

    if (profile) {
      const updateResult = await adminClient.from('profiles').update({
        full_name: fullName,
        phone_number: phoneNumber,
        auth_user_id: authUserId,
        status: authUserId ? 'active' : profile.status,
        updated_at: new Date().toISOString(),
      }).eq('id', profile.id).select('id,email,auth_user_id,status').single()
      if (updateResult.error) throw updateResult.error
      profile = updateResult.data
    } else {
      const insertResult = await adminClient.from('profiles').insert({
        email, full_name: fullName, phone_number: phoneNumber,
        auth_user_id: authUserId, status: authUserId ? 'active' : 'invited',
      }).select('id,email,auth_user_id,status').single()
      if (insertResult.error) throw insertResult.error
      profile = insertResult.data
    }

    const membershipResult = await adminClient.from('school_memberships').upsert({
      school_id: schoolId,
      profile_id: profile.id,
      role,
      status: 'active',
      invited_by: actor.id,
      activated_at: new Date().toISOString(),
      ended_at: null,
    }, { onConflict: 'school_id,profile_id,role' }).select('id').single()
    if (membershipResult.error) throw membershipResult.error

    return json({
      email,
      profile_id: profile.id,
      membership_id: membershipResult.data.id,
      invitation_sent: invitationSent,
      message: invitationSent
        ? 'Invitation sent and school membership created.'
        : 'Existing account linked to the school membership.',
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Invitation failed.'
    return json({ error: message }, 400)
  }
})
