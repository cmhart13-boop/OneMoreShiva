import { availablePool } from './lineup-context'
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
  const directory = new Map(players.map(p=>[String(p.espnId || p.id),p]))
  const candidates = availablePool(league,players).map(agent=>{
    const p = directory.get(String(agent.playerId))
    return { id:agent.playerId, name:agent.player, position:agent.position || p?.pos,
      team:espnTeam(agent.proTeamId) || p?.team || '', change:agent.rosterChange ?? p?.rosterChange,
      owned:agent.percentOwned ?? p?.percentOwned }
  })
  return candidates.sort((a, b) => (b.change ?? -Infinity) - (a.change ?? -Infinity)
    || (b.owned ?? -1) - (a.owned ?? -1) || a.name.localeCompare(b.name))
    .map(row => ({ ...row, value: row.change ?? row.owned ?? null, unit: row.change != null ? 'pp' : '% rostered' }))
}
