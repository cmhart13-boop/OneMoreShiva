import { currentMatchup, winProbability } from '../components/MatchupScore'
import { nflAbbreviation } from './game-weather'
import { espnTeam } from './espnPlayers'
import { homeScoringWeek, matchupPeriodForWeek, type HomePeriod } from './matchup-week'
import { slotLabel } from './starter-order'
import type { LeagueRosterRow, LeagueState, SavedLeague } from './types'

/** The subset of /api/scoreboard used by the overview. Never infer completion from a kickoff time. */
export type HomeGame = {
  id?: string
  date?: string
  status?: string
  state?: string
  completed?: boolean
  teams?: ReadonlyArray<{ abbreviation: string }>
}

export type HomeScoreboard = {
  season?: number | null
  week?: number | null
  games: ReadonlyArray<HomeGame>
  /** Only supplied when a source explicitly identifies byes for this scoring week. */
  byeTeams?: ReadonlyArray<string>
  loading?: boolean
  error?: string
}

export type HomeDataState = {
  state: 'loading' | 'fresh' | 'stale' | 'unavailable' | 'unknown'
  label: string
  updatedAt: string | null
  ageMs: number | null
}

export function homeDataState(saved: SavedLeague | null | undefined, options: {
  loading?: boolean
  now?: number
  staleAfterMs?: number
} = {}): HomeDataState {
  const now = options.now ?? Date.now()
  const timestamp = Date.parse(saved?.league_data?.syncedAt ?? '')
  const validTime = Number.isFinite(timestamp) && timestamp <= now + 60_000
  const updatedAt = validTime ? new Date(timestamp).toISOString() : null
  const ageMs = validTime ? Math.max(0, now - timestamp) : null
  const metadata = { updatedAt, ageMs }
  if (options.loading) return { ...metadata, state: 'loading', label: saved?.league_data ? 'Refreshing saved data' : 'Loading your league' }
  if (!saved?.league_data) return { ...metadata, state: 'unavailable', label: 'League data unavailable' }
  if (saved.syncError) return { ...metadata, state: 'stale', label: 'Showing last saved data' }
  if (ageMs === null) return { ...metadata, state: 'unknown', label: 'Update time unavailable' }
  const minutes = Math.floor(ageMs / 60_000)
  const elapsed = minutes < 1 ? 'just now' : minutes < 60 ? `${minutes}m ago`
    : minutes < 1440 ? `${Math.floor(minutes / 60)}h ago` : `${Math.floor(minutes / 1440)}d ago`
  return { ...metadata, state: ageMs > (options.staleAfterMs ?? 5 * 60_000) ? 'stale' : 'fresh', label: `Updated ${elapsed}` }
}

const reserveSlots = new Set(['BE', 'BN', 'BENCH', 'IR', 'IR+', 'IL', 'IL+', 'RES', 'RESERVE', 'TAXI', 'NA', 'PUP', 'NFI', 'INJURED_RESERVE', 'INJURED RESERVE'])
const knownStarterSlots = new Set(['QB', 'TQB', 'RB', 'WR', 'TE', 'RB/WR', 'WR/TE', 'W/R', 'W/T', 'W/R/T', 'FLEX', 'OP', 'SFLEX', 'DT', 'DE', 'LB', 'DL', 'CB', 'S', 'DB', 'DP', 'IDP', 'D', 'K', 'P', 'HC'])
const normalizedSlot = (slot: string) => slotLabel(String(slot ?? '').trim())
const isReserve = (slot: string) => reserveSlots.has(normalizedSlot(slot))
const validPlayer = (row: LeagueRosterRow) => !!String(row.playerId ?? '').trim()
  && String(row.playerId) !== '0' && !!String(row.player ?? '').trim()

