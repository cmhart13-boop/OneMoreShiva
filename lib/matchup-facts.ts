import { espnTeam } from './espnPlayers'
import { nflAbbreviation } from './game-weather'
import { isHomeStarter } from './home-overview'
import { availablePool } from './lineup-context'
import { matchupPeriodForWeek } from './matchup-week'
import type { LeagueRosterRow, LeagueState, Player, SavedLeague } from './types'

export type GameState = 'pre' | 'in' | 'post'
export type MoveType = 'add' | 'start' | 'bench' | 'leave_empty'
export type Move = { type: MoveType; player: string; title: string; why: string }

const key = (name: string) => name.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '')
const ruledOut = (status: string) => /^(O|OUT|IR|INJURY_RESERVE|INJURED_RESERVE|SUSP|SUSPENSION|SUSPENDED|PUP|NFI|INACTIVE)$/i.test((status || '').replace(/[ -]+/g, '_'))
const points = (value: number | null | undefined) => value == null ? 'unknown' : value.toFixed(1)

/** Game state by NFL team from ESPN's raw scoreboard. Teams on bye or without a confirmed state are absent. */
export function gameStates(board: any): Map<string, GameState> {
  const states = new Map<string, GameState>()
  for (const event of board?.events ?? []) {
    const type = event.status?.type ?? event.competitions?.[0]?.status?.type ?? {}
    if (/cancel|postpon|suspend/i.test(String(type.name ?? '') + String(type.description ?? ''))) continue
    const state = type.completed ? 'post' : type.state
    if (!['pre', 'in', 'post'].includes(state)) continue
    for (const side of event.competitions?.[0]?.competitors ?? []) {
      const team = nflAbbreviation(String(side.team?.abbreviation ?? ''))
      if (team) states.set(team, state)
    }
  }
  return states
}

/** What a win or loss means this week. Only says "playoffs" when the league's own settings confirm it. */
export function matchupStage(league: LeagueState, week: number | null, tier?: string) {
  const period = matchupPeriodForWeek(league, week)
  const start = league.league.playoffStart
  const weeks = league.league.matchupPeriods?.[String(period)] ?? []
  const lastWeek = !weeks.length || weeks[weeks.length - 1] === week
  if (!period || !start) return { playoffs: false, elimination: false, lastWeek, text: 'Season stage unknown. Do not assume this is an elimination week.' }
  if (period < start) return { playoffs: false, elimination: false, lastWeek, text: `Regular season. Playoffs start in matchup period ${start}. Points can still matter for seeding and tiebreakers.` }
  const consolation = !!tier && /CONSOLATION|LOSERS|NONE/i.test(tier)
  const elimination = !!tier && !consolation
  return { playoffs: true, elimination, lastWeek,
    text: consolation ? 'Fantasy playoffs, consolation game. Not playing for the title.'
      : elimination ? 'FANTASY PLAYOFFS, WINNERS BRACKET. Only winning this matchup matters. Extra points are worth nothing.'
        : 'Fantasy playoff weeks. The bracket is not confirmed, so say "if this is an elimination game" where it matters.' }
}

type Row = { name: string; pos: string; slot: string; status: string; state: GameState | 'unknown'; projected: number | null; scored: number | null; starter: boolean; eligible: string[] }

