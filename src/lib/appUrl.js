const configuredAppUrl = String(import.meta.env.VITE_APP_URL || '').trim()

const normalizeAppUrl = (value) => {
  if (!value) return ''
  try {
    const url = new URL(value)
    if (!['http:', 'https:'].includes(url.protocol)) return ''
    return url.origin + url.pathname.replace(/\/$/, '')
  } catch {
    return ''
  }
}

export const appUrl = normalizeAppUrl(configuredAppUrl)

export const invitationRedirectUrl = () => {
  const currentOrigin = window.location.origin
  const isLocal = ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname)
  const baseUrl = appUrl || (!isLocal ? currentOrigin : '')

  if (!baseUrl) {
    throw new Error('Invitation email was not sent because the hosted portal URL is not configured. Set VITE_APP_URL to the public portal address and restart the app.')
  }

  const url = new URL(baseUrl)
  url.searchParams.set('invitation', 'welcome')
  return url.toString()
}
