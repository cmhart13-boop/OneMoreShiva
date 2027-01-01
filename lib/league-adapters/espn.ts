import type { LeagueState } from '../types'
import { espnCredentials } from '../espn-league-cookies'
import { espnPosition, espnProjection, espnTeam } from '../espnPlayers'

const SLOT: Record<number, string> = { 0:'QB', 2:'RB', 4:'WR', 6:'TE', 1:'TQB', 3:'RB/WR', 5:'WR/TE', 7:'OP', 8:'DT', 9:'DE', 10:'LB', 11:'DL', 12:'CB', 13:'S', 14:'DB', 15:'DP', 16:'DST', 17:'K', 18:'P', 19:'HC', 20:'BE', 21:'IR', 23:'FLEX' }

function currentScoringPeriod(raw: any) {
  return numberOrNull(raw.scoringPeriodId) || numberOrNull(raw.status?.currentScoringPeriod)
    || numberOrNull(raw.status?.latestScoringPeriod) || null
}

function numberOrNull(value: unknown) {
  return value != null && value !== '' && Number.isFinite(Number(value)) ? Number(value) : null
}

export function normalizeEspnLeague(raw: any, requestedId: string, requestedSeason: number, freeAgents: LeagueState['freeAgents'] = [], liveSchedule: any[] = []): LeagueState {
  const members = new Map((raw.members || []).map((member: any) => [String(member.id), member]))
  const teams: LeagueState['teams'] = []
  const roster: LeagueState['roster'] = []
  const scoringPeriod = currentScoringPeriod(raw)
  const season = Number(raw.seasonId || requestedSeason)
  const matchupPeriod = numberOrNull(raw.status?.currentMatchupPeriod)
  const activeMatchups = liveSchedule.filter(matchup => Number(matchup.matchupPeriodId) === (matchupPeriod ?? scoringPeriod))
  const liveSides = new Map(activeMatchups.flatMap(matchup => [matchup.home, matchup.away])
    .filter(side => side?.teamId != null).map(side => [Number(side.teamId), side]))
  for (const team of raw.teams || []) {
    const id = Number(team.id || 0)
    const owners = (team.owners || []).map((ownerId: unknown) => {
      const member: any = members.get(String(ownerId)) || {}
      return `${member.firstName || ''} ${member.lastName || ''}`.trim() || String(member.displayName || '')
    }).filter(Boolean)
    const name = `${team.location || ''} ${team.nickname || ''}`.trim() || team.name || `Team ${id}`
    teams.push({ id, name, owners, logo: typeof team.logo === 'string' && team.logo.startsWith('https://') ? team.logo : undefined, wins:team.record?.overall?.wins ?? null, losses:team.record?.overall?.losses ?? null, ties:numberOrNull(team.record?.overall?.ties), pointsFor:numberOrNull(team.record?.overall?.pointsFor), standingRank:numberOrNull(team.rankCalculatedFinal || team.playoffSeed) })
    const snap = liveSides.get(id)?.rosterForCurrentScoringPeriod?.entries
    const liveEntries: any[] = Array.isArray(snap) ? snap : []
    const teamEntries: any[] = team.roster?.entries || []
    const entryId = (entry: any) => String(entry.playerPoolEntry?.player?.id ?? entry.playerId ?? '')
    const currentByPlayer = new Map(teamEntries.map(entry => [entryId(entry), entry.playerPoolEntry]))
    const liveByPlayer = new Map(liveEntries.map(entry => [entryId(entry), entry.playerPoolEntry]))
    // The current scoring period's box score retains the starters who earned these points.
    const hasLineup = liveEntries.length > 0 && liveEntries.every(entry =>
      entryId(entry) && entry.lineupSlotId != null
      && (entry.playerPoolEntry?.player?.fullName || currentByPlayer.get(entryId(entry))?.player?.fullName))
    for (const entry of hasLineup ? liveEntries : teamEntries) {
      const playerId = entryId(entry)
      const live = liveByPlayer.get(playerId)
      const current = currentByPlayer.get(playerId)
      const pool = { ...live, ...current }
      const player = { ...live?.player, ...current?.player }
      const slotId = Number(entry.lineupSlotId ?? 20)
      const position = espnPosition(player.defaultPositionId)
      const stats = [...(Array.isArray(live?.player?.stats) ? live.player.stats : []),
        ...(Array.isArray(current?.player?.stats) ? current.player.stats : [])]
      const actual = stats.find((stat: any) =>
        Number(stat.statSourceId) === 0 && Number(stat.scoringPeriodId) === scoringPeriod
        && (stat.seasonId == null || Number(stat.seasonId) === season)
        && (stat.statSplitTypeId == null || Number(stat.statSplitTypeId) === 1))
      if (!playerId || !player.fullName) continue
      roster.push({
        teamId:id, team:name, playerId, player:String(player.fullName || ''),
        slotId, slot:SLOT[slotId] || String(slotId), proTeamId:player.proTeamId ?? null, proTeam:espnTeam(player.proTeamId), position,
        eligibleSlots:Array.from(new Set((player.eligibleSlots || []).map((value: unknown) => SLOT[Number(value)]).filter(Boolean))),
        injuryStatus:player.injuryStatus || '', percentOwned:pool.percentOwned ?? player.ownership?.percentOwned ?? null, percentStarted:pool.percentStarted ?? player.ownership?.percentStarted ?? null,
        projectedPoints: espnProjection(player, season, scoringPeriod ?? 0).projectedPoints
          ?? espnProjection(live?.player, season, scoringPeriod ?? 0).projectedPoints,
        scoredPoints: numberOrNull(live?.appliedStatTotal ?? actual?.appliedTotal),
      })
    }
  }
  const lineupSlotCounts = raw.settings?.rosterSettings?.lineupSlotCounts || {}
  const rosterSlots = Object.entries(lineupSlotCounts).flatMap(([id, count]) => Array(Number(count) || 0).fill(SLOT[Number(id)] || id))
  const matchups: LeagueState['matchups'] = (raw.schedule || []).flatMap((matchup: any) => {
    const homeTeamId = matchup?.home?.teamId
    const awayTeamId = matchup?.away?.teamId
    if (homeTeamId === undefined || awayTeamId === undefined) return []
    const live = activeMatchups.find(item => String(item.id) === String(matchup.id) && item.id != null)
      ?? activeMatchups.find(item => item.home?.teamId === homeTeamId && item.away?.teamId === awayTeamId
        && Number(item.matchupPeriodId) === Number(matchup.matchupPeriodId))
    return [{
      period:Number(matchup.matchupPeriodId || matchup.scoringPeriodId || 0), homeTeamId, awayTeamId,
      homeScore:numberOrNull(live?.home?.totalPointsLive ?? live?.home?.totalPoints ?? matchup.home?.totalPointsLive ?? matchup.home?.totalPoints), awayScore:numberOrNull(live?.away?.totalPointsLive ?? live?.away?.totalPoints ?? matchup.away?.totalPointsLive ?? matchup.away?.totalPoints),
      homeProjected:numberOrNull(live?.home?.totalProjectedPointsLive ?? matchup.home?.totalProjectedPointsLive ?? matchup.home?.totalProjectedPoints),
      awayProjected:numberOrNull(live?.away?.totalProjectedPointsLive ?? matchup.away?.totalProjectedPointsLive ?? matchup.away?.totalProjectedPoints),
      tier:typeof matchup.playoffTierType === 'string' ? matchup.playoffTierType : undefined,
    }]
  })
  return {
    league:{
      id:String(raw.id || requestedId), provider:'espn', season:Number(raw.seasonId || requestedSeason),
      name:String(raw.settings?.name || 'ESPN League'), scoringPeriod,
      matchupPeriod, matchupPeriods: raw.settings?.scheduleSettings?.matchupPeriods, rosterSlots,
      playoffStart: Number(raw.settings?.scheduleSettings?.matchupPeriodCount) > 0 ? Number(raw.settings.scheduleSettings.matchupPeriodCount) + 1 : null,
      scoringSettings:raw.settings?.scoringSettings?.scoringItems?.reduce((acc: Record<string, number>, item: any) => {
        if (item?.statId !== undefined && Number.isFinite(Number(item.points))) acc[String(item.statId)] = Number(item.points)
        return acc
      }, {}) || {},
    },
    teams, roster, freeAgents, matchups,
    opponentRanks: espnOpponentRanks(raw.positionAgainstOpponent?.positionalRatings),
  }
}

