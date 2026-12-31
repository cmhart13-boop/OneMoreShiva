'use client'

import { useEffect, useRef, useState } from 'react'
import { openAddLeague } from '../lib/league-client'
import { homeScoringWeek, matchupPeriodForWeek, type HomePeriod } from '../lib/matchup-week'
import { useMatchupWeek } from '../lib/use-matchup-week'
import type { SavedLeague } from '../lib/types'
import { currentMatchup, formatPoints, winProbability } from './MatchupScore'

function TeamEmblem({ logo, name }: { logo?: string | null; name: string }) {
  const [failedLogo, setFailedLogo] = useState('')
  return <span className="shiva-home-team-emblem" aria-hidden="true">
    {logo && failedLogo !== logo ? <img src={logo} alt="" referrerPolicy="no-referrer" onError={() => setFailedLogo(logo)} />
      : name.trim().split(/\s+/).slice(0, 2).map(word => Array.from(word)[0]).join('')}
  </span>
}

function MatchupCard({ selected, open, current = false, period }: {
  selected?: SavedLeague
  open: (target: string) => void
  current?: boolean
  period: HomePeriod
}) {
  const saved = selected?.league_data
  const week = homeScoringWeek(saved, period)
  const otherProviderWeek = !!saved && ['sleeper', 'yahoo'].includes(saved.league.provider) && week !== saved.league.scoringPeriod
  const snapshot = useMatchupWeek(otherProviderWeek ? selected?.id : undefined, week)
  const league = otherProviderWeek ? snapshot?.data : saved
  const team = league?.teams.find(row => String(row.id) === String(selected?.team_id)) ?? league?.teams[0]
  const sides = league && team ? currentMatchup(league, team.id, matchupPeriodForWeek(league, week)) : null
  const probability = winProbability(sides?.[0]?.projection, sides?.[1]?.projection)

  return <article className={`shiva-surface shiva-team-carousel si-match-card${current ? ' og-my-matchup' : ''}`}
    aria-label={current ? 'My Teams' : undefined} aria-hidden={!current || undefined} inert={!current || undefined}>
    {league ? <>
      <header className="shiva-home-league-heading">
        <h2>{league.league.name}</h2>
        <small>Week {week ?? '—'}</small>
      </header>
      {sides ? <div className="shiva-home-matchup">
        <div className="shiva-home-score-grid">{sides.map(side => {
          const info = league.teams.find(row => String(row.id) === String(side.id))
          const record = info?.wins != null && info.losses != null ? `${info.wins}–${info.losses}` : null
          return <div className="shiva-home-score" key={side.id}>
            <TeamEmblem logo={side.logo} name={side.name} />
            <div className="si-team-label"><b>{side.name}</b>
              <small>{[info?.owners?.join(', '), record].filter(Boolean).join(' · ')}</small>
            </div>
            <div className="si-values">
              <strong aria-label={`${formatPoints(side.score)} points`}>{formatPoints(side.score)}</strong>
              <small>PRJ {formatPoints(side.projection)}</small>
            </div>
          </div>
        })}</div>
        {probability != null ? <div className="si-chance" role="img"
          aria-label={`Estimated win probability, ${sides[0].name} ${probability}%, ${sides[1].name} ${100 - probability}%`}>
          <div className="si-chance-label"><b>You {probability}%</b><span>Est. win probability</span><b>Opp. {100 - probability}%</b></div>
          <div className="shiva-home-prob-track" aria-hidden="true">
            {[probability, 100 - probability].map((value, index) => <i key={index}
              style={{ width: value + '%', background: value >= 50 ? '#42cd87' : '#f36a71' }} />)}
          </div>
        </div> : <small className="shiva-home-prob-note">Win probability unavailable</small>}
      </div> : <p className="shiva-note">{team && <b>{team.name} · </b>}No scheduled matchup for this period.</p>}
      <div className="shiva-match-actions">
        <button type="button" onClick={() => open('Lineup')}>My Team</button>
        <button type="button" onClick={() => open('Matchup')}>Matchup</button>
      </div>
      {selected?.syncError && <small className="shiva-home-prob-note" role="status">Showing last saved scores</small>}
    </> : selected ? <p className="shiva-note" role="status">{selected.syncError || snapshot?.error || 'Loading your saved matchup…'}</p> : <>
      <p className="shiva-note">Connect your league to see your matchup.</p>
      <button className="shiva-primary" type="button" onClick={openAddLeague}>Connect League</button>
    </>}
  </article>
}

