import FootballPortrait from './FootballPortrait'
import { compareStarterSlots, slotLabel } from '../lib/starter-order'
import { useRef, useState } from 'react'
import type { LeagueRosterRow, LeagueState } from '../lib/types'
import { espnTeam } from '../lib/espnPlayers'
import { nflAbbreviation } from '../lib/game-weather'
import { currentMatchups, formatPoints as points, matchupSides } from './MatchupScore'
import type { RosterGame } from './TeamRoster'

const reserve = new Set(['BE', 'BN', 'BENCH', 'IR', 'RES', 'TAXI'])

function PlayerCell({ row, game, open, provider, ranks }: {
  ranks?: LeagueState['opponentRanks']
  provider: 'espn'|'sleeper'
  row?: LeagueRosterRow
  game?: RosterGame
  open: (row: LeagueRosterRow) => void
}) {
  if (!row) return <span className="matchup-vacancy">Open slot</span>
  const team = nflAbbreviation(row.proTeam || espnTeam(row.proTeamId))
  const myTeam = game?.teams?.find(side => nflAbbreviation(side.abbreviation) === team)
  const opponent = myTeam && game?.teams?.find(side => side !== myTeam && side.abbreviation)
  const live = game?.state === 'in' && !game.completed
  const started = live || game?.completed || game?.state === 'post' || (!game?.state && row.scoredPoints != null && row.scoredPoints !== 0)
  const position = (row.position || row.slot).toUpperCase().replace('D/ST','DST')
  const rank = opponent ? ranks?.[nflAbbreviation(opponent.abbreviation)+'/'+position] : undefined
  const difficulty = !rank ? 'unknown' : rank <= 10 ? 'tough' : rank >= 20 ? 'favorable' : 'neutral'
  const possession = live && !!team && ['QB', 'RB', 'WR', 'TE', 'K'].includes(position) && !['OUT','IR','INACTIVE','SUSPENSION','SUSPENDED','DOUBTFUL'].includes(row.injuryStatus.toUpperCase()) && nflAbbreviation(game?.possession ?? '') === team
  const marker = possession ? game.redZone ? 'red-zone' : 'possession' : undefined
  const pending = game?.date && !started && Number.isFinite(Date.parse(game.date))
    ? new Intl.DateTimeFormat('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(game.date))
    : undefined
  const matchup = opponent ? `${myTeam?.homeAway === 'away' ? '@' : 'vs '}${opponent.abbreviation}` : team
  const gameScore = started && myTeam?.score && opponent?.score ? `${myTeam.score}–${opponent.score}` : ''
  const remaining = live && game.period != null && game.period >= 1 && game.period <= 4
    && game.clockSeconds != null && Number.isFinite(game.clockSeconds)
    ? ((4 - game.period) * 900 + Math.max(0, Math.min(900, game.clockSeconds))) / 3600 : null
  // ESPN supplies the team's live projection but only pregame projections for individual players.
  const estimate = remaining != null && row.scoredPoints != null && row.projectedPoints != null
    ? row.scoredPoints + row.projectedPoints * remaining : null
  const projection = points(estimate ?? row.projectedPoints)
  const projectionLabel = estimate == null ? 'Projected fantasy points' : 'Estimated live fantasy projection'

  return <button type="button" className="matchup-player-tile" data-drive={marker} onClick={() => open(row)}>
    <span className="matchup-player-info">
      <span className="matchup-player-name">
        <FootballPortrait name={row.player} team={team} id={row.playerId} pos={row.position||row.slot} provider={provider}/>
        <b>{row.player}</b>
      </span>
      <small className="matchup-opponent"><span data-difficulty={difficulty} title={rank ? 'ESPN fantasy points allowed rank vs '+position+': '+rank : undefined}>{matchup}{rank ? ' ('+rank+')' : ''}</span></small>
      <small className="matchup-game-state">{[gameScore, started ? game?.status : pending].filter(Boolean).join(' · ') || (game ? '' : 'Schedule unavailable')}</small>
      {marker && <small className="iq-sr">{marker === 'red-zone' ? 'Red zone' : 'On offense'}</small>}
    </span>
    <span className="matchup-player-points">
      <strong aria-label={started ? 'Fantasy points scored' : 'Game not started'}>
        {started ? points(row.scoredPoints) : '—'}
      </strong>
      {projection !== '—' && <small aria-label={projectionLabel} title={projectionLabel}>
        {projection}{estimate != null ? ' Live PRJ' : ' PRJ'}
      </small>}
    </span>
  </button>
}

export default function MatchupDetail({ league, teamId, games, onPlayerOpen }: {
  league: LeagueState | null
  teamId: string | number | null
  games: RosterGame[]
  onPlayerOpen: (row: LeagueRosterRow) => void
}) {
  const [selectedIndex, setSelectedIndex] = useState<number>()
  const touchStart = useRef<{ x: number; y: number } | null>(null)
  const matches = league ? currentMatchups(league) : []
  const ownMatchIndex = matches.findIndex(match => [match.homeTeamId, match.awayTeamId].some(id => String(id) === String(teamId)))
  const index = Math.min(selectedIndex ?? Math.max(0, ownMatchIndex), matches.length - 1)
  const selected = matches[index]
  const sides = league && selected ? matchupSides(league, selected, teamId) : null
  if (!league || !sides) return <p className="empty-state">{league ? 'No matchup is scheduled for your team in this period.' : 'Connect a league to see your matchup.'}</p>
  const lineups = sides.map(side => league.roster.filter(row => String(row.teamId) === String(side.id) && !reserve.has(row.slot)))
  const slots = [...new Set([...league.league.rosterSlots, ...lineups.flatMap(rows => rows.map(row => row.slot))])]
    .filter(slot => !reserve.has(slot)).sort(compareStarterSlots)
  const gameByTeam = new Map(games.flatMap(game => (game.teams ?? []).map(team => [nflAbbreviation(team.abbreviation), game] as const)))
  const playerGame = (row?: LeagueRosterRow) => row && gameByTeam.get(nflAbbreviation(row.proTeam || espnTeam(row.proTeamId)))
  const [left, right] = sides
  const chance = left.projection == null || right.projection == null ? null
    : Math.round(100 / (1 + Math.exp(-(left.projection - right.projection) / 18)))
  const probabilityLabel = chance === null ? 'Win probability unavailable' : `Estimated win probability. ${left.name} ${chance}%. ${right.name} ${100 - chance}%.`
  return <div className="shiva-matchup-detail matchup-live" onTouchStart={event => {
    const touch = event.touches[0]
    touchStart.current = matches.length > 1 && event.touches.length === 1
      ? { x: touch.clientX, y: touch.clientY } : null
  }} onTouchCancel={() => { touchStart.current = null }} onTouchEnd={event => {
    const start = touchStart.current
    touchStart.current = null
    const touch = event.changedTouches[0]
    if (!start || !touch) return
    const x = touch.clientX - start.x
    const y = touch.clientY - start.y
    if (Math.abs(x) > 44 && Math.abs(x) > Math.abs(y) * 1.35) {
      setSelectedIndex((index + (x < 0 ? 1 : -1) + matches.length) % matches.length)
    }
  }}>
    <section className="matchup-scoreboard" aria-label="Matchup score">
      <header><h2>Week {league.league.scoringPeriod ?? league.league.matchupPeriod}</h2>
      </header>
      <div className="matchup-teams">
        {sides.map(side => {
          const team = league.teams.find(item => String(item.id) === String(side.id))
          const record = team?.wins != null && team.losses != null ? `${team.wins}–${team.losses}` : ''
          return <div key={side.id} className="matchup-score-team">
            <span className="matchup-team-avatar" aria-hidden="true">{team?.logo
              ? <img src={team.logo} alt="" referrerPolicy="no-referrer" />
              : side.name.split(/\s+/).slice(0, 2).map(word => word[0]).join('')}</span>
            <div className="matchup-team-totals"><strong>{points(side.score)}</strong>
              <small>{points(side.projection)} PRJ</small></div>
            <b>{side.name}</b>
            <small>{[team?.owners.join(', '), record].filter(Boolean).join(' · ')}</small>
          </div>
        })}
      </div>
      <div className="matchup-win" aria-label={probabilityLabel}>
        <div>
          {chance !== null && <strong className={chance >= 50 ? 'favored' : 'underdog'}>{chance}%</strong>}
          <span title="Estimate based on ESPN team projections, not an ESPN win probability">Win Prob</span>
          {chance !== null && <strong className={chance <= 50 ? 'favored' : 'underdog'}>{100 - chance}%</strong>}
        </div>
        {chance !== null && <div className="matchup-win-track" aria-hidden="true">
          <i className={chance >= 50 ? 'favored' : 'underdog'} style={{ width: `${chance}%` }} />
          <i className={chance <= 50 ? 'favored' : 'underdog'} style={{ width: `${100 - chance}%` }} />
        </div>}
      </div>
    </section>
    {matches.length > 1 && <nav className="shiva-league-pagination matchup-pagination" aria-label="Matchups this week">
      <div className="shiva-league-dots">{matches.map((match, position) => {
        const [firstTeam, secondTeam] = matchupSides(league, match, teamId)
        return <button type="button" key={`${match.homeTeamId}:${match.awayTeamId}`}
          aria-label={`${firstTeam.name} vs ${secondTeam.name}`}
          aria-current={position === index ? 'true' : undefined} onClick={() => setSelectedIndex(position)} />
      })}</div>
    </nav>}
    <section className="matchup-lineups" aria-label="Starting lineups">
      <header><h2>Starting Lineups</h2><small>PTS / PRJ</small></header>
      {slots.flatMap(slot => {
        const [first, second] = lineups.map(rows => rows.filter(row => row.slot === slot))
        const assigned = league.league.rosterSlots.filter(item => item === slot).length
        return Array.from({ length: Math.max(first.length, second.length, assigned) }, (_, index) =>
          <div className="shiva-match-row matchup-live-row" key={`${slot}-${index}`}>
            <PlayerCell ranks={league.opponentRanks} provider={league.league.provider} row={first[index]} game={playerGame(first[index])} open={onPlayerOpen} />
            <span className="matchup-position">{slotLabel(slot)}</span>
            <PlayerCell ranks={league.opponentRanks} provider={league.league.provider} row={second[index]} game={playerGame(second[index])} open={onPlayerOpen} />
          </div>)
      })}
    </section>
    <details className="matchup-key"><summary>Matchup indicators</summary><p><span data-difficulty="tough">Red opponent: 1–10</span> · <span data-difficulty="neutral">Neutral: 11–19</span> · <span data-difficulty="favorable">Green opponent: 20–32</span>. ESPN fantasy points allowed by position; no rank means unavailable.</p><p>Gold: team has possession. Red row: team is in the red zone. Live player projections and win probability are estimates.</p></details>
  </div>
}
