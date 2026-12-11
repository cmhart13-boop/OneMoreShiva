'use client'

import { useMemo, useRef, useState } from 'react'
import { PlayerDetailOverlay, type PlayerDetailData } from './PlayerMedia'
import { leaderTabs, scoringLeaders, waiverLeaders, type LeaderTab } from '../lib/home-leaders'
import type { LeagueState, Player } from '../lib/types'
import FootballPortrait, { clubStyle } from './FootballPortrait'
import { formatPoints } from './MatchupScore'

export default function HomeLeaders({ tab, select, expanded = false, open, players, league, week, previous = false, error }: {
  tab: LeaderTab; select: (tab: LeaderTab) => void; expanded?: boolean; open: (screen: string) => void
  players: Player[]; league?: LeagueState | null; week?: number | null; previous?: boolean; error: string
}) {
  const [selected, setSelected] = useState<PlayerDetailData | null>(null)
  const selectPlayer = (row: typeof visible[number]) => {
    const live = players.find(p => String(p.espnId || p.id) === String(row.id))
    setSelected({ ...live, id: row.id, espnId: row.id, name: row.name, team: row.team, pos: row.position || live?.pos || '' })
  }
  const touch = useRef<{ x: number; y: number } | null>(null)
  const performers = tab === 'Top Performers'
  const rows = useMemo(() => performers ? scoringLeaders(players) : waiverLeaders(league, players), [performers, players, league])
  const visible = expanded ? rows : rows.slice(0, 4)
  const caption = performers ? [week && `Week ${week}`, previous ? 'Last scored week' : 'PPR scoring'].filter(Boolean).join(' · ')
    : [league?.league.name, 'ESPN roster trends'].filter(Boolean).join(' · ')
  const empty = performers ? (error || (week ? 'No fantasy points reported for this week yet.' : 'Waiting for weekly fantasy scores.'))
    : !league ? 'Connect your league to see available pickups.' : 'No waiver pickups available.'
  return <><section className={`shiva-surface shiva-top-performers${expanded ? ' shiva-leaders-expanded' : ''}`} aria-label={tab}>
    {expanded ? <h2>{tab}</h2> : <div className="shiva-leader-tabs" role="group" aria-label="Player rankings">
      {leaderTabs.map(item => <button key={item} type="button" aria-pressed={item === tab} onClick={() => select(item)}>{item}</button>)}
    </div>}
    <small className="shiva-leader-caption">{caption}</small>
    {!performers && league?.playerPoolAvailable === false && <small> · Last available waiver data</small>}
    <div onTouchStart={event => {
      const first = event.touches[0]
      touch.current = !expanded && event.touches.length === 1 ? { x: first.clientX, y: first.clientY } : null
    }} onTouchCancel={() => { touch.current = null }} onTouchEnd={event => {
      const start = touch.current
      touch.current = null
      const end = event.changedTouches[0]
      if (!start || !end) return
      const dx = end.clientX - start.x
      if (Math.abs(dx) > 44 && Math.abs(dx) > Math.abs(end.clientY - start.y) * 1.35) select(leaderTabs[dx < 0 ? 1 : 0])
    }}>
      {visible.length ? <ol className={!expanded ? 'shiva-performer-cards' : undefined} aria-label={performers ? 'Fantasy points scored' : 'Available waiver pickups'}>
        {visible.map((row, index) => <li key={row.id} style={clubStyle(row.team)} role="button" tabIndex={0} aria-label={`Open ${row.name} player page`} onClick={() => selectPlayer(row)} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); selectPlayer(row) } }}>
          {expanded && <span className="shiva-leader-rank">{index + 1}</span>}
          <FootballPortrait id={row.id} name={row.name} team={row.team} pos={row.position}/>
          <div className="shiva-leader-name"><b>{row.name}</b><small>{[row.position, row.team].filter(Boolean).join(' · ')}</small></div>
          {row.unit === 'pp' ? <strong className="iq-trend">{(row.value ?? 0) > 0 ? '+' : ''}{formatPoints(row.value)}<span>roster change<br/>in pct. points</span></strong>
            : <strong>{formatPoints(row.value)} <span>{performers ? 'PTS' : row.unit}</span></strong>}
        </li>)}
      </ol> : <p className="shiva-note">{empty}</p>}
    </div>
    {!performers && visible.some(row => row.unit === 'pp') && <small>Roster change is measured in percentage points across ESPN leagues.</small>}
    {!expanded && <footer className="shiva-leader-footer">
      <div className="shiva-leader-dots" aria-hidden="true">{leaderTabs.map(item => <i key={item} data-active={item === tab} />)}</div>
      <button type="button" className="shiva-link" aria-label={`See more ${tab.toLowerCase()}`} onClick={() => open(tab)}>See more</button>
    </footer>}
  </section>{selected && <PlayerDetailOverlay key={selected.id} player={selected} onClose={() => setSelected(null)} season={league?.league.season} week={league?.league.scoringPeriod} opponentRanks={league?.opponentRanks} />}</>
}
