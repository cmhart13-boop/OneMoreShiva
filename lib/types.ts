export type Player = {
  id: string
  espnId?: string
  name: string
  team: string
  bye: number | null
  pos: string
  posRank: number | null
  adp: number | null
  consensusAdp: number | null
  rank: number
  rosterChange?: number | null
  espnRank?: number | null
  remainingPoints?: number | null
  projectedPoints?: number | null
  scoredPoints?: number | null
  percentOwned?: number | null
  percentStarted?: number | null
  injuryStatus?: string
}

export type Evidence = {
  name: string
  pos: string
  team: string
  games: number
  season: number | null
  ppg: number | null
  floor: number | null
  ceiling: number | null
  rate15: number | null
  boom25: number | null
  bust10: number | null
  recent: number | null
  gameLog?: Array<{
    season: number
    week: number
    opponent: string
    points: number
    statLine: string
  }>
}

export type LeagueProvider = 'espn' | 'sleeper' | 'yahoo'
export type LeagueTeam = { logo?: string; id: string | number; name: string; owners: string[]; providerOwnerIds?: string[]; wins: number | null; losses: number | null; ties?: number | null; pointsFor?: number | null; standingRank?: number | null }
export type LeagueMatchup = {
  period: number
  homeTeamId: string | number
  awayTeamId: string | number
  homeScore: number | null
  awayScore: number | null
  homeProjected: number | null
  awayProjected: number | null
  /** Playoff bracket when the provider states it, such as ESPN's WINNERS_BRACKET. */
  tier?: string
}
export type LeagueRosterRow = {
  teamId: string | number
  team: string
  playerId: string
  player: string
  slotId: string | number
  slot: string
  proTeamId: number | null
  proTeam?: string
  position?: string
  eligibleSlots?: string[]
  injuryStatus: string
  percentOwned: number | null
  percentStarted: number | null
  projectedPoints?: number | null
  scoredPoints?: number | null
}
export type FreeAgent = {
  rosterChange?: number | null
  position?: string
  projectedPoints?: number | null
  playerId: string
  player: string
  status: string
  proTeamId: number | null
  injuryStatus: string
  percentOwned: number | null
  percentStarted: number | null
}
export type LeagueState = {
  opponentRanks?: Record<string,number>
  syncedAt?: string
  playerPoolAvailable?: boolean
  sleeperAvailableKeys?: string[]
  league: {
    id: string
    provider: LeagueProvider
    season: number
    name: string
    scoringPeriod: number | null
    matchupPeriod: number | null
    matchupPeriods?: Record<string, number[]>
    /** First matchup period of the fantasy playoffs. */
    playoffStart?: number | null
    rosterSlots: string[]
    scoringSettings: Record<string, number>
  }
  teams: LeagueTeam[]
  roster: LeagueRosterRow[]
  freeAgents: FreeAgent[]
  matchups?: LeagueMatchup[]
}

export type SavedLeague = {
  syncError?: string
  id: string
  provider: LeagueProvider
  provider_account_id?: string | null
  league_id: string
  season: number
  nickname?: string | null
  team_id?: string | number | null
  league_name?: string | null
  team_name?: string | null
  league_data?: LeagueState | null
}

export type NewsArticle = { headline: string; description: string; published: string; url: string; image: string }

export type LeagueHistorySeason = {
  source?: 'ESPN' | 'Shiva archive'
  name: string
  season: number
  champion?: LeagueTeam
  standings: LeagueTeam[]
}
