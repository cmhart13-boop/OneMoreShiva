import { NextResponse } from 'next/server'
import { seasons, type Season } from '../../../lib/history-records'

type Match = {
  matchupPeriodId: number
  playoffTierType: string
  winner: string
  home?: { teamId: number }
  away?: { teamId: number }
}
type Team = {
  id: number
  name: string
  playoffSeed: number
  rankCalculatedFinal: number
  record: { overall: { wins: number; losses: number; ties: number; pointsFor: number; pointsAgainst: number } }
}
async function refresh(season: Season): Promise<Season> {
  const url = `https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/${season.year}/segments/0/leagues/${season.league}?view=mTeam&view=mSettings&view=mMatchupScore&view=mStatus`
  const res = await fetch(url, { next: { revalidate: 300 }, signal: AbortSignal.timeout(8000) })
  if (!res.ok) throw new Error('ESPN unavailable')
  const data = await res.json()
  if (
    String(data.id) !== season.league ||
    data.seasonId !== season.year ||
    data.teams?.length !== season.teams.length
  )
    throw new Error('ESPN season mismatch')
  const teams: Team[] = data.teams
  const bracket: Match[] = (data.schedule ?? []).filter(
    (g: Match) =>
      g.playoffTierType === 'WINNERS_BRACKET' &&
      g.home?.teamId &&
      g.away?.teamId &&
      ['HOME', 'AWAY'].includes(g.winner),
  )
  const final = bracket.slice().sort((a, b) => b.matchupPeriodId - a.matchupPeriodId)[0]
  const winner = final?.winner === 'HOME' ? final.home?.teamId : final?.away?.teamId
  const complete =
    bracket.length === season.playoffTeams - 1 &&
    teams.every((t) => t.rankCalculatedFinal > 0) &&
    teams.some((t) => t.id === winner && t.rankCalculatedFinal === 1)
  return {
    ...season,
    week: data.scoringPeriodId,
    source: 'ESPN live standings',
    complete,
    teams: season.teams.map((old) => {
      const team = teams.find((t) => t.id === old.id),
        r = team?.record?.overall
      if (!team || !r || ![r.wins, r.losses, r.ties, r.pointsFor, r.pointsAgainst].every(Number.isFinite))
        throw new Error('Incomplete standings')
      const games = bracket.filter((m) => m.home?.teamId === team.id || m.away?.teamId === team.id)
      const wins = games.filter((m) => (m.winner === 'HOME' ? m.home : m.away)?.teamId === team.id).length
      return {
        ...old,
        team: team.name.trim(),
        w: r.wins,
        l: r.losses,
        t: r.ties,
        pf: r.pointsFor,
        pa: r.pointsAgainst,
        finish: complete ? team.rankCalculatedFinal : 0,
        seed: team.playoffSeed,
        pw: wins,
        pl: games.length - wins,
      }
    }),
  }
}
export async function GET() {
  const latest = await Promise.all(
    seasons
      .filter((s) => !s.complete)
      .map(async (s) => {
        try {
          return await refresh(s)
        } catch {
          return { ...s, source: 'ESPN snapshot · Dec 8, 2026' }
        }
      }),
  )
  return NextResponse.json(
    { latest },
    { headers: { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=300' } },
  )
}