export function espnOpponentRanks(ratings: Record<string,{ratingsByOpponent?:Record<string,{rank?:number}>}> | undefined) {
  const ranks: Record<string,number> = {}
  for (const [position, group] of Object.entries(ratings ?? {})) {
    for (const [team, value] of Object.entries(group?.ratingsByOpponent ?? {})) {
      const rank = value?.rank
      if (espnTeam(team) && espnPosition(position) && typeof rank === 'number' && Number.isInteger(rank) && rank >= 1 && rank <= 32)
        ranks[espnTeam(team)+'/'+espnPosition(position)] = rank
    }
  }
  return ranks
}

const BASE = 'https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl'

function cookieHeader(swid?: string, espnS2?: string) {
  return [swid?.trim() ? `SWID=${swid.trim()}` : '', espnS2?.trim() ? `espn_s2=${espnS2.trim()}` : ''].filter(Boolean).join('; ')
}

async function espnJson(url: string, cookie = '', extraHeaders: Record<string, string> = {}) {
  const response = await fetch(url, {
    cache: 'no-store',
    signal: AbortSignal.timeout(10000),
    headers: {
      Accept: 'application/json',
      'User-Agent': 'Mozilla/5.0 (One More Shiva; native fantasy client)',
      ...(cookie ? { Cookie: cookie } : {}),
      ...extraHeaders,
    },
  })
  if (response.status === 401 || response.status === 403) {
    throw new Error('ESPN denied access. Reconnect this league with your current SWID and espn_s2.')
  }
  if (!response.ok) throw new Error(`ESPN returned ${response.status}`)
  return response.json()
}

