import { NextRequest, NextResponse } from 'next/server'
import { importEspnLeague } from '../../../lib/league-adapters/espn'
import { sessionUser } from '../../../lib/server-session'
import { importSleeperLeague } from '../../../lib/league-adapters/sleeper'

export async function POST(request: NextRequest) {
  try {
    if (!await sessionUser(request)) return NextResponse.json({ error: 'Sign in to add a league.' }, { status: 401 })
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
    return NextResponse.json({ error:'Choose ESPN or Sleeper.' }, { status:400 })
  } catch (error) {
    return NextResponse.json({ error:error instanceof Error ? error.message : 'League import failed.' }, { status:502 })
  }
}
