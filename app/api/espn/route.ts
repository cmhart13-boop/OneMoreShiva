import { NextRequest, NextResponse } from 'next/server'
import { normalizeEspnLeague } from '../../../lib/league-adapters/espn'

import { importEspnLeague } from '../../../lib/league-adapters/espn'

export async function POST(request: NextRequest) {
  try {
    const input = await request.json()
    const leagueId = String(input.leagueId || '').trim()
    const season = Number(input.season || 2026)
    if (!/^\d+$/.test(leagueId) || !Number.isInteger(season)) {
      return NextResponse.json({ error: 'Enter a numeric ESPN league ID and season.' }, { status: 400 })
    }
    return NextResponse.json(await importEspnLeague(leagueId, season, input.swid, input.espnS2))
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'ESPN connection failed.' }, { status: 502 })
  }
}
