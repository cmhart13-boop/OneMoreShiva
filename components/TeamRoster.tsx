import { compareStarterSlots } from '../lib/starter-order'
import { useLayoutEffect, useRef } from 'react'
import type { LeagueRosterRow, LeagueState, SavedLeague } from '../lib/types'
import { currentMatchup, formatPoints, lineupPosition, offensiveDrive, liveProjection } from './MatchupScore'
import FootballPortrait from './FootballPortrait'
import { nflAbbreviation } from '../lib/game-weather'

export type RosterGame = {
  date?: string
  status?: string
  state?: string
  completed?: boolean
  period?: number | null
  clockSeconds?: number | null
  possession?: string | null
  redZone?: boolean
  teams?: Array<{ abbreviation: string; homeAway: string; logo?: string; score?: string }>
}

type Props = {
  league: LeagueState
  roster: LeagueRosterRow[]
  teamId: string | number | null
  savedLeagues: SavedLeague[]
  activeSavedId: string
  games: RosterGame[]
  proTeams: Record<number, string>
  onLeagueChange: (id: string) => void
  onTeamChange: (id: string) => void
  onPlayerOpen: (row: LeagueRosterRow) => void
  showSelectors?: boolean
  onOpen?: (target: string) => void
}

const reserveSlots = new Set(['BE', 'BN', 'BENCH', 'IR', 'RES', 'TAXI'])
const kickoffFormat = new Intl.DateTimeFormat('en-US', {
  weekday: 'short', hour: 'numeric', minute: '2-digit',
})

function lineupRows(roster: LeagueRosterRow[], { rosterSlots }: LeagueState['league']) {
  const playersBySlot = new Map<string, LeagueRosterRow[]>()
  for (const row of roster) {
    if (reserveSlots.has(row.slot)) continue
    const players = playersBySlot.get(row.slot) ?? []
    players.push(row)
    playersBySlot.set(row.slot, players)
  }

  const configured = rosterSlots.filter(slot => !reserveSlots.has(slot))
  const slots = [...new Set([...configured, ...playersBySlot.keys()])]
  slots.sort(compareStarterSlots)

  return slots.flatMap(slot => {
    const players = playersBySlot.get(slot) ?? []
    const count = Math.max(players.length, configured.filter(item => item === slot).length)
    return Array.from({ length: count }, (_, index) => ({ slot, player: players[index], key: `${slot}-${index}` }))
  })
}

function matchupLabel(game: RosterGame | undefined, nflTeam: string) {
  if (!nflTeam) return ''
  const opponent = game?.teams?.find(team => team.abbreviation && nflAbbreviation(team.abbreviation) !== nflTeam)
  if (!opponent) return ''
  const kickoff = game?.date ? Date.parse(game.date) : NaN
  const time = Number.isFinite(kickoff) ? kickoffFormat.format(kickoff).replace(',', '') : ''
  return [time, `${opponent.homeAway === 'home' ? '@' : 'vs'} ${opponent.abbreviation}`].filter(Boolean).join(' · ')
}

