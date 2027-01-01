'use client'

import { useEffect, useState } from 'react'
import { espnTeam } from '../lib/espnPlayers'
import { nflAbbreviation } from '../lib/game-weather'
import type { ScoreGame } from './GameBoard'
import { analyzeLineup } from '../lib/lineup-assist'
import { openAddLeague, selectedLeagueTeamId } from '../lib/league-client'
import type { LeagueState, LeagueRosterRow, Player } from '../lib/types'
import { currentMatchup, formatPoints } from './MatchupScore'

const signed = (value: number) => `${value >= 0 ? '+' : '−'}${Math.abs(value).toFixed(1)}`

export default function LineupAssist({ league, teamId, players, week, open }: {
  open?: (target: string, prompt?: string) => void
  league: LeagueState | null
  teamId?: string | number | null
  players: Player[]
  week: number | null
}) {
  const [showAll, setShowAll] = useState(false)
  const season = league?.league.season
  const scoreWeek = league?.league.scoringPeriod
  const [games, setGames] = useState<ScoreGame[] | null>(null)
  useEffect(() => {
    setGames(null)
    if (!season || !scoreWeek) { setGames([]); return }
    const controller = new AbortController()
    const load = async () => {
      try {
        const response = await fetch(`/api/scoreboard?week=${scoreWeek}&season=${season}`, { signal: controller.signal })
        const data = await response.json()
        if (!response.ok || !Array.isArray(data.games)) throw new Error('Schedule unavailable')
        if (!controller.signal.aborted) setGames(previous => data.games.length ? data.games : previous ?? [])
      } catch {
        if (!controller.signal.aborted) setGames(previous => previous ?? [])
      }
    }
    void load()
    const timer = window.setInterval(load, 60000)
    return () => { controller.abort(); window.clearInterval(timer) }
  }, [season, scoreWeek])
  const selectedTeamId = selectedLeagueTeamId(league, teamId)
  const team = selectedTeamId == null ? undefined : league?.teams.find(item => String(item.id) === String(selectedTeamId))
  if (!league) return <section className="shiva-surface">
    <p className="shiva-note">Connect your league to compare your starters with your highest-projected lineup.</p>
    <button className="shiva-primary" onClick={openAddLeague}>Connect League</button>
  </section>
  if (!team) return <section className="shiva-surface">
    <h2>Choose your team</h2>
    <p className="shiva-note">Choose your team in Leagues to compare your starters and review lineup options.</p>
    {open && <button type="button" className="shiva-primary" onClick={() => open('League')}>Choose your team</button>}
  </section>

  const roster = league.roster.filter(row => String(row.teamId) === String(team.id))
  if (games === null) return <section className="shiva-surface"><p role="status" className="shiva-note">Checking kickoff times…</p></section>
  const locked = new Set(games.filter(game => game.completed || game.state === 'in' || game.state === 'post'
    || Date.parse(game.date) <= Date.now()).flatMap(game => game.teams.map(side => nflAbbreviation(side.abbreviation))))
  const upcoming = new Set(games.filter(game => game.state === 'pre' && !game.completed && Date.parse(game.date) > Date.now())
    .flatMap(game => game.teams.map(side => nflAbbreviation(side.abbreviation))))
  const club = (row: LeagueRosterRow) => nflAbbreviation(row.proTeam || espnTeam(row.proTeamId))
  const movable = (row: LeagueRosterRow) => !locked.has(club(row)) && (!games.length || upcoming.has(club(row)))
  const inactive = (row: LeagueRosterRow) => /^(OUT|INACTIVE|IR|SUSPENSION|SUSPENDED|PUP)$/i.test(row.injuryStatus)
  const sourceById = new Map(players.map(player => [player.espnId || player.id, player.projectedPoints]))
  const sourceByName = new Map(players.map(player => [player.name.toLowerCase(), player.projectedPoints]))
  const useLeagueScores = roster.some(row => row.projectedPoints != null)
  const useWeeklyScores = !useLeagueScores && week != null && week > 0 && week === scoreWeek
  const analysis = !useLeagueScores && !useWeeklyScores ? null : analyzeLineup(league.league.rosterSlots, roster, row => {
    if (movable(row) && inactive(row)) return /^(BE|BN|BENCH)$/i.test(row.slot) ? null : 0
    if (useLeagueScores) return row.projectedPoints
    if (!useWeeklyScores) return null
    return league.league.provider === 'espn' ? sourceById.get(row.playerId) : sourceByName.get(row.player.toLowerCase())
  }, roster.some(row => !movable(row)) ? movable : undefined)
  const opponent = currentMatchup(league, team.id)?.[1]
  const change = analysis?.currentTotal == null ? null : analysis.suggestedTotal - analysis.currentTotal
  const rival = useLeagueScores && analysis?.openSlots === 0 ? opponent?.projection : null
  const flips = change != null && rival != null && analysis?.currentTotal != null
    && analysis.currentTotal <= rival && analysis.suggestedTotal > rival
  const gap = analysis?.currentTotal != null && rival != null ? rival - analysis.currentTotal : null
  const singleMove = gap != null && gap >= 0
    ? analysis?.singleSwaps.find(swap => movable(swap.from) && movable(swap.to) && !inactive(swap.to) && Math.round((swap.gain - gap) * 1000) > 0)
    : undefined
  const changes = analysis?.rows.filter(row => row.from?.playerId !== row.to?.playerId) ?? []
  const espnLineupUrl = league.league.provider === 'espn'
    && selectedTeamId != null && String(team.id) === String(selectedTeamId)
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
    {analysis ? <>
      <section className="shiva-surface shiva-assist-summary">
        {!games.length && <p className="shiva-note">Kickoff times unavailable. These comparisons use projections only.</p>}
        <h2>{flips ? 'Projected matchup flip' : 'Lineup What-If'}</h2>
        <div className="shiva-assist-scores">
          <div><small>Current</small><strong>{formatPoints(analysis.currentTotal)}</strong></div>
          <div><small>Suggested</small><strong>{formatPoints(analysis.suggestedTotal)}</strong></div>
          {change != null && <div><small>Change</small><strong>{signed(change)}</strong></div>}
        </div>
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
          <h2>{showAll ? 'Lineup' : 'Changes'}</h2>
          <button className="shiva-link" onClick={() => setShowAll(value => !value)}>{showAll ? 'Show changes' : 'Show all slots'}</button>
        </div>
        {!showAll && !changes.length && <p className="shiva-note">Your current lineup matches the highest projection available.</p>}
        {(showAll || changes.length > 0) && <div className="shiva-assist-row si-assist-labels">
          <span>Slot</span><small>Current</small><small>Suggested</small>
        </div>}
        {(showAll ? analysis.rows : changes).map((row, index) => <div key={index}
          className={`shiva-assist-row${row.from?.playerId !== row.to?.playerId ? ' changed' : ''}`}>
          <span>{row.slot}</span>
          <div><b>{row.from?.player || 'Open slot'}</b><small>{formatPoints(row.fromPoints)}</small></div>
          <div><b>{row.to?.player || 'Open slot'}</b><small>{formatPoints(row.toPoints)}</small></div>
        </div>)}
        <p className="shiva-note">{locked.size ? 'Players whose games have started stay in place.' : 'Check injuries and kickoff times before making changes.'} No lineup changes are submitted.</p>
        {open && changes.length > 0 && <button className="shiva-link" onClick={() => open('Ask Shiva',
          `Review these changes for ${team.name}${scoreWeek ? ' in Week ' + scoreWeek : ''}. ${changes.map(row => row.slot + ' — ' + (row.from?.player || 'Open') + ' to ' + (row.to?.player || 'Open')).join(', ')}. What should I consider?`
        )}>Ask Shiva about these changes →</button>}
        {!singleMove && openEspnLineup}
      </section>
    </> : <section className="shiva-surface">
      <p className="shiva-note">This roster needs starting slots and weekly projections to run the what-if.</p>
      {openEspnLineup}
    </section>}
  </section>
}
