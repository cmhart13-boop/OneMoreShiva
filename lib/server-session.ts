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
  return user?.id ? { id: String(user.id), access } : null
}
