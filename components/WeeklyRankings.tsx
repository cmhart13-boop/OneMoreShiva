'use client'

import { useState } from 'react'
import type { LeagueState, Player } from '../lib/types'
import FootballPortrait from './FootballPortrait'
import { PlayerDetailOverlay } from './PlayerMedia'
import { formatPoints } from './MatchupScore'

const positions = ['QB', 'RB', 'WR', 'TE', 'FLEX', 'D/ST', 'K'] as const

export default function WeeklyRankings({ players, week, league, error, onAll }: {
  players: Player[]
  week?: number | null
  league?: LeagueState | null
  error?: string
  onAll: () => void
}) {
  const [position, setPosition] = useState<typeof positions[number]>('QB')
  const [availableOnly, setAvailableOnly] = useState(false)
  const [selected, setSelected] = useState<Player | null>(null)
  const available = new Set(league?.freeAgents?.filter(agent => !agent.status || /^FREE_?AGENT$/i.test(agent.status)).map(agent => agent.playerId))
  const canFilterAvailable = league?.league.provider === 'espn'
    && league.playerPoolAvailable !== false && available.size > 0
  const ranked = players.filter(player => player.projectedPoints != null && (
    position === 'FLEX' ? ['RB', 'WR', 'TE'].includes(player.pos)
      : position === 'D/ST' ? ['D/ST', 'DST', 'DEF'].includes(player.pos)
        : player.pos === position
  )).sort((a, b) => b.projectedPoints! - a.projectedPoints! || a.name.localeCompare(b.name))
  const rows = ranked.map((player, index) => ({ player, rank: index + 1 }))
    .filter(({ player }) => !canFilterAvailable || !availableOnly || available.has(player.espnId || player.id))
    .slice(0, 5)

  return <section className="shiva-surface shiva-weekly" aria-label="Weekly rankings">
    <header><h2>Weekly Rankings</h2>{week && <small>Week {week}</small>}</header>
    <div className="shiva-position-tabs" role="group" aria-label="Ranking position">
      {positions.map(item => <button key={item} type="button" aria-pressed={position === item} onClick={() => setPosition(item)}>{item}</button>)}
    </div>
    {canFilterAvailable && <label className="shiva-ranking-option">
      Available players only
      <input type="checkbox" checked={availableOnly} onChange={event => setAvailableOnly(event.target.checked)} />
    </label>}
    {rows.length > 0 && <div className="shiva-ranking-labels" aria-hidden="true"><span>#</span><span>Player</span><span>Proj.</span></div>}
    {rows.map(({ player, rank }) => <button type="button" key={player.id} className="shiva-ranking-row" onClick={() => setSelected(player)}>
      <span>{rank}</span>
      <div><FootballPortrait id={player.espnId || player.id} name={player.name} team={player.team} pos={player.pos} /><b>{player.name}<small>{player.team} · {player.pos}</small></b></div>
      <strong>{formatPoints(player.projectedPoints)}</strong>
    </button>)}
    {!rows.length && <p className="shiva-note">{error || (players.length ? 'No matching projections.' : 'Weekly projections will appear here.')}</p>}
    <button className="shiva-link shiva-section-link" onClick={onAll}>All Players <span aria-hidden="true">›</span></button>
    {selected && <PlayerDetailOverlay player={selected} season={league?.league.season} week={week} opponentRanks={league?.opponentRanks} onClose={() => setSelected(null)} />}
  </section>
}
