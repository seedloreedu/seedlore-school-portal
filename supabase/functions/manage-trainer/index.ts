import 'jsr:@supabase/functions-js/edge-runtime.d.ts'
import { createClient } from 'npm:@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const reply = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
const errorMessage = (error: unknown, fallback: string) => {
  if (error instanceof Error) return error.message
  if (error && typeof error === 'object' && 'message' in error && typeof error.message === 'string') {
    return error.message
  }
  return fallback
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (request.method !== 'POST') return reply({ error: 'Method not allowed' }, 405)
  try {
    const url = Deno.env.get('SUPABASE_URL')
    const publicKey = Deno.env.get('SUPABASE_ANON_KEY')
    const secretKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    const authorization = request.headers.get('Authorization')
    if (!url || !publicKey || !secretKey) return reply({ error: 'Function environment is incomplete.' }, 500)
    if (!authorization) return reply({ error: 'Authentication required.' }, 401)

    const caller = createClient(url, publicKey, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false },
    })
    const admin = createClient(url, secretKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
    const { data: userData, error: userError } = await caller.auth.getUser()
    if (userError || !userData.user) return reply({ error: 'Invalid authenticated user.' }, 401)
    const { data: actor, error: actorError } = await admin.from('profiles')
      .select('id,status,platform_roles:platform_roles!platform_roles_profile_id_fkey(role)')
      .eq('auth_user_id', userData.user.id).eq('status', 'active').single()
    if (actorError || !actor) return reply({ error: 'Active portal profile required.' }, 403)
    const roles = (actor?.platform_roles || []).map((item: { role: string }) => item.role)
    if (!roles.includes('seedlore_super_admin')) {
      return reply({ error: 'Only Seedlore Super Admin may manage trainer records.' }, 403)
    }

    const body = await request.json()
    const trainerId = body.trainer_id ? String(body.trainer_id) : ''
    const email = String(body.email || '').trim().toLowerCase()
    const fullName = String(body.full_name || '').trim()
    const phone = body.phone_number ? String(body.phone_number).trim() : null
    const code = String(body.trainer_code || '').trim().toUpperCase()
    const status = String(body.status || 'active')
    const expertise = Array.isArray(body.expertise) ? body.expertise.map(String).map((v: string) => v.trim()).filter(Boolean) : []
    const redirectTo = body.redirect_to ? String(body.redirect_to) : undefined
    if (!/^\S+@\S+\.\S+$/.test(email)) return reply({ error: 'A valid email address is required.' }, 400)
    if (fullName.length < 2 || fullName.length > 120) return reply({ error: 'Full name must contain 2-120 characters.' }, 400)
    if (phone) {
      const phoneDigits = phone.replace(/\D/g, '')
      if (!/^\+?[0-9 ()-]+$/.test(phone) || phoneDigits.length < 7 || phoneDigits.length > 15) {
        return reply({ error: 'Phone number must contain 7-15 digits and may use a leading +, spaces, hyphens or parentheses.' }, 400)
      }
    }
    if (!/^[A-Z0-9_-]{2,24}$/.test(code)) return reply({ error: 'Trainer code must use 2-24 letters, numbers, hyphens or underscores.' }, 400)
    if (!['invited','active','on_leave','inactive','archived'].includes(status)) return reply({ error: 'Invalid trainer status.' }, 400)

    let profile
    let invitationSent = false
    let effectiveTrainerId = trainerId
    let linkedExistingTrainer = false
    if (trainerId) {
      const existing = await admin.from('trainers').select('profile_id').eq('id', trainerId).single()
      if (existing.error) throw existing.error
      const updated = await admin.from('profiles').update({
        email, full_name: fullName, phone_number: phone,
        status: ['inactive','archived'].includes(status) ? 'inactive' : 'active',
        deactivated_at: ['inactive','archived'].includes(status) ? new Date().toISOString() : null,
      }).eq('id', existing.data.profile_id).select('id').single()
      if (updated.error) throw updated.error
      profile = updated.data
    } else {
      const existing = await admin.from('profiles').select('id,auth_user_id').eq('email', email).maybeSingle()
      if (existing.error) throw existing.error
      let authUserId = existing.data?.auth_user_id || null
      if (!authUserId) {
        const invited = await admin.auth.admin.inviteUserByEmail(email, {
          data: { full_name: fullName, platform_role: 'seedlore_trainer' },
          redirectTo,
        })
        if (invited.error) throw invited.error
        authUserId = invited.data.user?.id || null
        invitationSent = true
      }
      const result = existing.data
        ? await admin.from('profiles').update({ full_name: fullName, phone_number: phone, auth_user_id: authUserId, status: 'active', deactivated_at: null }).eq('id', existing.data.id).select('id').single()
        : await admin.from('profiles').insert({ email, full_name: fullName, phone_number: phone, auth_user_id: authUserId, status: 'active' }).select('id').single()
      if (result.error) throw result.error
      profile = result.data
      const roleResult = await admin.from('platform_roles').upsert({
        profile_id: profile.id, role: 'seedlore_trainer', assigned_by: actor.id,
      }, { onConflict: 'profile_id,role' })
      if (roleResult.error) throw roleResult.error

      // Invitations created by invite-portal-user already have a minimal trainer
      // row. Reuse that row instead of failing the unique profile_id constraint.
      const existingTrainer = await admin.from('trainers').select('id')
        .eq('profile_id', profile.id).maybeSingle()
      if (existingTrainer.error) throw existingTrainer.error
      if (existingTrainer.data) {
        effectiveTrainerId = existingTrainer.data.id
        linkedExistingTrainer = true
      }
    }

    const codeOwner = await admin.from('trainers').select('id,profile_id').eq('trainer_code', code).maybeSingle()
    if (codeOwner.error) throw codeOwner.error
    if (codeOwner.data && codeOwner.data.profile_id !== profile.id) {
      return reply({ error: `Trainer code ${code} is already in use. Choose another trainer code.` }, 409)
    }

    const payload = {
      profile_id: profile.id, trainer_code: code, expertise,
      qualifications: body.qualifications ? String(body.qualifications).trim() : null,
      availability_notes: body.availability_notes ? String(body.availability_notes).trim() : null,
      joining_date: body.joining_date || null, status, created_by: actor.id,
      archived_at: status === 'archived' ? new Date().toISOString() : null,
    }
    const saved = effectiveTrainerId
      ? await admin.from('trainers').update(payload).eq('id', effectiveTrainerId).select('id').single()
      : await admin.from('trainers').insert(payload).select('id').single()
    if (saved.error) throw saved.error
    const clearInvite = await admin.from('profiles').update({ invited_role: null }).eq('id', profile.id)
    if (clearInvite.error) throw clearInvite.error
    return reply({
      trainer_id: saved.data.id,
      invitation_sent: invitationSent,
      linked_existing_trainer: linkedExistingTrainer,
      message: linkedExistingTrainer ? 'Existing trainer profile completed.' : 'Trainer profile saved.',
    })
  } catch (error) {
    return reply({ error: errorMessage(error, 'Trainer operation failed.') }, 400)
  }
})