export function isHomeStarter(row: LeagueRosterRow, rosterSlots: ReadonlyArray<string> = []) {
  const slot = normalizedSlot(row.slot)
  if (!slot || isReserve(slot) || !validPlayer(row)) return false
  const configured = rosterSlots.filter(value => !isReserve(value)).map(normalizedSlot)
  return configured.length ? configured.includes(slot) : knownStarterSlots.has(slot)
}

function selectedTeam(saved: SavedLeague | null | undefined) {
  if (saved?.team_id == null || String(saved.team_id).trim() === '') return undefined
  return saved.league_data?.teams.find(team => String(team.id) === String(saved.team_id))
}

function validStarters(league: LeagueState, teamId: string | number) {
  const expected = league.league.rosterSlots.filter(slot => !isReserve(slot)).map(normalizedSlot)
  const roster = league.roster.filter(row => String(row.teamId) === String(teamId))
  const starters = roster.filter(row => isHomeStarter(row, league.league.rosterSlots))
  const counts = (slots: string[]) => slots.reduce((result, slot) => result.set(slot, (result.get(slot) ?? 0) + 1), new Map<string, number>())
  const expectedCounts = counts(expected)
  const actualCounts = counts(starters.map(row => normalizedSlot(row.slot)))
  const invalidStarter = roster.some(row => !isReserve(row.slot) && !isHomeStarter(row, league.league.rosterSlots))
  const complete = expected.length > 0 && !invalidStarter && starters.length === expected.length
    && new Set(starters.map(row => String(row.playerId))).size === starters.length
    && [...expectedCounts].every(([slot, count]) => actualCounts.get(slot) === count)
  return { starters, complete }
}

type Injury = { status: HomeInjuryIssue['status']; statusLabel: string; priority: 0 | 1 | 2; severity: HomeInjuryIssue['severity'] }
function injury(value: string): Injury | null {
  const status = String(value ?? '').trim().toUpperCase().replace(/[ -]+/g, '_')
  if (['O', 'OUT'].includes(status)) return { status: 'OUT', statusLabel: 'Out', priority: 0, severity: 'urgent' }
  if (['IR', 'INJURED_RESERVE', 'INJURY_RESERVE', 'IR_R', 'IR_DFR'].includes(status)) return { status: 'IR', statusLabel: 'Injured reserve', priority: 0, severity: 'urgent' }
  if (['SUSP', 'SUS', 'SUSPENSION', 'SUSPENDED'].includes(status)) return { status: 'SUSP', statusLabel: 'Suspended', priority: 0, severity: 'urgent' }
  if (['INACTIVE', 'INACT'].includes(status)) return { status: 'INACTIVE', statusLabel: 'Inactive', priority: 0, severity: 'urgent' }
  if (['PUP', 'NFI', 'PHYSICALLY_UNABLE_TO_PERFORM'].includes(status)) return { status: 'PUP', statusLabel: 'Unavailable', priority: 0, severity: 'urgent' }
  if (['D', 'DOUBTFUL'].includes(status)) return { status: 'D', statusLabel: 'Doubtful', priority: 1, severity: 'high' }
  if (['Q', 'QUESTIONABLE'].includes(status)) return { status: 'Q', statusLabel: 'Questionable', priority: 2, severity: 'watch' }
  return null
}

export type HomeInjuryIssue = {
  id: string
  savedId: string
  teamId: string | number
  leagueName: string
  teamName: string
  playerId: string
  player: string
  row: LeagueRosterRow
  status: 'OUT' | 'IR' | 'SUSP' | 'INACTIVE' | 'PUP' | 'D' | 'Q'
  statusLabel: string
  severity: 'urgent' | 'high' | 'watch'
  priority: 0 | 1 | 2
  week: number | null
  dataState: HomeDataState
}

