import { NextRequest, NextResponse } from 'next/server'
import { importEspnLeague } from '../../../lib/league-adapters/espn'
import { importSleeperLeague } from '../../../lib/league-adapters/sleeper'

export async function POST(request: NextRequest) {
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
