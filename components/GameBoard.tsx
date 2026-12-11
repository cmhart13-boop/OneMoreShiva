'use client'

import {clubLogo} from './FootballPortrait'
import { useEffect, useState } from 'react'

type Side = { abbreviation: string; displayName: string; homeAway: string; logo?: string; score: string }
function TeamLogo({ team }: { team: Side }) {
  const url = team.logo || clubLogo(team.abbreviation || '')
  const [failedUrl, setFailedUrl] = useState('')
  return url && failedUrl !== url
    ? <img src={url} alt="" width="36" height="36" onError={() => setFailedUrl(url)} />
    : <i aria-hidden="true">{team.abbreviation}</i>
}
export type ScoreGame = { id: string; name: string; date: string; state?: string; status: string; detail: string; completed: boolean;
  possession?: string | null; redZone?: boolean; fieldPosition?: number | null; spot?: string; downDistance?: string;
  period?: number | null; clockSeconds?: number | null; clockText?: string; clockRunning?: boolean; teams: Side[] }

function Clock({ game, received }: { game: ScoreGame; received: number }) {
  const [now, setNow] = useState(Date.now)
  const ticking = game.state === 'in' && game.clockRunning === true && game.clockSeconds != null && !/half|delay|suspend|end of|timeout|warning/i.test(game.status)
  useEffect(() => { if (!ticking) return; const id = window.setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id) }, [ticking])
  if (game.state !== 'in' || !game.period || /half|delay|suspend|end of|timeout|warning/i.test(game.status)) return <>{game.status || game.detail}</>
  const s = ticking ? Math.max(0, game.clockSeconds! - Math.min(15, Math.max(0, Math.floor((now-received)/1000)))) : game.clockSeconds
  const clock = s == null ? game.clockText : Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2,'0')
  return <>{game.period > 4 ? 'OT' : 'Q' + game.period}{clock ? ' · ' + clock : ''}</>
}

export default function GameBoard({ games, received, error }: {games: ScoreGame[]; received: number; error: string}) {
  const [chosen, setChosen] = useState('')
  const game = games.find(g => g.id === chosen) || games.find(g => g.state === 'in') || games.find(g => g.state === 'pre') || games[0]
  if (!game) return <section className="iq-gameboard" aria-label="NFL game tracker">
    <div className="iq-board-head"><h2>NFL Scoreboard</h2></div>
    <p role="status">{error || 'No games listed.'}</p>
  </section>
  const away = game.teams.find(t => t.homeAway === 'away'), home = game.teams.find(t => t.homeAway === 'home')
  const live = game.state === 'in' && !game.completed
  const final = game.completed || game.state === 'post'
  const offense = live ? game.teams.find(t => t.abbreviation === game.possession) : null
  const spot = game.fieldPosition
  return <section className="iq-gameboard" aria-label="NFL game tracker">
    <div className="iq-board-head"><h2>NFL Scoreboard</h2><label><span className="iq-sr">Choose NFL game</span><select value={game.id} onChange={e => setChosen(e.target.value)}>{games.map(g => <option key={g.id} value={g.id}>{[g.teams.find(t=>t.homeAway==='away')?.abbreviation,g.teams.find(t=>t.homeAway==='home')?.abbreviation].filter(Boolean).join(' @ ') || g.name}{g.state==='in' ? ' · LIVE' : ''}</option>)}</select></label></div>
    <div className="iq-game-status">
      <b data-live={live}>{live ? 'LIVE' : final ? 'FINAL' : 'UPCOMING'}</b>
      {(!final || !/^final$/i.test(game.status || game.detail)) && <span><Clock game={game} received={received}/></span>}
    </div>
    <div className="iq-score-lines">{[away,home].map(team => team && <div className="iq-score-line" data-redzone={offense === team && game.redZone} key={team.homeAway} data-ball={offense === team}>
      <TeamLogo team={team}/>
      <div><strong>{team.displayName || team.abbreviation}</strong>
        {offense === team && <span>{game.redZone ? 'Red zone' : 'Possession'}</span>}</div><b>{game.state === 'pre' ? '—' : team.score || '—'}</b></div>)}</div>
    {live && <div className="iq-drive"><div className="iq-pitch" role="img" aria-label={offense && spot != null ? offense.displayName + ' ball at ' + (game.spot || game.downDistance) : 'Field position unavailable'}>
      <i>{away?.abbreviation}</i><div className="iq-turf"><div className="iq-yard-labels">{[10,30,50,30,10].map((n,i)=><span key={i}>{n}</span>)}</div>
      {offense && spot != null && <div className="iq-ball" style={{left:spot+'%'}}><svg viewBox="0 0 30 20" aria-hidden="true"><path d="M1 10Q15-6 29 10Q15 26 1 10Z" fill="#8a4026" stroke="white" strokeWidth="2"/><path d="M10 10h10m-8-2v4m3-4v4m3-4v4" stroke="white" strokeWidth="1.3"/></svg></div>}</div><i>{home?.abbreviation}</i></div>
      <p>{[offense && offense.abbreviation+' ball', game.downDistance || game.spot, offense && game.redZone && 'Red zone'].filter(Boolean).join(' · ') || 'Waiting for the next drive update.'}{offense && spot == null ? ' · Ball spot pending' : ''}</p></div>}
    {error && <p role="status">{error}</p>}
  </section>
}
