import type { LeagueTeam } from './types'

export function sortStandings(teams: LeagueTeam[]) {
  const providerRanks = teams.every(team => team.standingRank != null && team.standingRank > 0)
    && new Set(teams.map(team => team.standingRank)).size === teams.length
  return [...teams].sort((a, b) => {
    if (providerRanks) return (a.standingRank ?? 0) - (b.standingRank ?? 0)
    return (b.wins ?? -1) - (a.wins ?? -1) || (a.losses ?? 999) - (b.losses ?? 999)
      || (b.pointsFor ?? -1) - (a.pointsFor ?? -1) || a.name.localeCompare(b.name)
  })
}
