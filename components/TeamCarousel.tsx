'use client'

import { useEffect, useRef, useState } from 'react'
import { openAddLeague } from '../lib/league-client'
import { homeScoringWeek, matchupPeriodForWeek, type HomePeriod } from '../lib/matchup-week'
import { useMatchupWeek } from '../lib/use-matchup-week'
import type { SavedLeague } from '../lib/types'
import { currentMatchup, formatPoints } from './MatchupScore'

function MatchupCard({ selected, open, current = false, period }: {
  selected?: SavedLeague
  open: (target: string) => void
  current?: boolean
  period: HomePeriod
}) {
  const saved = selected?.league_data
  const week = homeScoringWeek(saved, period)
  const otherSleeperWeek = saved?.league.provider === 'sleeper' && week !== saved.league.scoringPeriod
  const snapshot = useMatchupWeek(otherSleeperWeek ? selected?.id : undefined, week)
  const league = otherSleeperWeek ? snapshot?.data : saved
  const team = league?.teams.find(row => String(row.id) === String(selected?.team_id)) ?? league?.teams[0]
  const sides = league && team ? currentMatchup(league, team.id, matchupPeriodForWeek(league, week)) : null
  const first = sides?.[0]?.projection
  const second = sides?.[1]?.projection
  const probability = typeof first === 'number' && Number.isFinite(first) && typeof second === 'number' && Number.isFinite(second)
    ? Math.round(100 / (1 + Math.exp(-(first - second) / 18))) : null

  return <article className={`shiva-surface og-snapshot-card shiva-team-carousel${current ? ' og-my-matchup' : ''}`}
    aria-label={current ? 'My Teams' : undefined} aria-hidden={!current || undefined} inert={!current || undefined}>
    {league ? <>
      <header className="shiva-home-league-heading">
        <span className="shiva-home-league-emblem" aria-hidden="true">🏈</span>
        <h2>{league.league.name}</h2>
        <small>Week {week ?? '—'}</small>
      </header>
      {sides ? <div className="shiva-home-matchup">
        <div className="shiva-home-score-grid">{sides.map((side, index) => {
          const other = sides[1 - index]
          const lead = typeof side.score === 'number' && typeof other?.score === 'number' && side.score !== other.score
            ? side.score > other.score ? 'ahead' : 'behind' : undefined
          return <div className="shiva-home-score" data-lead={lead} key={side.id}>
          <span className="shiva-home-team-emblem" aria-hidden="true">
            {side.logo ? <img src={side.logo} alt="" referrerPolicy="no-referrer" />
              : side.name.split(/\s+/).slice(0, 2).map(word => word[0]).join('')}
          </span>
          <div><strong>{formatPoints(side.score)}</strong><small>{formatPoints(side.projection)}</small></div>
        </div>})}</div>
        <div className="shiva-home-prob-grid" aria-label="Estimated win probability">
          {sides.map((side, index) => {
            const pct = probability === null ? null : index === 0 ? probability : 100 - probability
            return <div key={side.id} className="shiva-home-prob">
              <span>{pct === null ? '—' : `${pct}%`}</span>
              <div className="shiva-home-prob-track">
                <i style={{ width: pct === null ? '0%' : `${pct}%`, background: pct !== null && pct >= 50 ? '#42e72d' : '#f05b60' }} />
              </div>
            </div>
          })}
        </div>
        <div className="shiva-home-team-grid">{sides.map(side => {
          const info = league.teams.find(row => String(row.id) === String(side.id))
          const record = info?.wins != null && info.losses != null ? `${info.wins}-${info.losses}` : null
          return <div key={side.id}><b>{side.name}</b><small>{[info?.owners?.join(', '), record].filter(Boolean).join(' · ')}</small></div>
        })}</div>
      </div> : <p className="shiva-note">No scheduled matchup for this period.</p>}
      <div className="shiva-match-actions">
        <button type="button" onClick={() => open('Lineup')}>My Team</button>
        <button type="button" onClick={() => open('Matchup')}>Matchup</button>
      </div>
      <small className="shiva-home-prob-note">
        {probability === null ? 'Win probability unavailable' : 'Win Prob'}
        {selected?.syncError ? ' · Last saved data' : ''}
      </small>
    </> : saved ? <p className="shiva-note">{snapshot?.error || 'Loading weekly matchup…'}</p> : <>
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
  return <>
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
    {leagues.length > 0 && <nav className="shiva-league-pagination shiva-home-dots" aria-label="Team cards">
      <div className="shiva-league-dots">{leagues.map((row, position) => {
        const offset = position - index
        return <button type="button" key={row.id}
          aria-label={`Select ${row.league_data?.league.name || row.league_name || row.nickname || 'league'}`}
          aria-current={offset === 0 ? 'true' : undefined} onClick={() => move(offset)} />
      })}</div>
    </nav>}
  </>
}
