import type { LeagueMatchup, LeagueState } from '../lib/types'
import type { LeagueRosterRow } from '../lib/types'
import type { RosterGame } from './TeamRoster'
import { nflAbbreviation } from '../lib/game-weather'
import { slotLabel } from '../lib/starter-order'

// Keep the same projection-based estimate on Home and Matchup. Never turn
// missing projections into a 50/50 prediction.
export function winProbability(first?: number | null, second?: number | null) {
  if (first == null || second == null || !Number.isFinite(first) || !Number.isFinite(second)) return null
  return Math.round(100 / (1 + Math.exp(-(first - second) / 18)))
}

export function lineupPosition(slot: string) {
  const label = slotLabel(slot)
  return label === "D" ? "D/ST" : label
}

export function offensiveDrive(row: LeagueRosterRow, game: RosterGame | undefined, team: string) {
  if (game?.state !== 'in' || game.completed || !team || nflAbbreviation(game.possession ?? '') !== team) return
  if (!['QB', 'RB', 'WR', 'TE', 'K'].includes((row.position || row.slot).toUpperCase())) return
  if (['OUT','IR','INACTIVE','SUSPENSION','SUSPENDED','DOUBTFUL'].includes((row.injuryStatus || '').toUpperCase())) return
  return game.redZone ? 'red-zone' : 'possession'
}

export function liveProjection(row: LeagueRosterRow, game?: RosterGame) {
  if (game?.state !== 'in' || game.completed || game.period == null || game.period < 1 || game.period > 4
    || game.clockSeconds == null || !Number.isFinite(game.clockSeconds)
    || row.scoredPoints == null || row.projectedPoints == null) return null
  const remaining = ((4 - game.period) * 900 + Math.max(0, Math.min(900, game.clockSeconds))) / 3600
  return row.scoredPoints + row.projectedPoints * remaining
}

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