/** Preserve one actionable issue per player/league; a repeated player can affect several lineups. */
export function starterInjuryIssues(leagues: ReadonlyArray<SavedLeague>, period?: HomePeriod): HomeInjuryIssue[] {
  const issues: HomeInjuryIssue[] = []
  for (const saved of leagues) {
    const league = saved.league_data
    const team = selectedTeam(saved)
    if (!league || !team) continue
    const week = period ? homeScoringWeek(league, period) : league.league.scoringPeriod
    // Current roster designations do not establish a historical or future week's starters.
    if (week == null || week !== league.league.scoringPeriod || (period?.season != null && period.season !== league.league.season)) continue
    const seen = new Set<string>()
    for (const row of league.roster) {
      if (String(row.teamId) !== String(team.id) || !isHomeStarter(row, league.league.rosterSlots)) continue
      const designation = injury(row.injuryStatus)
      if (!designation || seen.has(String(row.playerId))) continue
      seen.add(String(row.playerId))
      issues.push({
        id: `${saved.id}:${team.id}:${row.playerId}`, savedId: saved.id, teamId: team.id,
        leagueName: saved.nickname || league.league.name, teamName: team.name,
        playerId: String(row.playerId), player: row.player, row, ...designation,
        week, dataState: homeDataState(saved),
      })
    }
  }
  return issues.sort((a, b) => a.priority - b.priority || a.player.localeCompare(b.player) || a.leagueName.localeCompare(b.leagueName))
}

type GameState = 'pre' | 'in' | 'post'
function gameState(game: HomeGame): GameState | null {
  if (/cancel|postpon|abandon|suspend/i.test(game.status ?? '')) return null
  if (game.completed === true || game.state === 'post') return 'post'
  return game.state === 'pre' || game.state === 'in' ? game.state : null
}

function starterCoverage(league: LeagueState, teamId: string | number, board: HomeScoreboard) {
  const { starters, complete } = validStarters(league, teamId)
  if (!complete) return { complete: false, states: [] as GameState[], remaining: null }
  const gamesByTeam = new Map<string, HomeGame[]>()
  for (const game of board.games) for (const side of game.teams ?? []) {
    const team = nflAbbreviation(side.abbreviation)
    if (team) gamesByTeam.set(team, [...(gamesByTeam.get(team) ?? []), game])
  }
  const byes = new Set((board.byeTeams ?? []).map(nflAbbreviation))
  const states: GameState[] = []
  let remaining = 0
  for (const row of starters) {
    const team = nflAbbreviation(row.proTeam || espnTeam(row.proTeamId) || '')
    const games = gamesByTeam.get(team) ?? []
    // A missing game is not evidence of a bye. Conflicting schedule entries are also unknown.
    if (!team || games.length > 1 || (games.length && byes.has(team))) return { complete: false, states: [], remaining: null }
    if (!games.length && byes.has(team)) continue
    const state = games.length === 1 ? gameState(games[0]) : null
    if (!state) return { complete: false, states: [], remaining: null }
    states.push(state)
    if (state !== 'post' && injury(row.injuryStatus)?.priority !== 0) remaining++
  }
  return { complete: true, states, remaining }
}

export type HomeProjectionEstimate = { percent: number; label: 'Projection-based estimate' }
export function homeProjectionEstimate(you?: number | null, opponent?: number | null): HomeProjectionEstimate | null {
  if (you == null || opponent == null || !Number.isFinite(you) || !Number.isFinite(opponent)
    || you < 0 || opponent < 0 || you + opponent <= 0) return null
  const percent = winProbability(you, opponent)
  return percent == null ? null : { percent, label: 'Projection-based estimate' }
}

export type HomeMatchupContext = {
  league: LeagueState | null
  team: LeagueState['teams'][number] | undefined
  week: number | null
  matchupPeriod: number | null
  weeks: number[]
  periodLabel: string
  sides: ReturnType<typeof currentMatchup>
  status: 'upcoming' | 'live' | 'final' | 'unknown'
  statusLabel: string
  remaining: { you: number | null; opponent: number | null }
  remainingLabel: 'Players left this week'
  estimate: HomeProjectionEstimate | null
  needsTeamSelection: boolean
  rosterMatchesWeek: boolean
  dataState: HomeDataState
}

