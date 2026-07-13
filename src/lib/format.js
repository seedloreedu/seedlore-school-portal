export const roleLabels = {
  seedlore_super_admin: 'Super Admin',
  seedlore_admin: 'Seedlore Admin',
  seedlore_trainer: 'Trainer',
  school_management: 'School Management',
  school_teacher: 'School Teacher',
  committee_viewer: 'Committee Viewer',
}

export const labelize = (value = '') =>
  String(value).replaceAll('_', ' ').replace(/\b\w/g, (char) => char.toUpperCase())

export const compactNumber = (value) => new Intl.NumberFormat('en-IN').format(Number(value || 0))

export const formatDate = (value, withTime = false) => {
  if (!value) return '--'
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit', month: 'short', year: 'numeric',
    ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  }).format(new Date(value))
}

export const percent = (value) =>
  `${Number(value || 0).toFixed(Number(value || 0) % 1 ? 1 : 0)}%`

export const toneFor = (value = '') => {
  const key = String(value).toLowerCase()
  if (/(active|completed|present|received|enrolled|approved)/.test(key)) return 'success'
  if (/(warning|pending|planning|submitted|late|progress|review)/.test(key)) return 'warning'
  if (/(critical|declined|cancelled|absent|inactive|suspended|withdrawn)/.test(key)) return 'danger'
  return 'neutral'
}
