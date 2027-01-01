import { opponentSummary } from './matchup-facts'
import type { FreeAgent, LeagueState, Player, SavedLeague } from './types'

export function availablePool(league: LeagueState | null | undefined, players: Player[]): FreeAgent[] {
  if (!league || league.playerPoolAvailable === false) return []
  const ids = new Set(league.roster.map(row => String(row.playerId)))
  const names = new Set(league.roster.map(row => row.player.trim().toLowerCase()))
  if (league.league.provider === 'sleeper') {
    const keys = new Set(league.sleeperAvailableKeys ?? [])
    return players.filter(p => !names.has(p.name.trim().toLowerCase()) &&
      keys.has(p.pos === 'DST' ? 'DST:' + p.team : p.espnId || p.id))
      .map(p => ({player:p.name, playerId:p.espnId || p.id, position:p.pos, projectedPoints:p.projectedPoints,
        status:'AVAILABLE', injuryStatus:p.injuryStatus || '', proTeamId:null, percentOwned:p.percentOwned ?? null, percentStarted:p.percentStarted ?? null}))
  }
  return (league.freeAgents || []).filter(p => !ids.has(String(p.playerId)) &&
    (!p.status || ['FREEAGENT','FREE_AGENT','WAIVERS'].includes(p.status)))
}

export function lineupContext(rows: SavedLeague[], players: Player[], playerWeek?: number | null) {
  const budget = Math.floor(11600 / Math.max(1, rows.length))
  return ['Use only the supplied league data. Distinguish waivers from free agents. Never assume a player is available or unlocked. Give the move first, then one reason and any uncertainty.',
    ...rows.map(row => {
      const data = row.league_data
      const team = data?.teams.find(t => String(t.id) === String(row.team_id))
      const roster = data?.roster.filter(r => String(r.teamId) === String(team?.id)) || []
      const options = availablePool(data, data?.league.scoringPeriod === playerWeek ? players : [])
        .filter(p => !/^(OUT|IR|SUSPENDED|PUP)$/i.test(p.injuryStatus || ''))
        .sort((a,b) => (b.projectedPoints ?? -1) - (a.projectedPoints ?? -1)).slice(0,24)
      return [
        'League: ' + (data?.league.name || row.league_name || row.league_id),
        'Team: ' + (team?.name || row.team_name || 'Unselected'),
        'Week: ' + (data?.league.scoringPeriod ?? 'unknown'),
        'Sync: ' + (row.syncError ? 'stale' : data?.syncedAt || 'unknown'),
        'Roster: ' + roster.map(r => [r.slot,r.player,r.proTeam,r.injuryStatus,r.projectedPoints ?? ''].filter(v => v != null).join(' ')).join(', '),
        opponentSummary(row),
        'Available pool sample: ' + (options.map(p => [p.player,p.position,p.status,p.injuryStatus,p.projectedPoints].join(' ')).join(', ') || 'unavailable'),
      ].filter(Boolean).join('\n').slice(0,budget)
    })].join('\n')
}
