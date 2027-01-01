import type { LeagueState, LeagueTeam, LeagueRosterRow } from '../types'
import { YahooError, yahooFetch } from '../yahoo-session'

// Yahoo JSON represents resources as arrays of one-property objects and collections
// as numbered objects. Keep this conversion at the provider boundary.
export function yahooObject(value: any): Record<string, any> {
  if (!value || typeof value !== 'object') return {}
  if (!Array.isArray(value)) return value
  return Object.assign({}, ...value.map(item => yahooObject(item)))
}

export function yahooResources(root: any, key: string): Record<string, any>[] {
  if (!root || typeof root !== 'object') return []
  const values: Record<string, any>[] = []
  for (const [name, value] of Object.entries(root)) {
    if (name === key) {
      // A named resource can itself be a list (e.g. roster_position or stat).
      if (Array.isArray(value) && value.every(item => item && typeof item === 'object' && !Array.isArray(item) &&
        (key === 'stat' || key === 'roster_position' || key === 'manager'))) values.push(...value.map(yahooObject))
      else values.push(yahooObject(value))
    } else if (value && typeof value === 'object') values.push(...yahooResources(value, key))
  }
  return values
}

const number = (value: any): number | null => value === null || value === undefined || value === '' || !Number.isFinite(Number(value)) ? null : Number(value)
const position = (value: any): string => ({ BN: 'BE', DEF: 'DST', 'W/R/T': 'FLEX', 'W/R': 'WRRB_FLEX', 'W/T': 'REC_FLEX', 'Q/W/R/T': 'SUPER_FLEX' }[String(value)] || String(value || ''))

function teamFromYahoo(team: Record<string, any>): LeagueTeam {
  const standing = yahooObject(team.team_standings)
  const outcomes = yahooObject(standing.outcome_totals)
  const managers = yahooResources(team.managers, 'manager')
  const logo = yahooResources(team.team_logos, 'team_logo')[0]?.url
  return {
    id: String(team.team_key || team.team_id), name: String(team.name || 'Yahoo team'),
    owners: managers.map(manager => String(manager.nickname || '')).filter(Boolean),
    providerOwnerIds: managers.map(manager => String(manager.guid || '')).filter(Boolean),
    logo: typeof logo === 'string' && logo.startsWith('https://') ? logo : undefined,
    wins: number(outcomes.wins), losses: number(outcomes.losses), ties: number(outcomes.ties),
    pointsFor: number(standing.points_for), standingRank: number(standing.rank),
  }
}