export async function importEspnLeague(leagueId: string, season: number, swid?: string, espnS2?: string): Promise<LeagueState> {
  const credentials = espnCredentials(swid, espnS2)
  if ((swid || espnS2) && !credentials) throw new Error('Enter both ESPN connection values and try again.')
  const cookie = cookieHeader(credentials?.swid, credentials?.espnS2)
  const leagueUrl = `${BASE}/seasons/${season}/segments/0/leagues/${encodeURIComponent(leagueId)}`
  const views = ['mSettings', 'mPositionalRatings', 'mTeam', 'mRoster', 'mStatus', 'mMatchup', 'mStandings'].map((view) => `view=${view}`).join('&')
  const league = await espnJson(`${leagueUrl}?${views}`, cookie)
  if (!Array.isArray(league?.teams) || !league.teams.length) throw new Error('No teams were returned. Check the league ID, season, and private-league credentials.')

  const week = currentScoringPeriod(league) ?? 0
  const liveScoring = week > 0
    ? espnJson(`${leagueUrl}?view=mBoxscore&view=mLiveScoring&view=mScoreboard&scoringPeriodId=${week}`, cookie)
      .then(data => Array.isArray(data.schedule) ? data.schedule : []).catch(() => [])
    : Promise.resolve([])
  let freeAgents: LeagueState['freeAgents'] | undefined
  try {
    const filter = {
      players: {
        filterStatus: { value: ['FREEAGENT', 'WAIVERS'] },
        filterStatsForCurrentSeasonScoringPeriodId: { value: [currentScoringPeriod(league) ?? 0] },
        limit: 1200,
        sortPercOwned: { sortPriority: 1, sortAsc: false },
      },
    }
    const pool = await espnJson(`${leagueUrl}?view=kona_player_info&scoringPeriodId=${week}`, cookie, { 'x-fantasy-filter': JSON.stringify(filter) })
    if (!Array.isArray(pool?.players)) throw new Error('ESPN player pool is unavailable.')
    freeAgents = pool.players.map((outer: any) => {
      const ppe = outer?.playerPoolEntry || outer || {}
      const player = ppe.player || {}
      return {
        playerId: String(player.id || ''),
        player: String(player.fullName || ''),
        position: espnPosition(player.defaultPositionId),
        projectedPoints: espnProjection(player, season, week).projectedPoints,
        status: String(ppe.status || outer?.status || ''),
        proTeamId: player.proTeamId ?? null,
        injuryStatus: player.injuryStatus || '',
        rosterChange: numberOrNull(player.ownership?.percentChange),
        percentOwned: ppe.percentOwned ?? player.ownership?.percentOwned ?? null,
        percentStarted: ppe.percentStarted ?? null,
      }
    }).filter((row: any) => row.player)
  } catch {
    // League standings and rosters can refresh even if the player pool is unavailable.
  }

  return { ...normalizeEspnLeague(league, leagueId, season, freeAgents, await liveScoring), syncedAt: new Date().toISOString(), playerPoolAvailable: freeAgents !== undefined }
}