export default function TeamRoster({
  league, roster, teamId, savedLeagues, activeSavedId, games, proTeams,
  onLeagueChange, onTeamChange, onPlayerOpen, onOpen, showSelectors = true,
}: Props) {
  const team = league.teams.find(item => String(item.id) === String(teamId))
  const record = team?.wins != null && team.losses != null
    ? `${team.wins}-${team.losses}${team.ties ? `-${team.ties}` : ''}` : ''
  const manager = [team?.owners?.join(', '), record].filter(Boolean).join(' · ')
  const score = team ? currentMatchup(league, team.id)?.[0] : undefined
  const hasScoring = games.some(game => game.state === 'in' || game.state === 'post' || game.completed)
    || Boolean(score?.score) || roster.some(row => Boolean(row.scoredPoints))
  const pointsHeading = hasScoring ? 'Points scored' : 'Projected'
  const leagues = savedLeagues.filter(item => item.league_data)
  const selectedLeague = leagues.find(item => item.id === activeSavedId)
    ?? leagues.find(item => item.league_data?.league.id === league.league.id
      && item.league_data.league.season === league.league.season
      && item.league_data.league.provider === league.league.provider)
  const starters = team ? lineupRows(roster, league.league) : []
  const reserves = roster.filter(row => reserveSlots.has(row.slot))
    .sort((a, b) => Number(a.slot === 'IR') - Number(b.slot === 'IR'))
  const week = league.league.scoringPeriod
  const starterRows = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const rows = starterRows.current
    const shell = rows?.closest('.shiva-roster-screen')
    const navigation = shell?.querySelector('.shiva-nav')
    if (!rows || !shell || !navigation || starters.length !== 9) return

    const viewport = window.visualViewport
    const fitStarters = () => {
      const top = rows.getBoundingClientRect().top + window.scrollY
      const bottom = Math.min(navigation.getBoundingClientRect().top, viewport?.height ?? window.innerHeight)
      const height = Math.max(36, (bottom - top) / 9)
      rows.style.setProperty('--starter-row-height', `${height}px`)
      rows.toggleAttribute('data-tight', height < 50)
    }
    const observer = new ResizeObserver(fitStarters)
    observer.observe(shell)
    observer.observe(navigation)
    window.addEventListener('resize', fitStarters)
    viewport?.addEventListener('resize', fitStarters)
    fitStarters()
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', fitStarters)
      viewport?.removeEventListener('resize', fitStarters)
      rows.style.removeProperty('--starter-row-height')
      rows.removeAttribute('data-tight')
    }
  }, [starters.length])

  function renderRow(slot: string, key: string, row?: LeagueRosterRow) {
    const position = lineupPosition(slot)
    const badge = <span className="team-roster-slot" data-position={position}>{position}</span>
    if (!row) return <div className="team-roster-row team-roster-empty-slot" key={key}>
      {badge}<span>Open slot</span>
    </div>

    const nflTeam = nflAbbreviation(row.proTeam || proTeams[row.proTeamId || 0] || '')
    const game = games.find(item => item.teams?.some(team => nflAbbreviation(team.abbreviation) === nflTeam))
    const drive = offensiveDrive(row, game, nflTeam)
    const estimate = liveProjection(row, game)
    const pending = game?.state === 'pre' && !row.scoredPoints
    const matchup = game?.state === 'in' || game?.state === 'post' || game?.completed
      ? game.status ?? '' : matchupLabel(game, nflTeam)
    const usage = [
      typeof row.percentOwned === 'number' ? `${Math.round(row.percentOwned)}% rostered` : '',
      typeof row.percentStarted === 'number' ? `${Math.round(row.percentStarted)}% started` : '',
    ].filter(Boolean).join(' · ')
    const injury = row.injuryStatus && row.injuryStatus !== 'ACTIVE' ? row.injuryStatus : ''
    const role = row.position && lineupPosition(row.position)
    const playerMeta = [nflTeam, role && role !== position ? role : '', injury].filter(Boolean).join(' · ')
    const details = [playerMeta, matchup].filter(Boolean).join(' · ')

    const points = hasScoring ? (pending ? null : row.scoredPoints) : row.projectedPoints

    return <button type="button" className="team-roster-row" key={key} data-drive={drive}
      aria-label={`View ${row.player}`} aria-describedby={`roster-info-${key}`} onClick={() => onPlayerOpen(row)}>
      {badge}
      <span className="team-roster-avatar"><FootballPortrait id={row.playerId} name={row.player} team={nflTeam} provider={league.league.provider} pos={row.position||slot}/></span>
      <span className="team-roster-player">
        <b>{row.player}</b>
        <span id={`roster-info-${key}`} className="team-roster-caption">
          {playerMeta && <small className={injury ? 'team-roster-injury' : undefined}>{playerMeta}</small>}
          {matchup && <small title={details}>{matchup}</small>}
          <span className="iq-sr">{usage} {drive === 'red-zone' ? 'Red zone' : drive ? 'On offense' : ''} {pointsHeading} {formatPoints(points)}</span>
        </span>
        {!matchup && usage && <small className="team-roster-usage">{usage}</small>}
      </span>
      <span className="team-roster-points">
        <strong>{formatPoints(points)}</strong>
        {hasScoring && row.projectedPoints != null && <small title={estimate == null ? 'Projected points' : 'Estimated live projection'}>
          {formatPoints(estimate ?? row.projectedPoints)} PRJ
        </small>}
      </span>
    </button>
  }

  return <div className="team-roster">
    <section className="team-roster-summary" aria-label={showSelectors ? "Active league and team" : "Roster summary"}>
      {showSelectors && <div className="team-roster-select team-roster-team-select">
        <select aria-label="Active team" value={team ? String(team.id) : ''} onChange={event => onTeamChange(event.target.value)}>
          {!team && <option value="" disabled>Choose a team</option>}
          {league.teams.map(item => <option key={item.id} value={String(item.id)}>{item.name}</option>)}
        </select>
      </div>}
      <div className="team-roster-score">
        <small>{week == null ? 'Team total' : `Week ${week} total`}</small>
        <strong aria-label="Team score">{formatPoints(score?.score)}</strong>
        {score?.projection != null && <small>{formatPoints(score.projection)} PRJ</small>}
      </div>
      <div className="team-roster-context">
        {(showSelectors || leagues.length > 1) ? <div className="team-roster-select team-roster-league-select">
          <select aria-label="Active league" value={selectedLeague?.id || ''} onChange={event => onLeagueChange(event.target.value)}>
            {!selectedLeague && <option value="" disabled>{league.league.name}</option>}
            {leagues.map(item => <option key={item.id} value={item.id}>
              {item.nickname || item.league_name || item.league_data?.league.name || item.league_id}
            </option>)}
          </select>
        </div> : <b>{selectedLeague?.nickname || league.league.name}</b>}
        {manager && <small title={manager}>{manager}</small>}

      </div>
    </section>
    {team && <section className="team-roster-list" aria-label="Starting roster">
      <header><h2>Starters</h2><span>{pointsHeading}</span></header>
      {starters.length ? <div className="team-roster-starters" ref={starterRows}>{starters.map(({ slot, key, player }) => renderRow(slot, key, player))}</div>
        : <p className="team-roster-message">No starters available.</p>}
    </section>}
    {reserves.length > 0 && <section className="team-roster-list" aria-label="Bench and injured reserve">
      <header><h2>Bench &amp; IR</h2><span>{pointsHeading}</span></header>
      <div>{reserves.map(row => renderRow(row.slot, `${row.slot}-${row.playerId}`, row))}</div>
    </section>}
    {onOpen && <nav className="team-roster-actions" aria-label="Roster shortcuts">
      <button type="button" onClick={() => onOpen('Start / Sit')}>Start / Sit</button>
      <button type="button" onClick={() => onOpen('Waivers')}>Waivers</button>
      <button type="button" onClick={() => onOpen('Shiva Assist')}>Shiva Assist</button>
    </nav>}
  </div>
}
