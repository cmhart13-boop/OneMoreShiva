import type { LeagueState } from '../types'
import { unstable_cache } from 'next/cache'

type SleeperBundle = { league:any; users:any[]; rosters:any[]; players:Record<string, any>; matchups?:any[] }

type CompactPlayer = [string, string, string[], string, string, string, boolean]
// The upstream player map is larger than Next's 2 MB cache-entry limit. Cache
// only the fields Shiva consumes (about 0.7 MB), once per day across leagues.
const compactPlayers = unstable_cache(async (): Promise<Record<string, CompactPlayer>> => {
  const response = await fetch('https://api.sleeper.app/v1/players/nfl', { cache:'no-store', signal:AbortSignal.timeout(15000) })
  if (!response.ok) throw new Error('Sleeper player information is temporarily unavailable.')
  const players = await response.json()
  return Object.fromEntries(Object.entries(players as Record<string, any>).map(([id, player]) => [id, [
    String(player.full_name || [player.first_name, player.last_name].filter(Boolean).join(' ')),
    String(player.position || ''), Array.isArray(player.fantasy_positions) ? player.fantasy_positions.map(String) : [],
    String(player.team || ''), String(player.injury_status || ''), String(player.espn_id || ''), player.active !== false,
  ] as CompactPlayer]))
}, ['shiva-sleeper-compact-players-v1'], { revalidate:86400 })

async function sleeperPlayers() {
  const compact = await compactPlayers()
  return Object.fromEntries(Object.entries(compact).map(([id, [full_name, position, fantasy_positions, team, injury_status, espn_id, active]]) => [id,
    { full_name, position, fantasy_positions, team, injury_status, espn_id, active },
  ]))
}

const FLEX_ELIGIBILITY: Record<string, string[]> = {
  FLEX:['RB','WR','TE'], SUPER_FLEX:['QB','RB','WR','TE'], REC_FLEX:['WR','TE'], WRRB_FLEX:['RB','WR'],
}

export function normalizeSleeperLeague({ league, users, rosters, players, matchups = [] }: SleeperBundle): LeagueState {
  const userMap = new Map(users.map((user) => [String(user.user_id), user]))
  const teams: LeagueState['teams'] = []
  const rosterRows: LeagueState['roster'] = []
  const normalizeSlot = (value: unknown) => value === 'DEF' ? 'DST' : value === 'BN' ? 'BE' : String(value || '')
  const rosterSlots = Array.isArray(league.roster_positions) ? league.roster_positions.map(normalizeSlot) : []
  for (const roster of rosters) {
    const teamId = String(roster.roster_id)
    const owner = userMap.get(String(roster.owner_id))
    const name = String(owner?.metadata?.team_name || owner?.display_name || `Team ${teamId}`)
    teams.push({ id:teamId, name, owners:owner?.display_name ? [String(owner.display_name)] : [],
      providerOwnerIds:[roster.owner_id, ...(roster.co_owners || [])].filter(Boolean).map(String),
      wins:roster.settings?.wins ?? null, losses:roster.settings?.losses ?? null, ties:roster.settings?.ties ?? null,
      pointsFor:roster.settings?.fpts != null ? Number(roster.settings.fpts) + Number(roster.settings.fpts_decimal || 0) / 100 : null })
    const starters: string[] = Array.isArray(roster.starters) ? roster.starters.map(String) : []
    const allPlayers: string[] = Array.isArray(roster.players) ? roster.players.map(String) : []
    for (const playerId of allPlayers) {
      if (!playerId || playerId === '0') continue
      const player = players[playerId] || {}
      const starterIndex = starters.indexOf(playerId)
      const slot = starterIndex >= 0 ? String(rosterSlots[starterIndex] || player.position || 'START')
        : (roster.reserve || []).map(String).includes(playerId) ? 'IR' : (roster.taxi || []).map(String).includes(playerId) ? 'TAXI' : 'BE'
      const positions = (player.fantasy_positions || [player.position]).filter(Boolean).map(normalizeSlot)
      const eligibleSlots = Array.from(new Set([...positions, ...Object.entries(FLEX_ELIGIBILITY).filter(([, allowed]) => positions.some((pos) => allowed.includes(pos))).map(([flex]) => flex)]))
      rosterRows.push({
        teamId, team:name, playerId, player:String(player.full_name || `${player.first_name || ''} ${player.last_name || ''}`.trim() || `Player ${playerId}`),
        slotId:slot, slot, proTeamId:null, proTeam:String(player.team || ''), position:normalizeSlot(player.position || positions[0]), eligibleSlots,
        injuryStatus:String(player.injury_status || ''), percentOwned:null, percentStarted:null,
        scoredPoints:matchups.find(row => String(row.roster_id) === teamId)?.players_points?.[playerId] ?? null,
      })
    }
  }
  const matchupGroups = new Map<string, any[]>()
  for (const row of matchups) {
    if (row?.matchup_id === null || row?.matchup_id === undefined) continue
    const key = String(row.matchup_id)
    matchupGroups.set(key, [...(matchupGroups.get(key) || []), row])
  }
  const normalizedMatchups: LeagueState['matchups'] = [...matchupGroups.values()].flatMap((rows) => rows.length < 2 ? [] : [{
    period:Number(league.settings?.leg || 0), homeTeamId:String(rows[0].roster_id), awayTeamId:String(rows[1].roster_id),
    homeScore:Number.isFinite(Number(rows[0].custom_points ?? rows[0].points)) ? Number(rows[0].custom_points ?? rows[0].points) : null,
    awayScore:Number.isFinite(Number(rows[1].custom_points ?? rows[1].points)) ? Number(rows[1].custom_points ?? rows[1].points) : null,
    homeProjected:null, awayProjected:null,
  }])
  return {
    league:{
      id:String(league.league_id || ''), provider:'sleeper', season:Number(league.season || new Date().getFullYear()),
      name:String(league.name || 'Sleeper League'), scoringPeriod:Number(league.settings?.leg || 0) || null,
      matchupPeriod:Number(league.settings?.leg || 0) || null, rosterSlots,
      playoffStart:Number(league.settings?.playoff_week_start || 0) || null,
      scoringSettings:Object.fromEntries(Object.entries(league.scoring_settings || {}).map(([key, value]) => [key, Number(value) || 0])),
    },
    teams, roster:rosterRows, freeAgents:[], matchups:normalizedMatchups,
  }
}