export function normalizeYahooLeague(metadata: any, rosters: any, scoreboard: any, requestedWeek?: number): LeagueState {
  const league = yahooResources(metadata, 'league')[0] || {}
  const settings = yahooObject(league.settings)
  const week = requestedWeek || number(league.current_week) || 1
  const teams = new Map<string, LeagueTeam>()
  for (const value of yahooResources(metadata, 'team')) {
    const team = teamFromYahoo(value)
    if (team.id !== 'undefined') teams.set(String(team.id), team)
  }
  const roster: LeagueRosterRow[] = []
  for (const value of yahooResources(rosters, 'team')) {
    const current = teamFromYahoo(value)
    const team = teams.get(String(current.id)) || current
    teams.set(String(team.id), team)
    for (const player of yahooResources(value.roster, 'player')) {
      const selected = yahooObject(player.selected_position)
      const eligible = player.eligible_positions
      const eligibleSlots = (Array.isArray(eligible) ? eligible : Object.values(eligible || {}))
        .flatMap((item: any) => typeof item === 'string' ? [position(item)] : item?.position ? [position(item.position)] : [])
      const name = yahooObject(player.name)
      roster.push({
        teamId: team.id, team: team.name, playerId: String(player.player_key || player.player_id),
        player: String(name.full || `${name.first || ''} ${name.last || ''}`.trim() || 'Yahoo player'),
        slotId: position(selected.position || player.display_position), slot: position(selected.position || player.display_position),
        position: position(player.primary_position || player.display_position), eligibleSlots,
        proTeamId: null, proTeam: String(player.editorial_team_abbr || '').toUpperCase(),
        injuryStatus: String(player.status || ''), percentOwned: number(yahooObject(player.percent_owned).value), percentStarted: null,
        // Roster metadata does not guarantee a week-scoped points resource.
        projectedPoints: null, scoredPoints: null,
      })
    }
  }
  const matchups: NonNullable<LeagueState['matchups']> = []
  for (const matchup of yahooResources(scoreboard, 'matchup')) {
    const sides = yahooResources(matchup.teams, 'team')
    if (sides.length !== 2) continue
    matchups.push({
      period: number(matchup.week) || week,
      homeTeamId: String(sides[0].team_key), awayTeamId: String(sides[1].team_key),
      homeScore: number(yahooObject(sides[0].team_points).total), awayScore: number(yahooObject(sides[1].team_points).total),
      homeProjected: number(yahooObject(sides[0].team_projected_points).total), awayProjected: number(yahooObject(sides[1].team_projected_points).total),
      tier: String(matchup.is_playoffs) === '1' ? String(matchup.is_consolation) === '1' ? 'CONSOLATION' : 'WINNERS_BRACKET' : undefined,
    })
  }
  const scoringSettings: Record<string, number> = {}
  for (const stat of yahooResources(settings.stat_modifiers, 'stat')) {
    const value = number(stat.value)
    if (value !== null) scoringSettings[String(stat.stat_id)] = value
  }
  // Yahoo NFL stat 11 is receptions. Keep the common reception key used by Shiva.
  if (scoringSettings['11'] != null) scoringSettings.rec = scoringSettings['11']
  const rosterSlots = yahooResources(settings.roster_positions, 'roster_position')
    .flatMap(slot => Array.from({ length: Math.min(40, Math.max(0, Number(slot.count) || 0)) }, () => position(slot.position)))
  return {
    league: {
      id: String(league.league_key || ''), provider: 'yahoo', name: String(league.name || 'Yahoo League'),
      season: number(league.season) || new Date().getFullYear(), scoringPeriod: week, matchupPeriod: week,
      rosterSlots, scoringSettings, playoffStart: number(settings.playoff_start_week) || null,
    }, teams: [...teams.values()], roster, matchups, freeAgents: [], playerPoolAvailable: false,
  }
}

export async function discoverYahooLeagues(accessToken: string, season: number) {
  const response = await yahooFetch(accessToken, `users;use_login=1/games;game_codes=nfl;seasons=${season}/leagues`)
  return yahooResources(response, 'league').filter(league => league.league_key).map(league => ({
    id: String(league.league_key), name: String(league.name || 'Yahoo League'), season: Number(league.season || season),
  }))
}

export async function importYahooLeague(accessToken: string, leagueId: string, season: number, requestedWeek?: number) {
  if (!/^\d+(?:\.l\.\d+)?$/.test(leagueId)) throw new YahooError('Choose a Yahoo league or enter its numeric league ID.', 400)
  let key = leagueId
  if (!key.includes('.l.')) {
    const games = await yahooFetch(accessToken, `games;game_codes=nfl;seasons=${season}`)
    const game = yahooResources(games, 'game')[0]?.game_key
    if (!game) throw new YahooError('Yahoo does not have an NFL game for this season.', 404)
    key = `${game}.l.${leagueId}`
  }
  const metadata = await yahooFetch(accessToken, `league/${key};out=settings,standings`)
  const league = yahooResources(metadata, 'league')[0]
  if (!league?.league_key) throw new YahooError('Yahoo did not return a league.')
  const week = requestedWeek || number(league.current_week) || 1
  const [rosters, scoreboard] = await Promise.all([
    yahooFetch(accessToken, `league/${key}/teams/roster;week=${week}`),
    yahooFetch(accessToken, `league/${key}/scoreboard;week=${week}`),
  ])
  return normalizeYahooLeague(metadata, rosters, scoreboard, week)
}
