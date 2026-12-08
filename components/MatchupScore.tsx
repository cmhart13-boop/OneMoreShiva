import type { LeagueMatchup, LeagueState } from '../lib/types'

export const formatPoints = (value?: number | null) =>
  typeof value === 'number' && Number.isFinite(value) ? value.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 2 }) : '—'

export function currentMatchups(league: LeagueState, period = league.league.matchupPeriod ?? league.league.scoringPeriod) {
  return league.matchups?.filter(match => match.period === period) ?? []
}

export function currentMatchup(league: LeagueState, teamId: string | number, period?: number | null) {
  const match = currentMatchups(league, period).find(item =>
    [item.homeTeamId, item.awayTeamId].some(id => String(id) === String(teamId)))
  return match ? matchupSides(league, match, teamId) : null
}

export function matchupSides(league: LeagueState, match: LeagueMatchup, preferredTeam?: string | number | null) {
  const home = { id: match.homeTeamId, score: match.homeScore, projection: match.homeProjected }
  const away = { id: match.awayTeamId, score: match.awayScore, projection: match.awayProjected }
  const sides = String(away.id) === String(preferredTeam) ? [away, home] : [home, away]
  return sides.map(side => {
    const team = league.teams.find(team => String(team.id) === String(side.id))
    return { ...side, name: team?.name || 'Opponent', logo: team?.logo }
  })
}

export default function MatchupScore({ sides }: {
  sides: ReadonlyArray<{ name: string; score?: number | null; projection?: number | null }>
}) {
  return <div className="shiva-match-score">
    {sides.map((side, index) => <div key={index} className="shiva-score-side">
      <span className="shiva-team-mark" aria-hidden="true">{side.name.split(/\s+/).slice(0, 2).map(word => word[0]).join('')}</span>
      <strong className="shiva-score-value">{formatPoints(side.score)}</strong>
      <b>{side.name}</b>
      <small>{side.projection == null ? 'Projection unavailable' : `${formatPoints(side.projection)} projected`}</small>
    </div>)}
  </div>
}
