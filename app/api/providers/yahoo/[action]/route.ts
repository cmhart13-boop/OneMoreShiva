import { NextRequest, NextResponse } from 'next/server'
import { randomBytes } from 'node:crypto'
import { sessionUser } from '../../../../../lib/server-session'
import { completeYahooConnection, disconnectYahoo, yahooConfigured, yahooConnections, yahooCookieOptions, yahooRedirectUri } from '../../../../../lib/yahoo-session'

export const dynamic = 'force-dynamic'
const stateCookie = 'shiva-yahoo-oauth-state'

export async function GET(request: NextRequest, context: { params: Promise<{ action: string }> }) {
  const { action } = await context.params
  try {
    const user = await sessionUser(request)
    if (!user) return NextResponse.json({ error: 'Sign in to Shiva before connecting Yahoo.' }, { status: 401 })
    if (action === 'status') {
      const accounts = yahooConfigured() ? (await yahooConnections(user.id)).map(item => ({ id: item.id, name: item.name })) : []
      return NextResponse.json({ configured: yahooConfigured(), connected: accounts.length > 0, accounts }, { headers: { 'Cache-Control': 'private, no-store' } })
    }
    if (action === 'connect') {
      if (!yahooConfigured()) return NextResponse.json({ error: 'Yahoo connection is not available yet. ESPN and Sleeper are available now.' }, { status: 503 })
      const state = randomBytes(32).toString('base64url')
      const destination = new URL('https://api.login.yahoo.com/oauth2/request_auth')
      destination.search = new URLSearchParams({ client_id: process.env.YAHOO_CLIENT_ID!, redirect_uri: yahooRedirectUri(), response_type: 'code', scope: 'fspt-r', state }).toString()
      const result = NextResponse.redirect(destination)
      result.cookies.set(stateCookie, JSON.stringify({ state, userId: user.id, expiresAt: Date.now() + 600_000 }), { ...yahooCookieOptions, maxAge: 600 })
      return result
    }
    if (action === 'callback') {
      // The return page is fixed: no user-supplied redirect URLs are accepted.
      const destination = new URL('/settings', new URL(yahooRedirectUri()).origin)
      const result = () => {
        const response = NextResponse.redirect(destination)
        response.cookies.set(stateCookie, '', { ...yahooCookieOptions, maxAge: 0 })
        return response
      }
      let stored: { state?: string; userId?: string; expiresAt?: number } = {}
      try { stored = JSON.parse(request.cookies.get(stateCookie)?.value || '{}') } catch {}
      if (!stored.state || stored.state !== request.nextUrl.searchParams.get('state') || stored.userId !== user.id || (stored.expiresAt || 0) < Date.now()) {
        destination.searchParams.set('yahoo_error', 'expired')
        return result()
      }
      const code = request.nextUrl.searchParams.get('code')
      if (!code || request.nextUrl.searchParams.has('error')) {
        destination.searchParams.set('yahoo_error', 'declined')
        return result()
      }
      try {
        await completeYahooConnection(user.id, code)
        destination.searchParams.set('connect', 'yahoo')
      } catch {
        destination.searchParams.set('yahoo_error', 'connection')
      }
      return result()
    }
    return NextResponse.json({ error: 'Unknown Yahoo action.' }, { status: 404 })
  } catch {
    return NextResponse.json({ error: 'Yahoo connection service is temporarily unavailable.' }, { status: 503 })
  }
}

export async function POST(request: NextRequest, context: { params: Promise<{ action: string }> }) {
  const { action } = await context.params
  if (action !== 'disconnect') return NextResponse.json({ error: 'Unknown Yahoo action.' }, { status: 404 })
  const origin = request.headers.get('origin')
  if ((origin && origin !== request.nextUrl.origin) || !request.headers.get('content-type')?.startsWith('application/json')) return NextResponse.json({ error: 'Invalid request.' }, { status: 403 })
  try {
    const user = await sessionUser(request)
    if (!user) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 })
    const body = await request.json().catch(() => ({}))
    if (typeof body.connectionId !== 'string' || body.connectionId.length > 200) return NextResponse.json({ error: 'Choose a Yahoo account.' }, { status: 400 })
    await disconnectYahoo(user.id, body.connectionId)
    return NextResponse.json({ ok: true })
  } catch { return NextResponse.json({ error: 'Could not disconnect Yahoo. Try again.' }, { status: 503 }) }
}
