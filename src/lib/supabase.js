import { createClient } from '@supabase/supabase-js'

export const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
export const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY
export const isSupabaseConfigured = Boolean(
  supabaseUrl && supabaseAnonKey && !supabaseAnonKey.includes('replace-with'),
)
export const supabaseAuthStorageKey = isSupabaseConfigured
  ? `sb-${new URL(supabaseUrl).hostname.split('.')[0]}-auth-token`
  : ''

export const clearSupabaseAuthStorage = () => {
  if (!supabaseAuthStorageKey || typeof window === 'undefined') return
  localStorage.removeItem(supabaseAuthStorageKey)
  localStorage.removeItem(`${supabaseAuthStorageKey}-code-verifier`)
  localStorage.removeItem(`${supabaseAuthStorageKey}-user`)
}

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storageKey: supabaseAuthStorageKey,
      },
    })
  : null
