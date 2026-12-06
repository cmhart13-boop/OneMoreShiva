import type { SavedLeague } from './types'

function shivaLeagueRank(name: string) {
  const normalized = name.toLowerCase().replace(/[^a-z0-9]/g, '')
  if (normalized.startsWith('notanothershiva')) return 2
  if (normalized.startsWith('shiva20') || normalized === 'shiva2') return 1
  if (/^(?:shiva|siva)(?:kamini|community)/.test(normalized) || /^(?:shiva1|shivaone)$/.test(normalized)) return 0
  return 3
}

export function homeLeagueRank(league: SavedLeague) {
  return Math.min(...[league.league_data?.league.name, league.league_name, league.nickname]
    .map(name => shivaLeagueRank(name ?? '')))
}

export function orderHomeLeagues(leagues: SavedLeague[]) {
  return [...leagues].sort((a, b) => homeLeagueRank(a) - homeLeagueRank(b))
}
