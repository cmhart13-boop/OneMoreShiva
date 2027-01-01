import { unstable_cache } from 'next/cache'
import { espnPosition, espnWeeklyStat, type EspnFantasyPlayer } from './espnPlayers'
import { nflAbbreviation } from './game-weather'

/** What a good manager knows that a projection does not: recent results, who managers trust, injury reports and NFL stakes. */
export type FormGame = { week: number; scored: number; projected: number | null }
export type FormMap = Record<string, FormGame[]>
export type InjuryNote = { status: string; note: string; date: string }
export type Signals = {
  /** Expected points after weighing recent results. Falls back to the projection when there is too little history. */
  outlook: (name: string, projected: number | null | undefined, status?: string) => number
  /** The more established teammate whose absence just opened this player's role, if any. */
  opening: (name: string) => EspnFantasyPlayer | null
  describe: (name: string) => string
  average: (name: string) => number | null
  stakes: string
  mentioned: (text: string, limit: number) => string[]
}

export const playerKey = (name: string) => name.toLowerCase().normalize('NFD').replace(/\b(jr|sr|ii|iii|iv)\b\.?/g, '').replace(/[^a-z0-9]/g, '')
export const isOut = (status = '') => /^(O|OUT|IR|INJURY_RESERVE|INJURED_RESERVE|SUSP|SUSPENSION|SUSPENDED|PUP|NFI|INACTIVE)$/i.test(status.replace(/[ -]+/g, '_'))
const unlikely = (status = '') => isOut(status) || /^(D|DOUBTFUL)$/i.test(status)
const round = (value: number) => value.toFixed(1)

export function buildSignals(week: number, players: EspnFantasyPlayer[], form: FormMap = {}, notes: Record<string, InjuryNote> = {}, stakes = ''): Signals {
  const known = new Map<string, EspnFantasyPlayer>()
  // Players arrive most-owned first, so a shared name resolves to the one managers care about.
  for (const player of players) if (!known.has(playerKey(player.name))) known.set(playerKey(player.name), player)
  const games = (name: string) => form[playerKey(name)] ?? []
  const average = (name: string) => {
    const list = games(name)
    return list.length >= 2 ? list.reduce((sum, game) => sum + game.scored, 0) / list.length : null
  }
  const opening = (name: string) => {
    const player = known.get(playerKey(name))
    if (!player?.team || !['QB', 'RB', 'WR', 'TE'].includes(player.pos)) return null
    return players.find(mate => mate.id !== player.id && mate.team === player.team && mate.pos === player.pos
      && unlikely(mate.injuryStatus) && (mate.percentOwned ?? 0) > (player.percentOwned ?? 0)
      // Out for months is not news. He must have been producing until now.
      && games(mate.name).some(game => game.week >= week - 2) && (average(mate.name) ?? 0) >= 8) ?? null
  }
  const outlook = (name: string, projected: number | null | undefined, status = '') => {
    const value = projected ?? 0
    // ESPN projects zero for players it does not expect to play.
    if (value <= 0 || isOut(status)) return 0
    const recent = average(name)
    // A backup stepping into the job is not the player his old box scores describe.
    return recent == null || opening(name) ? value : (value + recent) / 2
  }
  const describe = (name: string) => {
    const player = known.get(playerKey(name))
    const list = games(name)
    const mate = opening(name)
    const note = notes[playerKey(name)]
    return [
      list.length ? `last games scored/projected ${list.map(game => `wk${game.week} ${round(game.scored)}/${game.projected == null ? '?' : round(game.projected)}`).join(', ')}` : '',
      player?.projectedPoints != null ? `this week projected ${round(player.projectedPoints)}` : '',
      player?.percentStarted != null ? `started by ${Math.round(player.percentStarted)}% of ESPN managers` : '',
      player?.rosterChange != null && Math.abs(player.rosterChange) >= 5 ? `rostership ${player.rosterChange > 0 ? '+' : ''}${Math.round(player.rosterChange)}% this week` : '',
      mate ? `bigger role likely, ${mate.name} ahead of him is ${mate.injuryStatus.toLowerCase().replace(/_/g, ' ')}` : '',
      note ? `report ${note.date.slice(0, 10)}: ${note.note}` : '',
    ].filter(Boolean).join('; ')
  }
  const mentioned = (text: string, limit: number) => {
    // Words are joined per name so "Josh Allen" never matches inside another name.
    const plain = ` ${text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f'’.]/g, '').replace(/[^a-z0-9]+/g, ' ')} `
    return players.filter(player => plain.includes(` ${player.name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f'’.]/g, '').replace(/[^a-z0-9]+/g, ' ').replace(/ (jr|sr|ii|iii|iv)$/, '').trim()} `))
      .slice(0, limit).map(player => player.name)
  }
  return { outlook, opening, describe, average, stakes, mentioned }
}

