import type { LeagueState } from '../lib/types'

export const formatPoints = (value?: number | null) =>
  typeof value === 'number' && Number.isFinite(value) ? value.toFixed(1) : '—'

export function currentMatchup(league: LeagueState, teamId: string | number) {
  const period = league.league.matchupPeriod ?? league.league.scoringPeriod
  const match = league.matchups?.find(item => item.period === period
    && [item.homeTeamId, item.awayTeamId].some(id => String(id) === String(teamId)))
  if (!match) return null

  const home = { id: match.homeTeamId, score: match.homeScore, projection: match.homeProjected }
  const away = { id: match.awayTeamId, score: match.awayScore, projection: match.awayProjected }
  const sides = String(home.id) === String(teamId) ? [home, away] : [away, home]
  return sides.map(side => ({
    ...side,
    name: league.teams.find(team => String(team.id) === String(side.id))?.name || 'Opponent',
  }))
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