const transitionTime = 260

export default function TeamCarousel({ leagues, selected, open, select, period }: {
  leagues: SavedLeague[]
  period: HomePeriod
  selected?: SavedLeague
  open: (target: string) => void
  select: (row: SavedLeague) => void
}) {
  const [drag, setDrag] = useState(0)
  const [slide, setSlide] = useState<{ offset: number; direction: number } | null>(null)
  const gesture = useRef<{ x: number; y: number; axis?: 'x' | 'y' } | null>(null)
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  const index = Math.max(0, leagues.findIndex(league => league.id === selected?.id))
  const at = (offset: number) => leagues[(index + offset + leagues.length) % leagues.length]

  function move(offset: number, direction = Math.sign(offset)) {
    if (slide || !offset || leagues.length < 2) return
    const next = at(offset)
    const finish = () => {
      setDrag(0)
      setSlide(null)
      select(next)
    }
    if (!next?.league_data) {
      setDrag(0)
      return
    }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      finish()
      return
    }
    setSlide({ offset, direction })
    timer.current = window.setTimeout(finish, transitionTime)
  }

  const translation = slide ? `${-100 * slide.direction}%` : `${drag}px`
  return <div className="si-match-deck">
    <div className="shiva-carousel-viewport" onTouchStart={event => {
      const touch = event.touches[0]
      gesture.current = !slide && leagues.length > 1 && event.touches.length === 1
        ? { x: touch.clientX, y: touch.clientY } : null
    }} onTouchMove={event => {
      const start = gesture.current
      if (!start || event.touches.length !== 1) return
      const x = event.touches[0].clientX - start.x
      const y = event.touches[0].clientY - start.y
      if (!start.axis && Math.max(Math.abs(x), Math.abs(y)) > 8) start.axis = Math.abs(x) > Math.abs(y) ? 'x' : 'y'
      if (start.axis === 'x') {
        const width = event.currentTarget.clientWidth
        setDrag(Math.max(-width, Math.min(width, x)))
      }
    }} onTouchCancel={() => {
      gesture.current = null
      setDrag(0)
    }} onTouchEnd={event => {
      const start = gesture.current
      gesture.current = null
      if (!start) return
      const x = event.changedTouches[0].clientX - start.x
      const y = event.changedTouches[0].clientY - start.y
      if (start.axis !== 'y' && Math.abs(x) > 44 && Math.abs(x) > Math.abs(y) * 1.35) move(x < 0 ? 1 : -1)
      else setDrag(0)
    }}>
      <div className="shiva-carousel-track" data-moving={Boolean(drag || slide)}
        style={{ transform: `translate3d(${translation}, 0, 0)`, transitionDuration: slide ? `${transitionTime}ms` : undefined }}>
        {leagues.length > 1 && <div className="shiva-carousel-neighbor previous">
          <MatchupCard period={period} selected={at(slide?.direction === -1 ? slide.offset : -1)} open={open} />
        </div>}
        <MatchupCard period={period} selected={selected} open={open} current />
        {leagues.length > 1 && <div className="shiva-carousel-neighbor next">
          <MatchupCard period={period} selected={at(slide?.direction === 1 ? slide.offset : 1)} open={open} />
        </div>}
      </div>
    </div>
    {leagues.length > 1 && <nav className="shiva-league-pagination shiva-home-dots" aria-label="Team cards">
      <div className="shiva-league-dots">{leagues.map((_, position) => {
        const offset = position - Math.floor((leagues.length - 1) / 2)
        const row = at(offset)
        return <button type="button" key={row.id}
          aria-label={`Select ${row.league_data?.league.name || row.league_name || row.nickname || 'league'}`}
          aria-current={offset === 0 ? 'true' : undefined} onClick={() => move(offset)} />
      })}</div>
    </nav>}
  </div>
}
