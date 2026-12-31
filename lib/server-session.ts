import type { NextRequest } from 'next/server'
import { supabaseConfig } from './supabase-config'

const accessCookie = 'shiva-access-token'

export async function sessionUser(request: NextRequest) {
  const access = request.cookies.get(accessCookie)?.value
  if (!access) return null
  const { url, key } = supabaseConfig()
  const response = await fetch(`${url}/auth/v1/user`, {
    headers: { apikey: key, Authorization: `Bearer ${access}` },
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
  })
  if ([401, 403].includes(response.status)) return null
  if (!response.ok) throw new Error('Account service temporarily unavailable.')
  const user = await response.json()
  if (!user?.id) return null
  const metadata = user.user_metadata || {}
  const firstName = String(metadata.first_name || metadata.firstName || '').trim()
  const lastName = String(metadata.last_name || metadata.lastName || '').trim()
  const email = String(user.email || '')
  const name = [firstName, lastName].filter(Boolean).join(' ')
    || String(metadata.full_name || metadata.name || '').trim()
  return { id: String(user.id), access, email, name, isAnonymous: user.is_anonymous === true }
}
