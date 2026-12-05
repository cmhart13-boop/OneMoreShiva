'use client'

import { useState } from 'react'
import { analyzeLineup } from '../lib/lineup-assist'
import { openAddLeague } from '../lib/league-client'
import type { LeagueState, Player } from '../lib/types'
import { currentMatchup, formatPoints } from './MatchupScore'

const signed = (value: number) => `${value >= 0 ? '+' : '−'}${Math.abs(value).toFixed(1)}`

export default function LineupAssist({ league, teamId, players, week }: {
  league: LeagueState | null
  teamId?: string | number | null
  players: Player[]
  week: number | null
}) {
  const [showAll, setShowAll] = useState(false)
  const team = league?.teams.find(item => String(item.id) === String(teamId)) ?? league?.teams[0]
  if (!league || !team) return <section className="shiva-surface">
    <h1>Shiva Assist</h1>
    <p className="shiva-note">Connect your league to compare your starters with your highest-projected lineup.</p>
    <button className="shiva-primary" onClick={openAddLeague}>Connect League</button>
  </section>

  const roster = league.roster.filter(row => String(row.teamId) === String(team.id))
  const scoreWeek = league.league.scoringPeriod
  const sourceById = new Map(players.map(player => [player.espnId || player.id, player.projectedPoints]))
  const sourceByName = new Map(players.map(player => [player.name.toLowerCase(), player.projectedPoints]))
  const useLeagueScores = roster.some(row => row.projectedPoints != null)
  const useWeeklyScores = !useLeagueScores && week != null && week > 0 && week === scoreWeek
  const analysis = analyzeLineup(league.league.rosterSlots, roster, row => {
    if (useLeagueScores) return row.projectedPoints
    if (!useWeeklyScores) return null
    return league.league.provider === 'espn' ? sourceById.get(row.playerId) : sourceByName.get(row.player.toLowerCase())
  })
  const opponent = currentMatchup(league, team.id)?.[1]
  const change = analysis?.currentTotal == null ? null : analysis.suggestedTotal - analysis.currentTotal
  const rival = useLeagueScores && analysis?.openSlots === 0 ? opponent?.projection : null
  const flips = change != null && rival != null && analysis?.currentTotal != null
    && analysis.currentTotal <= rival && analysis.suggestedTotal > rival
  const gap = analysis?.currentTotal != null && rival != null ? rival - analysis.currentTotal : null
  const singleMove = gap != null && gap >= 0
    ? analysis?.singleSwaps.find(swap => Math.round((swap.gain - gap) * 1000) > 0)
    : undefined
  const changes = analysis?.rows.filter(row => row.from?.playerId !== row.to?.playerId) ?? []
  const espnLineupUrl = league.league.provider === 'espn'
    && (teamId == null || String(team.id) === String(teamId))
    && /^\d+$/.test(league.league.id) && /^\d+$/.test(String(team.id))
    ? `https://fantasy.espn.com/football/team?${new URLSearchParams({
      leagueId: league.league.id,
      teamId: String(team.id),
      seasonId: String(league.league.season),
    })}`
    : null
  const openEspnLineup = espnLineupUrl && <a className="shiva-primary shiva-assist-espn" href={espnLineupUrl}>
    Open my lineup in ESPN <span aria-hidden="true">↗</span>
  </a>

  return <section className="shiva-assist">
    <header><h1>Shiva Assist</h1><p className="shiva-note">{team.name}{scoreWeek ? ` · Week ${scoreWeek}` : ''}</p></header>
    {analysis ? <>
      <section className="shiva-surface shiva-assist-summary">
        <h2>{flips ? 'Projected matchup flip' : 'Lineup What-If'}</h2>
        <div className="shiva-assist-scores">
          <div><small>Current lineup</small><strong>{formatPoints(analysis.currentTotal)}</strong></div>
          <div><small>Best with available projections</small><strong>{formatPoints(analysis.suggestedTotal)}</strong></div>
        </div>
        {change != null && <b className="shiva-assist-impact">{signed(change)} projected pts</b>}
        {rival != null && <p className="shiva-note">{opponent?.name} is projected for {formatPoints(rival)}.</p>}
        {!useLeagueScores && <p className="shiva-note">Uses ESPN default projections. Your league scoring may differ.</p>}
        {analysis.missing > 0 && <p className="shiva-note">{analysis.missing} {analysis.missing === 1 ? 'player has' : 'players have'} no projection in this view.</p>}
        {analysis.openSlots > 0 && <p className="shiva-note">{analysis.openSlots} projected lineup {analysis.openSlots === 1 ? 'slot is' : 'slots are'} open.</p>}
      </section>
      {singleMove && <section className="shiva-surface shiva-assist-summary">
        <h2>One move to take the projected lead</h2>
        <p className="shiva-note">Start {singleMove.to.player} over {singleMove.from.player} at {singleMove.slot}.</p>
        <b className="shiva-assist-impact">{signed(singleMove.gain)} pts · {formatPoints(analysis.currentTotal! + singleMove.gain)} projected</b>
        {openEspnLineup}
      </section>}
      <section className="shiva-surface">
        <div className="shiva-assist-row shiva-assist-heading">
          <h2>Projected Lineup</h2>
          <button className="shiva-link" onClick={() => setShowAll(value => !value)}>{showAll ? 'Show changes' : 'Show all slots'}</button>
        </div>
        {!showAll && !changes.length && <p className="shiva-note">Your current lineup matches the highest projection available.</p>}
        {(showAll ? analysis.rows : changes).map((row, index) => <div key={index}
          className={`shiva-assist-row${row.from?.playerId !== row.to?.playerId ? ' changed' : ''}`}>
          <span>{row.slot}</span>
          <div><small>Current</small><b>{row.from?.player || 'Open slot'}</b><small>{formatPoints(row.fromPoints)}</small></div>
          <div><small>What-if</small><b>{row.to?.player || 'Open slot'}</b><small>{formatPoints(row.toPoints)}</small></div>
        </div>)}
        <p className="shiva-note">Projection sandbox. Check injuries and locked slots before making changes.</p>
        {!singleMove && openEspnLineup}
      </section>
    </> : <section className="shiva-surface">
      <p className="shiva-note">This roster needs starting slots and weekly projections to run the what-if.</p>
      {openEspnLineup}
    </section>}
  </section>
}
