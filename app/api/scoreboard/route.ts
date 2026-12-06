import { NextRequest, NextResponse } from 'next/server'
import { fetchNflScoreboard } from '../../../lib/nfl-scoreboard'

export const revalidate = 180

export async function GET(request: NextRequest) {
  try {
    const weekParam = Number(request.nextUrl.searchParams.get('week') || 0)
    const week = Number.isFinite(weekParam) && weekParam > 0 ? weekParam : 0
    const season = Number(request.nextUrl.searchParams.get('season'))
    const data = await fetchNflScoreboard(week, season)
    const games = (data.events || []).map((event: any) => {
      const competition = event.competitions?.[0] || {}
      const competitors = competition.competitors || []
      const statusType = event.status?.type || competition.status?.type || {}
      return {
        id: String(event.id || ''),
        name: String(event.name || event.shortName || ''),
        date: String(event.date || ''),
        status: String(statusType.shortDetail || statusType.description || statusType.name || ''),
        detail: String(statusType.detail || ''),
        completed: Boolean(statusType.completed),
        teams: competitors.map((item: any) => ({
          abbreviation: String(item.team?.abbreviation || ''),
          displayName: String(item.team?.displayName || item.team?.shortDisplayName || ''),
          homeAway: String(item.homeAway || ''),
          score: String(item.score ?? ''),
        })),
      }
    })
    return NextResponse.json({ games, week:week || data.week?.number || null })
  } catch (error) {
    return NextResponse.json({ games: [], error: error instanceof Error ? error.message : 'Scoreboard unavailable.' }, { status: 502 })
  }
}