export function homeMatchupContext(saved: SavedLeague | null | undefined, period: HomePeriod, scoreboard?: HomeScoreboard): HomeMatchupContext {
  const league = saved?.league_data ?? null
  const team = selectedTeam(saved)
  const week = homeScoringWeek(league, period) ?? null
  const matchupPeriod = league ? matchupPeriodForWeek(league, week) ?? null : null
  const mappedWeeks = league?.league.matchupPeriods?.[String(matchupPeriod)]
  const configuredWeeks = [...new Set((Array.isArray(mappedWeeks) ? mappedWeeks : [])
    .filter(value => Number.isInteger(value) && value > 0))].sort((a, b) => a - b)
  const knownRange = week != null && configuredWeeks.includes(week)
  const weeks = knownRange ? configuredWeeks : week != null ? [week] : []
  const contiguous = weeks.every((value, index) => index === 0 || value === weeks[index - 1] + 1)
  const periodLabel = weeks.length > 1
    ? `Weeks ${contiguous ? `${weeks[0]}–${weeks[weeks.length - 1]}` : weeks.join(', ')} · Week ${weeks.indexOf(week!) + 1} of ${weeks.length}`
    : week != null ? `Week ${week}` : 'Scoring period unavailable'
  const sides = league && team && matchupPeriod != null ? currentMatchup(league, team.id, matchupPeriod) : null
  const dataState = homeDataState(saved)
  const rosterMatchesWeek = !!league && week != null && league.league.scoringPeriod === week
  const result: HomeMatchupContext = {
    league, team, week, matchupPeriod, weeks, periodLabel, sides,
    status: 'unknown', statusLabel: scoreboard?.loading ? 'Checking status' : 'Status unavailable',
    remaining: { you: null, opponent: null }, remainingLabel: 'Players left this week',
    estimate: null, needsTeamSelection: !!league && !team, rosterMatchesWeek, dataState,
  }
  const validSides = sides?.length === 2 && sides.every(side => league?.teams.some(item => String(item.id) === String(side.id)))
  if (!league || !team || !validSides) return result
  if (dataState.state !== 'stale') result.estimate = homeProjectionEstimate(sides![0].projection, sides![1].projection)
  // The week/year envelope is essential: a different week's games cannot explain these lineups.
  if (!scoreboard || scoreboard.loading || scoreboard.error || !rosterMatchesWeek
    || scoreboard.week !== week || scoreboard.season !== league.league.season) return result
  const you = starterCoverage(league, sides![0].id, scoreboard)
  const opponent = starterCoverage(league, sides![1].id, scoreboard)
  result.remaining = { you: you.remaining, opponent: opponent.remaining }
  if (!you.complete || !opponent.complete) return result
  const states = [...you.states, ...opponent.states]
  if (!states.length) return result
  const allFinal = states.every(state => state === 'post')
  const firstWeek = !knownRange || weeks[0] === week
  const lastWeek = knownRange && weeks[weeks.length - 1] === week
  // Sleeper/Yahoo adapters supply week-scoped matchups. ESPN may supply multiweek totals,
  // so require its explicit period range before declaring the entire matchup final.
  const canFinalize = lastWeek || (!knownRange && league.league.provider !== 'espn' && matchupPeriod === week)
  if (allFinal && canFinalize) {
    result.status = 'final'
    result.statusLabel = 'Final'
    result.estimate = null
  } else if (states.some(state => state === 'in') || (!allFinal && states.some(state => state === 'post'))
    || (allFinal && knownRange && !lastWeek)) {
    result.status = 'live'
    result.statusLabel = states.some(state => state === 'in') ? 'Live' : 'In progress'
  } else if (states.every(state => state === 'pre') && firstWeek) {
    result.status = 'upcoming'
    result.statusLabel = 'Upcoming'
  }
  return result
}
