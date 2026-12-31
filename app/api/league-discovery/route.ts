import { NextRequest, NextResponse } from 'next/server'
import { sessionUser } from '../../../lib/server-session'
import { discoverSleeperLeagues } from '../../../lib/league-adapters/sleeper'
import { discoverYahooLeagues } from '../../../lib/league-adapters/yahoo'
import { YahooError, yahooAccess } from '../../../lib/yahoo-session'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  try {
    const user = await sessionUser(request)
    if (!user) return NextResponse.json({ error: 'Sign in to find your leagues.' }, { status: 401 })
    const provider = request.nextUrl.searchParams.get('provider')
    const season = Number(request.nextUrl.searchParams.get('season'))
    if (!Number.isInteger(season) || season < 2000 || season > new Date().getFullYear() + 1) {
      return NextResponse.json({ error: 'Choose a valid NFL season.' }, { status: 400 })
    }
    const headers = { 'Cache-Control': 'private, no-store' }
    if (provider === 'sleeper') {
      const username = (request.nextUrl.searchParams.get('username') || '').trim()
      if (!/^[a-zA-Z0-9_\-.]{1,80}$/.test(username)) return NextResponse.json({ error: 'Enter your Sleeper username.' }, { status: 400 })
      return NextResponse.json(await discoverSleeperLeagues(username, season), { headers })
    }
    if (provider === 'yahoo') {
      const connection = await yahooAccess(user.id, request.nextUrl.searchParams.get('connectionId'))
      return NextResponse.json({ leagues: await discoverYahooLeagues(connection.accessToken, season), connectionId: connection.connectionId }, { headers })
    }
    return NextResponse.json({ error: 'Automatic league discovery is available for Sleeper and connected Yahoo accounts.' }, { status: 400 })
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Could not find your leagues.' }, { status: error instanceof YahooError ? error.status : 502 })
  }
}