const WEEKS_BACK = 4
async function weekForm(season: number, week: number): Promise<Record<string, [number, number | null]>> {
  const filter = { players: { limit: 450, sortPercOwned: { sortPriority: 1, sortAsc: false }, filterStatsForCurrentSeasonScoringPeriodId: { value: [week] } } }
  const response = await fetch(`https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/${season}/segments/0/leaguedefaults/3?view=kona_player_info&scoringPeriodId=${week}`, {
    headers: { Accept: 'application/json', 'x-fantasy-filter': JSON.stringify(filter) }, cache: 'no-store', signal: AbortSignal.timeout(10000),
  })
  if (!response.ok) throw new Error(`ESPN week ${week} returned ${response.status}`)
  const result: Record<string, [number, number | null]> = {}
  for (const row of (await response.json()).players ?? []) {
    const player = row.playerPoolEntry?.player || row.player || row
    const scored = espnWeeklyStat(player, season, week, 0)?.appliedTotal
    const projected = espnWeeklyStat(player, season, week, 1)?.appliedTotal
    // Zero and zero is a bye or a missed game, not a bad performance.
    if (!Number.isFinite(scored) || (!scored && !projected) || !espnPosition(player.defaultPositionId)) continue
    const id = playerKey(String(player.fullName ?? ''))
    if (id && !(id in result)) result[id] = [Math.round(scored * 10) / 10, Number.isFinite(projected) ? Math.round(projected * 10) / 10 : null]
  }
  if (!Object.keys(result).length) throw new Error(`ESPN week ${week} had no results`)
  return result
}

async function recentForm(season: number, week: number): Promise<FormMap> {
  const weeks = Array.from({ length: WEEKS_BACK }, (_, index) => week - WEEKS_BACK + index).filter(value => value > 0)
  const results = await Promise.all(weeks.map((value): Promise<Record<string, [number, number | null]> | null> =>
    unstable_cache(() => weekForm(season, value), ['shiva-form-v1', String(season), String(value)], { revalidate: 21600 })().catch(() => null)))
  const form: FormMap = {}
  results.forEach((result, index) => {
    for (const [id, [scored, projected]] of Object.entries(result ?? {})) (form[id] ??= []).push({ week: weeks[index], scored, projected })
  })
  return form
}

async function injuryNotes(): Promise<Record<string, InjuryNote>> {
  const response = await fetch('https://site.api.espn.com/apis/site/v2/sports/football/nfl/injuries', { cache: 'no-store', signal: AbortSignal.timeout(8000) })
  if (!response.ok) throw new Error(`ESPN injuries returned ${response.status}`)
  const notes: Record<string, InjuryNote> = {}
  for (const team of (await response.json()).injuries ?? []) for (const item of team.injuries ?? []) {
    const id = playerKey(String(item.athlete?.displayName ?? ''))
    const note = String(item.shortComment ?? '').replace(/\s+/g, ' ').slice(0, 170)
    const date = String(item.date ?? '')
    if (id && note && (!notes[id] || date > notes[id].date)) notes[id] = { status: String(item.status ?? ''), note, date }
  }
  return notes
}

async function nflStakes(season: number): Promise<string> {
  const response = await fetch(`https://site.api.espn.com/apis/v2/sports/football/nfl/standings?season=${season}`, { next: { revalidate: 1800 }, signal: AbortSignal.timeout(8000) })
  if (!response.ok) throw new Error(`ESPN standings returned ${response.status}`)
  const clinched: string[] = [], out: string[] = []
  for (const conference of (await response.json()).children ?? []) for (const entry of conference.standings?.entries ?? []) {
    const stat = (name: string) => entry.stats?.find((item: any) => item.name === name)?.displayValue
    const team = nflAbbreviation(String(entry.team?.abbreviation ?? '')) || entry.team?.abbreviation
    const mark = stat('clincher')
    if (mark === 'e') out.push(team)
    else if (mark) clinched.push(`${team} (${stat('overall')}, current seed ${stat('playoffSeed')}${mark === 'x' ? ', playoff spot only' : mark === '*' ? ', first round bye locked' : ', division won'})`)
  }
  return clinched.length || out.length ? `NFL STAKES: Clinched: ${clinched.join(', ') || 'nobody'}. Eliminated: ${out.join(', ') || 'nobody'}. Clinched teams may rest starters or pull them early, and eliminated teams may shut down veterans. That is a risk to mention, not a fact, unless a report says so.` : ''
}

// Injury news is worth seconds. Keep it for one minute, and fall back to the last good copy if ESPN hiccups.
let newsCache: { at: number; notes: Record<string, InjuryNote> } | null = null
async function latestNotes() {
  if (newsCache && Date.now() - newsCache.at < 60_000) return newsCache.notes
  const notes = await injuryNotes().catch(() => null)
  if (notes) newsCache = { at: Date.now(), notes }
  return newsCache?.notes ?? {}
}

export async function loadSignals(season: number, week: number, players: EspnFantasyPlayer[]): Promise<Signals> {
  const [form, notes, stakes] = await Promise.all([recentForm(season, week), latestNotes(), nflStakes(season).catch(() => '')])
  return buildSignals(week, players, form, notes, stakes)
}