export async function importSleeperLeague(leagueId: string, requestedWeek?: number): Promise<LeagueState> {
  if (!/^\d+$/.test(leagueId)) throw new Error('Enter a numeric Sleeper league ID.')
  const base = 'https://api.sleeper.app/v1'
  const get = async (path: string) => {
    const response = await fetch(`${base}${path}`, { next:{ revalidate:60 }, signal:AbortSignal.timeout(10000) })
    if (!response.ok) throw new Error(`Sleeper returned ${response.status}. Check the league ID.`)
    return response.json()
  }
  const [league, users, rosters] = await Promise.all([get(`/league/${encodeURIComponent(leagueId)}`), get(`/league/${encodeURIComponent(leagueId)}/users`), get(`/league/${encodeURIComponent(leagueId)}/rosters`)])
  if (!league?.league_id) throw new Error('Sleeper league not found. Check the league ID.')
  const week = requestedWeek ?? Number(league.settings?.leg || 1)
  const [allPlayers, matchups] = await Promise.all([
    sleeperPlayers(),
    get(`/league/${encodeURIComponent(leagueId)}/matchups/${week}`),
  ])
  if (requestedWeek) {
    const weekly = (matchups as any[]).map(row => ({
      ...rosters.find((roster: any) => roster.roster_id === row.roster_id),
      roster_id: row.roster_id, players: row.players ?? [], starters: row.starters ?? [],
    }))
    const snapshot = normalizeSleeperLeague({ league: { ...league, settings: { ...league.settings, leg: week } },
      users: users || [], rosters: weekly, players: allPlayers, matchups })
    const scores = new Map(matchups.map((row: any) => [String(row.roster_id), row.players_points ?? {}] as const))
    for (const row of snapshot.roster) row.scoredPoints = (scores.get(String(row.teamId)) as Record<string, number>)?.[row.playerId] ?? null
    return snapshot
  }
  const needed = new Set<string>(rosters.flatMap((roster:any) => Array.isArray(roster.players) ? roster.players.map(String) : []))
  const players = Object.fromEntries([...needed].map((id) => [id, allPlayers[id] || {}]))
  const snapshot = normalizeSleeperLeague({ league, users:users || [], rosters:rosters || [], players, matchups })
  snapshot.sleeperAvailableKeys = Object.entries(allPlayers as Record<string, { espn_id?: string; position?: string; team?: string; active?: boolean }>)
    .filter(([id, player]) => !needed.has(id) && player.active !== false)
    .flatMap(([, player]) => player.position === 'DEF' && player.team ? [`DST:${player.team}`] : player.espn_id ? [String(player.espn_id)] : [])
  return snapshot
}

export async function discoverSleeperLeagues(username: string, season: number) {
  const response = await fetch(`https://api.sleeper.app/v1/user/${encodeURIComponent(username)}`, { cache:'no-store', signal:AbortSignal.timeout(10000) })
  if (!response.ok) throw new Error('Sleeper could not find that username. Check it and try again.')
  const user = await response.json()
  if (!user?.user_id) throw new Error('Sleeper username not found. Use your Sleeper username, not your email address.')
  const leaguesResponse = await fetch(`https://api.sleeper.app/v1/user/${encodeURIComponent(user.user_id)}/leagues/nfl/${season}`, { cache:'no-store', signal:AbortSignal.timeout(10000) })
  if (!leaguesResponse.ok) throw new Error('Sleeper could not load your leagues. Try again.')
  const leagues = await leaguesResponse.json()
  if (!Array.isArray(leagues)) throw new Error('Sleeper returned an incomplete league list. Try again.')
  return { userId:String(user.user_id), leagues:leagues.map(league => ({ id:String(league.league_id), name:String(league.name || 'Sleeper League'), season:Number(league.season || season) })) }
}