export async function getEspnMatchupWeek(leagueId: string, season: number, week: number, swid?: string, espnS2?: string) {
  const url = `${BASE}/seasons/${season}/segments/0/leagues/${encodeURIComponent(leagueId)}`
  const raw = await espnJson(`${url}?view=mSettings&view=mPositionalRatings&view=mTeam&view=mRoster&view=mBoxscore&view=mLiveScoring&view=mScoreboard&scoringPeriodId=${week}`, cookieHeader(swid, espnS2))
  const periods = raw.settings?.scheduleSettings?.matchupPeriods ?? {}
  const period = Number(Object.keys(periods).find(id => periods[id]?.includes(week)) ?? week)
  const schedule = raw.schedule ?? []
  const sides = schedule.filter((m: any) => m.matchupPeriodId === period).flatMap((m: any) => [m.home, m.away])
  const teamsWithBoxScore = new Set(sides.filter((side: any) => side?.rosterForCurrentScoringPeriod?.entries?.length).map((side: any) => side.teamId))
  const snapshot = normalizeEspnLeague({ ...raw, scoringPeriodId: week, status: { ...raw.status, currentMatchupPeriod: period } },
    leagueId, season, [], schedule)
  snapshot.roster = snapshot.roster.filter(row => teamsWithBoxScore.has(row.teamId))
  return snapshot
}

export async function getEspnLeagueHistory(leagueId: string, season: number, swid?: string, espnS2?: string) {
  const views = 'view=mSettings&view=mTeam&view=mStandings&view=mStatus'
  const id = encodeURIComponent(leagueId)
  const url = season < 2018
    ? `${BASE}/leagueHistory/${id}?seasonId=${season}&${views}`
    : `${BASE}/seasons/${season}/segments/0/leagues/${id}?${views}`
  const data = await espnJson(url, cookieHeader(swid, espnS2))
  const raw = Array.isArray(data) ? data.find(item => Number(item.seasonId) === season) : data
  if (!Array.isArray(raw?.teams) || !raw.teams.length) throw new Error(`ESPN has no archived standings for ${season}.`)
  const normalized = normalizeEspnLeague(raw, leagueId, season)
  const leaders = raw.teams.filter((team: any) =>
    Number(team.rankCalculatedFinal || team.finalStandingsPosition) === 1)
  const champion = leaders.length === 1 ? normalized.teams.find(team => team.id === Number(leaders[0].id)) : undefined
  const standings = normalized.teams.map(team => {
    const source = raw.teams.find((item: any) => Number(item.id) === team.id)
    return { ...team, standingRank: numberOrNull(source?.rankCalculatedFinal || source?.finalStandingsPosition) }
  })
  return { source: 'ESPN' as const, name: normalized.league.name, season, champion, standings }
}
