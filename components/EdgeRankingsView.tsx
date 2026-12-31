'use client'

import { useEffect, useMemo, useState } from 'react'
import { PlayerDetailOverlay, type PlayerDetailData } from './PlayerMedia'
import FootballPortrait from './FootballPortrait'

type Mode = 'floor' | 'ceiling'
type EdgePlayer = {
  id: string
  espnId?: string
  name: string
  team: string
  pos: string
  rank: number
  posRank?: number | null
  adp: number | null
  percentOwned?: number | null
  season: number
  ppg: number
  floor: number
  ceiling: number
  rate15: number
  boom25: number
}

const FILTERS = ['ALL','QB','RB','WR','TE','FLEX'] as const

type EdgeRankingsViewProps = {
  mode: Mode
  onBack?: () => void
  inline?: boolean
  playerNames?: string[]
  limit?: number
}

export default function EdgeRankingsView({ mode, onBack, inline = false, playerNames = [], limit = 10 }: EdgeRankingsViewProps) {
  const [players, setPlayers] = useState<EdgePlayer[]>([])
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('ALL')
  const [loading, setLoading] = useState(true)
  const [selectedPlayer, setSelectedPlayer] = useState<PlayerDetailData | null>(null)

  useEffect(() => {
    fetch('/api/edges').then((response) => response.json()).then((data) => setPlayers(data.players || [])).catch(() => setPlayers([])).finally(() => setLoading(false))
  }, [])

  const rows = useMemo(() => {
    const rosterSet = new Set(playerNames.map((name) => name.toLowerCase()))
    const scoped = rosterSet.size ? players.filter((player) => rosterSet.has(player.name.toLowerCase())) : players
    const filtered = scoped.filter((player) => filter === 'ALL' || (filter === 'FLEX' ? ['RB','WR','TE'].includes(player.pos) : player.pos === filter))
    return [...filtered].sort((a, b) => mode === 'floor'
      ? b.floor - a.floor || b.rate15 - a.rate15 || a.rank - b.rank
      : b.ceiling - a.ceiling || b.boom25 - a.boom25 || a.rank - b.rank
    ).slice(0, limit)
  }, [players, playerNames, filter, mode, limit])

  const title = mode === 'floor' ? 'Raise the Floor' : 'Keep the Ceiling'
  const subtitle = mode === 'floor' ? 'Weekly floor + 15-point consistency' : '90th-percentile ceiling + 25-point boom rate'

  return <div className={inline ? 'edge-rankings-inline' : 'edge-rankings-view'}>
    {!inline && <>{onBack && <button className="back-link" onClick={onBack}>← Shiva Coach</button>}<div className="section-kicker">SHIVA EDGE</div><h1>{title}</h1><p className="lede">{subtitle}</p></>}

    <div className="filter-pills edge-filter-pills">{FILTERS.map((item) => <button key={item} className={`${filter === item ? 'active ' : ''}edge-filter-${item}`} onClick={() => setFilter(item)}>{item === 'ALL' ? 'ALL' : item}</button>)}</div>

    {loading ? <div className="edge-inline-status">Loading rankings…</div> : rows.length ? <div className="rank-list edge-rank-list">
      {rows.map((player, index) => <button type="button" className="rank-row edge-rank-row has-player-photo clickable-player" key={player.id} onClick={() => setSelectedPlayer({ ...player, id: player.espnId || player.id, ppg: player.ppg })}>
        <span className="rank-number">{index + 1}</span>
        <span className="edge-pos-text">{player.pos}</span>
        <FootballPortrait className="player-avatar" id={player.espnId || player.id} name={player.name} team={player.team} pos={player.pos} provider="espn" />
        <div><b>{player.name}</b><small>{player.team || '—'} · {player.ppg.toFixed(1)} PPG</small></div>
        <div className="edge-rank-metric"><strong>{mode === 'floor' ? player.floor.toFixed(1) : player.ceiling.toFixed(1)}</strong><span>{mode === 'floor' ? `${Math.round(player.rate15)}% 15+` : `${Math.round(player.boom25)}% 25+`}</span></div>
      </button>)}
    </div> : <div className="edge-inline-status">No historical edge data is available for this position.</div>}

    {selectedPlayer && <PlayerDetailOverlay player={selectedPlayer} onClose={() => setSelectedPlayer(null)} />}
  </div>
}
