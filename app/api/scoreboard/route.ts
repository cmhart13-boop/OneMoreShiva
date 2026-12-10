import { NextRequest, NextResponse } from 'next/server'
import { fetchNflScoreboard } from '../../../lib/nfl-scoreboard'

import { fieldPosition } from '../../../lib/field-position'

export const revalidate = 15

export async function GET(request: NextRequest) {
  try {
    const weekParam = Number(request.nextUrl.searchParams.get('week') || 0)
    const week = Number.isFinite(weekParam) && weekParam > 0 ? weekParam : 0
    const season = Number(request.nextUrl.searchParams.get('season'))
    const data = await fetchNflScoreboard(week, season, revalidate)
    const games = (data.events || []).map((event: any) => {
      const competition = event.competitions?.[0] || {}
      const competitors = competition.competitors || []
      const status = event.status || competition.status || {}
      const statusType = status.type || {}
      const possessionId = competition.situation?.possession
      const offense = statusType.state === 'in' && !/halftime|delay|suspend/i.test(String(statusType.name))
        && possessionId != null
        ? competitors.find((item: any) => String(item.team?.id ?? item.id) === String(possessionId))
        : undefined
      const situation = competition.situation || {}
      const spot = typeof situation.possessionText === 'string' ? situation.possessionText : ''
      const downDistance = String(situation.downDistanceText || situation.shortDownDistanceText || '')
      const side = (designation: string) => competitors.find((c: any) => c.homeAway === designation)?.team?.abbreviation
      return {
        id: String(event.id || ''),
        name: String(event.name || event.shortName || ''),
        date: String(event.date || ''),
        status: String(statusType.shortDetail || statusType.description || statusType.name || ''),
        detail: String(statusType.detail || ''),
        state: String(statusType.state || ''),
        period: typeof status.period === 'number' ? status.period : null,
        clockSeconds: typeof status.clock === 'number' ? status.clock : null,
        clockText: String(status.displayClock || ''),
        clockRunning: status.clockRunning === true || situation.isClockRunning === true,
        downDistance: offense ? downDistance : '',
        spot: offense ? spot : '',
        fieldPosition: offense ? fieldPosition(spot, downDistance, side('away'), side('home')) : null,
        possession: offense?.team?.abbreviation ?? null,
        redZone: Boolean(offense && competition.situation?.isRedZone === true),
        completed: Boolean(statusType.completed),
        teams: competitors.map((item: any) => ({
          abbreviation: String(item.team?.abbreviation || ''),
          logo: String(item.team?.logo || ''),
          displayName: String(item.team?.displayName || item.team?.shortDisplayName || ''),
          homeAway: String(item.homeAway || ''),
          score: String(item.score ?? ''),
        })),
      }
    })
    const calendar = data.leagues?.[0]?.calendar
    const regular = Array.isArray(calendar) ? calendar.find(period => Number(period.value) === 2) : null
    const weeks = (regular?.entries ?? []).map((entry: { value: string; startDate: string; endDate: string }) => ({
      week: Number(entry.value), start: Date.parse(entry.startDate), end: Date.parse(entry.endDate) + 60000,
    }))
    return NextResponse.json({ games, season: data.season?.year, week: week || data.week?.number || null, weeks })
  } catch (error) {
    return NextResponse.json({ games: [], error: error instanceof Error ? error.message : 'Scoreboard unavailable.' }, { status: 502 })
  }
}
