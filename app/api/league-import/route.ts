import { NextRequest, NextResponse } from 'next/server'
import { importEspnLeague } from '../../../lib/league-adapters/espn'
import { sessionUser } from '../../../lib/server-session'
import { importSleeperLeague } from '../../../lib/league-adapters/sleeper'
import { importYahooLeague } from '../../../lib/league-adapters/yahoo'
import { YahooError, yahooAccess } from '../../../lib/yahoo-session'

export async function POST(request: NextRequest) {
  let user: Awaited<ReturnType<typeof sessionUser>>
  try {
    user = await sessionUser(request)
    if (!user) return NextResponse.json({ error: 'Sign in to add a league.' }, { status: 401 })
  } catch {
    return NextResponse.json({ error: 'Account service temporarily unavailable.' }, { status: 503 })
  }
  try {
    const body = await request.json().catch(() => ({}))
    const provider = String(body.provider || 'espn').toLowerCase()
    const leagueId = String(body.leagueId || '').trim()
    if (!leagueId) return NextResponse.json({ error:'League ID is required.' }, { status:400 })
    if (provider === 'espn') {
      const season = Number(body.season || 2026)
      if (!/^\d+$/.test(leagueId) || !Number.isInteger(season)) {
        return NextResponse.json({ error: 'Enter a numeric ESPN league ID and season.' }, { status: 400 })
      }
      return NextResponse.json(await importEspnLeague(leagueId, season, body.swid, body.espnS2))
    }
    if (provider === 'sleeper') return NextResponse.json(await importSleeperLeague(leagueId))
    if (provider === 'yahoo') {
      const season = Number(body.season || new Date().getFullYear())
      if (!Number.isInteger(season) || season < 2000 || season > new Date().getFullYear() + 1) return NextResponse.json({ error:'Choose a valid NFL season.' }, { status:400 })
      const connection = await yahooAccess(user.id, typeof body.connectionId === 'string' ? body.connectionId : undefined)
      return NextResponse.json(await importYahooLeague(connection.accessToken, leagueId, season))
    }
    return NextResponse.json({ error:'Choose ESPN, Sleeper or Yahoo.' }, { status:400 })
  } catch (error) {
    return NextResponse.json({ error:error instanceof Error ? error.message : 'League import failed.' }, { status:error instanceof YahooError ? error.status : 502 })
  }
}
