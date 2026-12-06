import type { LeagueRosterRow, LeagueState } from '../lib/types'
import { espnTeam } from '../lib/espnPlayers'
import { nflAbbreviation } from '../lib/game-weather'
import { currentMatchup } from './MatchupScore'
import type { RosterGame } from './TeamRoster'

const reserve = new Set(['BE', 'BN', 'BENCH', 'IR', 'RES', 'TAXI'])
const points = (value?: number | null) => typeof value === 'number' && Number.isFinite(value)
  ? value.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 2 }) : '—'

function PlayerCell({ row, game, open }: {
  row?: LeagueRosterRow
  game?: RosterGame
  open: (row: LeagueRosterRow) => void
}) {
  if (!row) return <span className="matchup-vacancy">Open slot</span>
  const team = nflAbbreviation(row.proTeam || espnTeam(row.proTeamId))
  const myTeam = game?.teams?.find(side => nflAbbreviation(side.abbreviation) === team)
  const opponent = game?.teams?.find(side => side !== myTeam)
  const live = game?.state === 'in'
  const started = live || game?.completed || game?.state === 'post' || (!game?.state && row.scoredPoints != null && row.scoredPoints !== 0)
  const possession = live && nflAbbreviation(game?.possession ?? '') === team
  const marker = possession ? game.redZone ? 'red-zone' : 'possession' : undefined
  const pending = game?.date && !started && Number.isFinite(Date.parse(game.date))
    ? new Intl.DateTimeFormat('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(game.date))
    : undefined
  const matchup = opponent ? `${myTeam?.homeAway === 'away' ? '@' : 'vs '}${opponent.abbreviation}` : team
  const gameScore = started && myTeam?.score && opponent?.score ? `${myTeam.score}–${opponent.score}` : ''
  const projection = points(row.projectedPoints)

  return <button type="button" className="matchup-player-tile" data-drive={marker} onClick={() => open(row)}>
    <span className="matchup-player-info">
      <span className="matchup-player-name">
        {myTeam?.logo && <img src={myTeam.logo} alt="" width={18} height={18} />}
        <b>{row.player}</b>
      </span>
      <small>{[matchup, gameScore, started ? game?.status : pending].filter(Boolean).join(' · ')}</small>
      {marker && <small className="matchup-drive-label">{marker === 'red-zone' ? 'Red zone' : 'On offense'}</small>}
    </span>
    <span className="matchup-player-points">
      <strong aria-label={started ? 'Fantasy points scored' : 'Projected fantasy points'}>
        {started ? points(row.scoredPoints) : projection}
      </strong>
      <small>{started ? `${projection} proj` : projection !== '—' ? 'Proj' : ''}</small>
    </span>
  </button>
}

export default function MatchupDetail({ league, teamId, games, onPlayerOpen }: {
  league: LeagueState | null
  teamId: string | number | null
  games: RosterGame[]
  onPlayerOpen: (row: LeagueRosterRow) => void
}) {
  const sides = league && teamId != null ? currentMatchup(league, teamId) : null
  if (!league || !sides) return <p className="empty-state">{league ? 'No matchup is scheduled for your team in this period.' : 'Connect a league to see your matchup.'}</p>
  const lineups = sides.map(side => league.roster.filter(row => String(row.teamId) === String(side.id) && !reserve.has(row.slot)))
  const slots = [...new Set([...league.league.rosterSlots, ...lineups.flatMap(rows => rows.map(row => row.slot))])]
    .filter(slot => !reserve.has(slot))
  const gameByTeam = new Map(games.flatMap(game => (game.teams ?? []).map(team => [nflAbbreviation(team.abbreviation), game] as const)))
  const playerGame = (row?: LeagueRosterRow) => row && gameByTeam.get(nflAbbreviation(row.proTeam || espnTeam(row.proTeamId)))
  const [left, right] = sides
  const chance = left.projection == null || right.projection == null ? null
    : Math.round(100 / (1 + Math.exp(-(left.projection - right.projection) / 18)))
  const probabilityLabel = chance === null ? 'Win probability unavailable' : `Estimated win probability. ${left.name} ${chance}%. ${right.name} ${100 - chance}%.`
  return <div className="shiva-matchup-detail matchup-live">
    <section className="matchup-scoreboard" aria-label="Matchup score">
      <header><h2>Week {league.league.scoringPeriod ?? league.league.matchupPeriod}</h2>
        {lineups.some(rows => rows.some(row => playerGame(row)?.state === 'in')) && <span className="matchup-live-tag">Live</span>}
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
              <small>{points(side.projection)} proj</small></div>
            <b>{side.name}</b>
            <small>{[team?.owners.join(', '), record].filter(Boolean).join(' · ')}</small>
          </div>
        })}
      </div>
      <div className="matchup-win" aria-label={probabilityLabel}>
        <div>
          {chance !== null && <strong className={chance >= 50 ? 'favored' : 'underdog'}>{chance}%</strong>}
          <span>Win probability <small>Est.</small></span>
          {chance !== null && <strong className={chance <= 50 ? 'favored' : 'underdog'}>{100 - chance}%</strong>}
        </div>
        {chance !== null && <div className="matchup-win-track" aria-hidden="true">
          <i className={chance >= 50 ? 'favored' : 'underdog'} style={{ width: `${chance}%` }} />
          <i className={chance <= 50 ? 'favored' : 'underdog'} style={{ width: `${100 - chance}%` }} />
        </div>}
      </div>
    </section>
    <section className="matchup-lineups" aria-label="Starting lineups">
      <header><h2>Starting Lineups</h2><small>Earned / projected</small></header>
      {slots.flatMap(slot => {
        const [first, second] = lineups.map(rows => rows.filter(row => row.slot === slot))
        const assigned = league.league.rosterSlots.filter(item => item === slot).length
        return Array.from({ length: Math.max(first.length, second.length, assigned) }, (_, index) =>
          <div className="shiva-match-row matchup-live-row" key={`${slot}-${index}`}>
            <PlayerCell row={first[index]} game={playerGame(first[index])} open={onPlayerOpen} />
            <span className="matchup-position">{slot === 'DST' ? 'D' : slot}</span>
            <PlayerCell row={second[index]} game={playerGame(second[index])} open={onPlayerOpen} />
          </div>)
      })}
    </section>
  </div>
}
