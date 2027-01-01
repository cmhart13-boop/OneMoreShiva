'use client'

import { useMemo, type ReactNode } from 'react'
import { activateLeague } from '../lib/league-client'
import type { HomePeriod } from '../lib/matchup-week'
import { orderHomeLeagues } from '../lib/home-league-order'
import TeamOverview from './TeamOverview'
import WeeklyRankings from './WeeklyRankings'
import PlayoffPush from './PlayoffPush'
import ShivaMoves from './ShivaMoves'
import type { Player, SavedLeague } from '../lib/types'

export default function HomeDashboard({ open, openLeague, leagues, activeId, players, playerWeek, playerError, leagueError, leaders, period, children }: {
  open: (target: string) => void
  openLeague: (league: SavedLeague, target: string) => void
  leagues: SavedLeague[]
  activeId: string
  players: Player[]
  playerWeek?: number | null
  playerError?: string
  leagueError?: string
  leaders: ReactNode
  period: HomePeriod
  children?: ReactNode
}) {
  const orderedLeagues = useMemo(() => orderHomeLeagues(leagues), [leagues])
  const selected = orderedLeagues.find(item => item.id === activeId) ?? orderedLeagues[0]
  const league = selected?.league_data
  const week = league?.league.scoringPeriod
  const team = league?.teams.find(team => String(team.id) === String(selected?.team_id))

  return <section className="shiva-dashboard" aria-label="League dashboard">
    <div className="shiva-dashboard-grid og-snapshot-page si-dashboard">
      <ShivaMoves leagues={orderedLeagues} openLeague={openLeague} />
      <TeamOverview period={period} leagues={orderedLeagues} activeId={activeId} open={open} openLeague={openLeague} error={leagueError} />
      {leagues.length > 0 && <>
      <section className="home-weekly-section" aria-label="Advice for selected league">
        <label className="home-insight-scope"><span>Weekly advice</span>
          <select aria-label="League for weekly advice" value={selected?.id ?? ''} onChange={event => {
            const row = orderedLeagues.find(item => item.id === event.target.value)
            if (row?.league_data) activateLeague(row.league_data, row.team_id, row.id)
          }}>
            {orderedLeagues.map(row => <option key={row.id} value={row.id} disabled={!row.league_data}>{row.nickname || row.league_name || row.league_data?.league.name || row.league_id}</option>)}
          </select>
        </label>
        <PlayoffPush key={selected?.id} league={league} teamId={team?.id} syncError={selected?.syncError || leagueError} open={open}
          scopeLabel={`${selected?.nickname || selected?.league_name || league?.league.name || 'Selected league'}${team?.name ? ` · ${team.name}` : ' · Choose your team in Leagues'}`} />
      </section>
      <section className="home-history-section" aria-labelledby="home-history-heading">
        <h2 id="home-history-heading">League insights</h2>
        <p>Your league's story, beyond this week's lineup.</p>
        <div className="home-history-links">
          <button type="button" aria-label="League History" onClick={() => open('League History')}><b>League history</b><span>Records, results, and rivalries.</span><small>Explore history →</small></button>
          <button type="button" onClick={() => open('Shiva Dynasties')}><b>Dynasties</b><span>Championship runs, by league.</span><small>Explore dynasties →</small></button>
        </div>
      </section>
      {leaders}
      {children}
      <details className="shiva-home-insights">
        <summary>Player insights</summary>
        <div className="shiva-insights-grid">
          <WeeklyRankings players={players} week={playerWeek ?? week} league={league} error={playerError} onAll={() => open('Players')} />
        </div>
      </details>
      </>}
    </div>
  </section>
}
