import { espnTeam } from './espnPlayers'
import type { LeagueState, Player } from './types'

export const leaderTabs = ['Top Performers', 'Top Waiver Pickups'] as const
export type LeaderTab = typeof leaderTabs[number]
export type LeaderRow = { id: string; name: string; position?: string; team: string; value: number | null; unit: string }

export function scoringLeaders(players: Player[]): LeaderRow[] {
  return players.filter(player => player.scoredPoints != null && Number.isFinite(player.scoredPoints) && player.scoredPoints > 0)
    .map(player => ({ id: player.espnId || player.id, name: player.name, position: player.pos, team: player.team,
      value: player.scoredPoints!, unit: 'pts' }))
    .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name))
}

export function waiverLeaders(league: LeagueState | null | undefined, players: Player[]): LeaderRow[] {
  if (!league) return []
  const owned = new Set(league.roster.map(row => row.playerId))
  const available = new Set(league.sleeperAvailableKeys)
  const candidates = league.league.provider === 'sleeper'
    ? players.filter(player => available.has(player.pos === 'DST' ? `DST:${player.team}` : player.espnId || player.id))
      .map(player => ({ id: player.espnId || player.id, name: player.name, position: player.pos, team: player.team,
        change: player.rosterChange, owned: player.percentOwned }))
    : league.freeAgents.filter(agent => !owned.has(agent.playerId)
      && (!agent.status || ['FREEAGENT', 'WAIVERS'].includes(agent.status)))
      .map(agent => ({ id: agent.playerId, name: agent.player, position: agent.position, team: espnTeam(agent.proTeamId),
        change: agent.rosterChange, owned: agent.percentOwned }))
  return candidates.sort((a, b) => (b.change ?? -Infinity) - (a.change ?? -Infinity)
    || (b.owned ?? -1) - (a.owned ?? -1) || a.name.localeCompare(b.name))
    .map(row => ({ ...row, value: row.change ?? row.owned ?? null, unit: row.change != null ? 'pp' : '% rostered' }))
}
