import { cookies } from 'next/headers'
import { createHash } from 'node:crypto'

type YahooConnection = {
  id: string
  userId: string
  name: string
  accessToken: string
  refreshToken: string
  expiresAt: number
}

export class YahooError extends Error {
  constructor(message: string, public status = 502) { super(message) }
}

export const yahooCookieOptions = {
  httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax' as const,
  path: '/', maxAge: 60 * 60 * 24 * 30,
}

export function yahooConfigured() {
  return Boolean(process.env.YAHOO_CLIENT_ID && process.env.YAHOO_CLIENT_SECRET)
}

export function yahooRedirectUri() {
  return process.env.YAHOO_REDIRECT_URI || 'https://shiva-app-eight.vercel.app/api/providers/yahoo/callback'
}

function prefix(userId: string) {
  return `shiva-yahoo-${createHash('sha256').update(userId).digest('hex').slice(0, 16)}-`
}

function connectionCookie(userId: string, id: string) {
  return `${prefix(userId)}${createHash('sha256').update(id).digest('hex').slice(0, 16)}`
}

export async function yahooConnections(userId: string): Promise<YahooConnection[]> {
  const jar = await cookies()
  return jar.getAll().filter(item => item.name.startsWith(prefix(userId))).flatMap(item => {
    try {
      const value = JSON.parse(item.value) as YahooConnection
      return value.userId === userId && value.id && value.accessToken && value.refreshToken
        && Number.isFinite(value.expiresAt) && item.name === connectionCookie(userId, value.id) ? [value] : []
    } catch { return [] }
  })
}

export async function storeYahooConnection(connection: YahooConnection) {
  const existing = await yahooConnections(connection.userId)
  if (!existing.some(item => item.id === connection.id) && existing.length >= 3) throw new YahooError('You can connect up to three Yahoo accounts in this browser. Disconnect one before adding another.', 400)
  const serialized = JSON.stringify(connection)
  if (Buffer.byteLength(encodeURIComponent(serialized)) > 3600) throw new YahooError('Yahoo returned a connection too large to save securely. Please try again.')
  const jar = await cookies()
  jar.set(connectionCookie(connection.userId, connection.id), serialized, yahooCookieOptions)
}

export async function yahooTokenRequest(fields: URLSearchParams) {
  if (!yahooConfigured()) throw new YahooError('Yahoo connection is not available yet. ESPN and Sleeper are available now.', 503)
  const response = await fetch('https://api.login.yahoo.com/oauth2/get_token', {
    method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(12000),
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Authorization: `Basic ${Buffer.from(`${process.env.YAHOO_CLIENT_ID}:${process.env.YAHOO_CLIENT_SECRET}`).toString('base64')}`,
    },
    body: fields.toString(),
  })
  const result = await response.json().catch(() => ({}))
  if (!response.ok || !result.access_token) {
    throw new YahooError(response.status === 400 || response.status === 401
      ? 'Your Yahoo connection expired or was declined. Connect Yahoo again.'
      : 'Yahoo is temporarily unavailable. Please try again.', response.status === 400 || response.status === 401 ? 401 : 502)
  }
  return result as { access_token: string; refresh_token?: string; expires_in?: number; xoauth_yahoo_guid?: string }
}

export async function completeYahooConnection(userId: string, code: string) {
  const tokens = await yahooTokenRequest(new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: yahooRedirectUri() }))
  if (!tokens.xoauth_yahoo_guid || !tokens.refresh_token) throw new YahooError('Yahoo did not return a complete connection. Please reconnect.')
  // A successful OAuth login is not proof of Fantasy API approval. Check actual access before saving it.
  const profile = await yahooFetch(tokens.access_token, 'users;use_login=1/profile')
  const findNickname = (value: any): string => {
    if (!value || typeof value !== 'object') return ''
    if (typeof value.nickname === 'string') return value.nickname
    for (const child of Object.values(value)) { const found = findNickname(child); if (found) return found }
    return ''
  }
  const connection: YahooConnection = {
    id: tokens.xoauth_yahoo_guid, userId, name: findNickname(profile) || 'Yahoo account',
    accessToken: tokens.access_token, refreshToken: tokens.refresh_token,
    expiresAt: Date.now() + Number(tokens.expires_in || 3600) * 1000,
  }
  await storeYahooConnection(connection)
  return connection
}

export async function yahooAccess(userId: string, connectionId?: string | null) {
  if (!yahooConfigured()) throw new YahooError('Yahoo connection is not available yet. ESPN and Sleeper are available now.', 503)
  const connections = await yahooConnections(userId)
  let connection = connectionId ? connections.find(item => item.id === connectionId) : connections[0]
  if (!connection) throw new YahooError('Connect this Yahoo account in this browser to refresh its leagues.', 401)
  if (connection.expiresAt < Date.now() + 60_000) {
    const tokens = await yahooTokenRequest(new URLSearchParams({ grant_type: 'refresh_token', refresh_token: connection.refreshToken, redirect_uri: yahooRedirectUri() }))
    connection = {
      ...connection, accessToken: tokens.access_token, refreshToken: tokens.refresh_token || connection.refreshToken,
      expiresAt: Date.now() + Number(tokens.expires_in || 3600) * 1000,
    }
    await storeYahooConnection(connection)
  }
  return { accessToken: connection.accessToken, connectionId: connection.id }
}

export async function yahooFetch(accessToken: string, path: string) {
  const response = await fetch(`https://fantasysports.yahooapis.com/fantasy/v2/${path}${path.includes('?') ? '&' : '?'}format=json`, {
    headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
    cache: 'no-store', signal: AbortSignal.timeout(15000),
  })
  if (!response.ok) {
    if (response.status === 401) throw new YahooError('Yahoo needs you to reconnect your account.', 401)
    if (response.status === 403) throw new YahooError('Yahoo has not authorized this app or account to access this league. The app needs approved Fantasy Sports API access.', 403)
    if (response.status === 404) throw new YahooError('Yahoo league not found for this account and season.', 404)
    throw new YahooError('Yahoo could not load this league. Please try again.')
  }
  return response.json()
}

export async function disconnectYahoo(userId: string, connectionId: string) {
  const jar = await cookies()
  jar.set(connectionCookie(userId, connectionId), '', { ...yahooCookieOptions, maxAge: 0 })
}
