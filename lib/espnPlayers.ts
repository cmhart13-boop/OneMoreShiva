import { normalizeName } from './csv'

const ESPN_PLAYERS = 'https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons'
const POSITION: Record<number, string> = { 1:'QB', 2:'RB', 3:'WR', 4:'TE', 5:'K', 16:'DST' }
const PRO_TEAM: Record<number, string> = {1:'ATL',2:'BUF',3:'CHI',4:'CIN',5:'CLE',6:'DAL',7:'DEN',8:'DET',9:'GB',10:'TEN',11:'IND',12:'KC',13:'LV',14:'LAR',15:'MIA',16:'MIN',17:'NE',18:'NO',19:'NYG',20:'NYJ',21:'PHI',22:'ARI',23:'PIT',24:'LAC',25:'SF',26:'SEA',27:'TB',28:'WAS',29:'CAR',30:'JAX',33:'BAL',34:'HOU'}
export type EspnFantasyPlayer={id:string;name:string;team:string;proTeamId:number|null;pos:string;rosterChange:number|null;percentOwned:number|null;percentStarted:number|null;injuryStatus:string;espnRank:number|null;projectedPoints:number|null; remainingPoints:number|null; scoredPoints:number|null}
function finite(value: unknown) {
  return value != null && value !== '' && Number.isFinite(Number(value)) ? Number(value) : null
}

export const espnPosition = (id: unknown) => POSITION[Number(id)] || ''
export const espnTeam = (id: unknown) => PRO_TEAM[Number(id)] || ''

export async function espnSeasonAndWeek() {
  const response = await fetch('https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard', {
    next: { revalidate: 120 }, signal: AbortSignal.timeout(8000),
  })
  if (!response.ok) throw new Error('ESPN could not provide the current NFL week.')
  const data = await response.json()
  return { season: Number(data.season?.year), week: Number(data.season?.type) !== 1 ? Number(data.week?.number) : 0 }
}

function espnDraftRank(player:any){
 const ranks=player?.draftRanksByRankType||{}
 const candidates=[ranks?.PPR?.rank,ranks?.STANDARD?.rank,ranks?.ROOKIE?.rank,player?.rank]
 for(const candidate of candidates){const value=finite(candidate);if(value&&value>0)return value}
 return null
}

export function espnWeeklyStat(player: any, season: number, week: number, source: 0 | 1) {
  const stats = Array.isArray(player?.stats) ? player.stats : []
  return week > 0 ? stats.find((row: any) => Number(row.statSourceId) === source
    && Number(row.scoringPeriodId) === week
    && (row.seasonId == null || Number(row.seasonId) === season)
    && (row.statSplitTypeId == null || Number(row.statSplitTypeId) === 1)) : undefined
}

export function espnProjection(player: any, season: number, week: number) {
  const stats = Array.isArray(player?.stats) ? player.stats : []
  const projected = stats.filter((row: any) => Number(row.statSourceId) === 1
    && (row.seasonId == null || Number(row.seasonId) === season))
  const exact = espnWeeklyStat(player, season, week, 1)
  const remaining = projected.find((row: any) => Number(row.scoringPeriodId) === 0 && Number(row.statSplitTypeId) === 0)
  return { projectedPoints: week > 0 ? finite(exact?.appliedTotal) : null, remainingPoints: finite(remaining?.appliedTotal) }
}

const playerCache = new Map<string, { until: number; result: Promise<EspnFantasyPlayer[]> }>()

export async function getEspnFantasyPlayers(season = 2026, week = 0): Promise<EspnFantasyPlayer[]> {
  const key = `${season}:${week}`
  const cached = playerCache.get(key)
  if (cached && cached.until > Date.now()) return cached.result
  if (playerCache.size >= 10) playerCache.delete(playerCache.keys().next().value!)
  const result = fetchEspnFantasyPlayers(season, week).catch(error => {
    playerCache.delete(key)
    throw error
  })
  playerCache.set(key, { until: Date.now() + 120000, result })
  return result
}

async function fetchEspnFantasyPlayers(season: number, week: number): Promise<EspnFantasyPlayer[]> {
  const filter = {
    players: {
      limit: 1200,
      sortPercOwned: { sortPriority: 1, sortAsc: false },
      filterStatsForCurrentSeasonScoringPeriodId: { value: week ? [0, week] : [0] },
    },
  }
  const response = await fetch(`${ESPN_PLAYERS}/${season}/segments/0/leaguedefaults/3?view=kona_player_info&scoringPeriodId=${week}`, {
    headers: { Accept: 'application/json', 'x-fantasy-filter': JSON.stringify(filter) },
    cache: 'no-store',
    signal: AbortSignal.timeout(10000),
  })
  if (!response.ok) throw new Error(`ESPN players returned ${response.status}`)
  const data = await response.json()
  if (!Array.isArray(data?.players) || !data.players.length) throw new Error('ESPN returned an empty player pool.')
  return data.players.map((row: any) => {
    const pool = row.playerPoolEntry || row
    const player = pool.player || row
    const proTeamId = finite(player.proTeamId)
    return {
      id: String(player.id ?? ''),
      name: String(player.fullName ?? '').trim(),
      team: espnTeam(proTeamId),
      proTeamId,
      pos: espnPosition(player.defaultPositionId),
      rosterChange: finite(player.ownership?.percentChange),
      percentOwned: finite(pool.percentOwned ?? player.ownership?.percentOwned),
      percentStarted: finite(pool.percentStarted ?? player.ownership?.percentStarted),
      injuryStatus: String(player.injuryStatus || ''),
      espnRank: espnDraftRank(player),
      scoredPoints: finite(espnWeeklyStat(player, season, week, 0)?.appliedTotal),
      ...espnProjection(player, season, week),
    }
  }).filter((player: EspnFantasyPlayer) => player.id && player.name && player.pos)
}

export function espnPlayerMap(players:EspnFantasyPlayer[]){const map=new Map<string,EspnFantasyPlayer>();for(const player of players){map.set(normalizeName(player.name),player);if(player.team)map.set(`${normalizeName(player.name)}|${player.team}`,player)}return map}