export function matchupFacts(saved: SavedLeague, players: Player[], board: any) {
  const league = saved.league_data
  const team = league?.teams.find(item => saved.team_id != null && String(item.id) === String(saved.team_id))
  const week = league?.league.scoringPeriod ?? null
  if (!league || !team || !week) return null
  const period = matchupPeriodForWeek(league, week)
  const matchup = league.matchups?.find(item => item.period === period
    && [String(item.homeTeamId), String(item.awayTeamId)].includes(String(team.id)))
  if (!matchup) return null
  const home = String(matchup.homeTeamId) === String(team.id)
  const opponentId = home ? matchup.awayTeamId : matchup.homeTeamId
  const opponent = league.teams.find(item => String(item.id) === String(opponentId))
  if (!opponent || String(opponentId) === String(team.id)) return null

  // A scoreboard from another week cannot explain these lineups.
  const sameWeek = Number(board?.week?.number) === week && (!board?.season?.year || Number(board.season.year) === league.league.season)
  const states = sameWeek ? gameStates(board) : new Map<string, GameState>()
  const known = new Map(players.map(player => [key(player.name), player]))
  const stateOf = (nflTeam: string): GameState | 'unknown' => states.get(nflAbbreviation(nflTeam || '') || '') ?? 'unknown'

  const rows = (id: string | number): Row[] => league.roster.filter(row => String(row.teamId) === String(id)).map((row: LeagueRosterRow) => {
    const player = known.get(key(row.player))
    return { name: row.player, pos: row.position || player?.pos || '', slot: row.slot, status: row.injuryStatus || '',
      state: stateOf(row.proTeam || espnTeam(row.proTeamId) || player?.team || ''),
      projected: row.projectedPoints ?? player?.projectedPoints ?? null, scored: row.scoredPoints ?? null,
      starter: isHomeStarter(row, league.league.rosterSlots), eligible: row.eligibleSlots ?? [] }
  })
  const mine = rows(team.id)
  const theirs = rows(opponent.id)
  const pool = availablePool(league, players).map(item => {
    const player = known.get(key(item.player))
    return { name: item.player, pos: item.position || player?.pos || '', status: item.injuryStatus || '',
      waivers: /WAIVER/i.test(item.status), state: stateOf(espnTeam(item.proTeamId) || player?.team || ''),
      projected: item.projectedPoints ?? player?.projectedPoints ?? null, owned: item.percentOwned }
  }).filter(item => item.state === 'pre' && !ruledOut(item.status) && item.projected != null)
  const best = ['QB', 'RB', 'WR', 'TE', 'K', 'DST'].flatMap(pos => pool.filter(item => item.pos === pos)
    .sort((a, b) => b.projected! - a.projected!).slice(0, 4))

  const myScore = home ? matchup.homeScore : matchup.awayScore
  const theirScore = home ? matchup.awayScore : matchup.homeScore
  const lead = myScore != null && theirScore != null ? myScore - theirScore : null
  const stage = matchupStage(league, week, matchup.tier)
  const left = (side: Row[]) => side.filter(row => row.starter && row.state !== 'post')
  const unplayed = (side: Row[]) => side.filter(row => row.starter && row.state === 'pre')
  const starters = [...mine, ...theirs].filter(row => row.starter)
  // Nothing can change once every starter on both sides is done, and unknown game states cannot support advice.
  const actionable = starters.length > 0 && starters.some(row => row.state === 'pre')
  const opponentDone = theirs.some(row => row.starter) && left(theirs).length === 0

  // Compare with the best player they could really start there, including their own bench.
  const upgrades = unplayed(theirs).flatMap(starter => {
    const out = ruledOut(starter.status)
    const fallback = theirs.filter(row => !row.starter && row.state === 'pre' && row.pos === starter.pos && !ruledOut(row.status) && !/^IR|^TAXI/i.test(row.slot))
    const current = Math.max(out ? 0 : starter.projected ?? 0, ...fallback.map(row => row.projected ?? 0))
    const option = best.find(item => item.pos === starter.pos && item.projected! > current)
    return option ? [{ option, starter, gain: option.projected! - current }] : []
  })
  const blocks = upgrades.flatMap(({ option, starter }) => {
    return option ? [`${option.name} (${option.pos}, ${points(option.projected)}) would start for the opponent over ${starter.name} (${points(starter.projected)}${starter.status ? `, ${starter.status}` : ''})`] : []
  })
  const line = (row: Row) => `${row.slot} ${row.name} ${row.pos} proj ${points(row.projected)}${row.scored != null && row.state !== 'pre' ? ` scored ${points(row.scored)}` : ''} ${row.state === 'pre' ? 'not started' : row.state === 'in' ? 'playing now' : row.state === 'post' ? 'finished' : 'game unknown'}${row.status && !/^ACTIVE$/i.test(row.status) ? ` ${row.status}` : ''}`
  const negative = left(mine).filter(row => row.pos === 'DST')

  const text = [
    `LEAGUE: ${league.league.name}. NFL week ${week}. ${stage.text}`,
    `Lineup slots: ${league.league.rosterSlots.join(', ') || 'unknown'}. Bench spots open: ${Math.max(0, league.league.rosterSlots.filter(slot => slot === 'BE').length - mine.filter(row => row.slot === 'BE').length)}.`,
    `SCORE: my team ${team.name} ${points(myScore)}, opponent ${opponent.name} ${points(theirScore)}. ${lead == null ? '' : lead > 0 ? `I lead by ${points(lead)}.` : lead < 0 ? `I trail by ${points(-lead)}.` : 'Tied.'}`,
    `STARTERS LEFT: me ${left(mine).map(row => `${row.name} (${row.pos})`).join(', ') || 'none'}. Opponent ${left(theirs).map(row => `${row.name} (${row.pos})`).join(', ') || 'none'}.`,
    `MY ROSTER:\n${mine.map(line).join('\n')}`,
    `OPPONENT ROSTER:\n${theirs.map(line).join('\n')}`,
    `BEST AVAILABLE:\n${best.map(item => `${item.name} ${item.pos} proj ${points(item.projected)} ${item.waivers ? 'on waivers, needs a claim' : 'free agent'}${item.status && !/^ACTIVE$/i.test(item.status) ? ` ${item.status}` : ''}`).join('\n') || 'Not available for this league. Do not suggest pickups.'}`,
    `CHECKED BY THE APP: Available players who would improve the opponent: ${blocks.join('; ') || 'none found'}. My remaining starters who can score negative points: ${negative.map(row => row.name).join(', ') || 'none'}.`,
  ].join('\n\n')

  // Anything that should make Shiva think again. Live scores are left out so a running game does not trigger a call every minute.
  const live = starters.some(row => row.state === 'in')
  const signature = JSON.stringify([week, stage.text, opponent.id, live ? 'live' : lead == null ? null : Math.round(lead),
    [...mine, ...theirs].map(row => [row.name, row.slot, row.status, row.state]),
    ['QB', 'RB', 'WR', 'TE', 'DST'].map(pos => best.filter(item => item.pos === pos).slice(0, 2).map(item => item.name))])

  const emptyIsSafe = stage.elimination && stage.lastWeek && opponentDone && lead != null && lead > 0
  /** The model writes the advice. These checks decide whether it is allowed on screen. */
  const allowed = (move: Move) => {
    const name = key(move.player || '')
    const own = mine.find(row => key(row.name) === name)
    if (move.type === 'add') return pool.some(item => key(item.name) === name)
    if (!own || own.state !== 'pre') return false
    if (move.type === 'start') return !own.starter && !ruledOut(own.status) && !/^IR|^TAXI/i.test(own.slot)
    if (move.type === 'bench') return own.starter
    // An empty spot is only right when negative points are the last way to lose.
    return move.type === 'leave_empty' && own.starter && own.pos === 'DST' && emptyIsSafe
  }
  /** Moves the app can prove with arithmetic. These never call the paid AI. */
  const freeMoves = (): Move[] => {
    const moves: Move[] = []
    const defense = negative.filter(row => row.state === 'pre')
    if (emptyIsSafe && defense.length && left(mine).length === defense.length) moves.push({ type: 'leave_empty', player: defense[0].name,
      title: 'Leave your defense spot empty',
      why: `You're up ${points(lead)} and they have nobody left. A defense can score negative points, and that's the only way you lose. Extra points don't help you this week.` })
    if (stage.elimination) {
      const seen = new Set<string>()
      for (const { option, starter, gain } of [...upgrades].sort((a, b) => b.gain - a.gain)) {
        if (gain < 3 || !['QB', 'RB', 'WR', 'TE'].includes(option.pos) || seen.has(option.name)) continue
        seen.add(option.name)
        const worry = ruledOut(starter.status) ? 'is out' : /^Q/i.test(starter.status) ? 'is questionable' : /^D/i.test(starter.status) ? 'is doubtful' : `projects for just ${points(starter.projected)}`
        moves.push({ type: 'add', player: option.name,
          title: option.waivers ? `Put in a claim for ${option.name}` : `Grab ${option.name} before they do`,
          why: `Their ${starter.pos} ${starter.name} ${worry}. ${option.name} is available and projects for ${points(option.projected)}. Even if he never leaves your bench, they can't start him.` })
      }
    }
    return moves.filter(allowed).slice(0, 2)
  }
  return { freeMoves, text, signature, actionable, allowed, leagueName: saved.nickname || league.league.name, week, lead, stage, emptyIsSafe }
}

/** Short opponent summary for Ask Shiva's existing context. */
export function opponentSummary(saved: SavedLeague) {
  const league = saved.league_data
  const week = league?.league.scoringPeriod ?? null
  if (!league || !week || saved.team_id == null) return ''
  const matchup = league.matchups?.find(item => item.period === matchupPeriodForWeek(league, week)
    && [String(item.homeTeamId), String(item.awayTeamId)].includes(String(saved.team_id)))
  if (!matchup) return ''
  const home = String(matchup.homeTeamId) === String(saved.team_id)
  const id = home ? matchup.awayTeamId : matchup.homeTeamId
  const roster = league.roster.filter(row => String(row.teamId) === String(id))
  return [
    'Stage: ' + matchupStage(league, week, matchup.tier).text,
    `Score: me ${points(home ? matchup.homeScore : matchup.awayScore)}, opponent ${points(home ? matchup.awayScore : matchup.homeScore)}`,
    'Opponent: ' + (league.teams.find(team => String(team.id) === String(id))?.name ?? 'unknown') + '. Opponent roster: '
      + roster.map(row => [row.slot, row.player, row.injuryStatus, row.projectedPoints ?? ''].filter(Boolean).join(' ')).join(', '),
  ].join('\n')
}
