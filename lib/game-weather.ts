export type WeatherKind = 'rain' | 'snow' | 'wind' | 'cold'

export type WeatherHour = {
  time: string
  temperature: number | null
  rainChance: number | null
  snow: boolean
  wind: number | null
  gust: number | null
  description: string
}

export type GameWeather = {
  id: string
  name: string
  kickoff: string
  state: string
  teams: string[]
  venue: string
  roof: 'outdoor' | 'indoor' | 'retractable' | 'unknown'
  /** Operating state for a retractable roof, only when explicitly confirmed. */
  roofState?: 'open' | 'closed' | 'unknown'
  timeZone?: string
  status: 'forecast' | 'indoor' | 'pending' | 'unavailable' | 'final'
  source?: string
  issuedAt?: string
  hours: WeatherHour[]
  alerts: WeatherKind[]
}

export type WeatherSlate = {
  games: GameWeather[]
  byeTeams: string[]
  week: number
  season: number
  checkedAt?: string
}

/** Normalize provider responses once; absent data never becomes a healthy forecast. */
export function readWeatherSlate(value: unknown, season: number, week: number): WeatherSlate {
  const object = (item: unknown): Record<string, unknown> | null =>
    item != null && typeof item === 'object' && !Array.isArray(item) ? item as Record<string, unknown> : null
  const strings = (items: unknown): string[] => Array.isArray(items)
    ? items.filter((item): item is string => typeof item === 'string' && !!item.trim()) : []
  const finite = (item: unknown) => typeof item === 'number' && Number.isFinite(item) ? item : null
  const timestamp = (item: unknown): string | undefined =>
    typeof item === 'string' && Number.isFinite(Date.parse(item)) ? item : undefined
  const data = object(value)
  if (!data || !Array.isArray(data.games)) throw new Error('Weather schedule unavailable')
  if ((data.season != null && data.season !== season) || (data.week != null && data.week !== week)) {
    throw new Error('Weather schedule does not match this week')
  }
  const games = data.games.flatMap((value): GameWeather[] => {
    const raw = object(value)
    if (!raw || !['string', 'number'].includes(typeof raw.id) || !String(raw.id).trim()) return []
    const teams = strings(raw.teams).map(nflAbbreviation)
    if (!teams.length) return []
    const hours: WeatherHour[] = (Array.isArray(raw.hours) ? raw.hours : []).flatMap(value => {
      const hour = object(value)
      const time = timestamp(hour?.time)
      return hour && time ? [{ time, temperature: finite(hour.temperature), rainChance: finite(hour.rainChance),
        snow: hour.snow === true, wind: finite(hour.wind), gust: finite(hour.gust),
        description: typeof hour.description === 'string' ? hour.description : '' }] : []
    })
    const validAlert = (item: unknown): item is WeatherKind => typeof item === 'string' && Object.hasOwn(weatherLabels, item)
    const alerts = Array.isArray(raw.alerts) ? raw.alerts.filter(validAlert) : []
    let status: GameWeather['status'] = ['forecast', 'indoor', 'pending', 'unavailable', 'final'].includes(String(raw.status))
      ? raw.status as GameWeather['status'] : 'pending'
    const hasConditions = hours.some(hour => hour.temperature != null || hour.rainChance != null || hour.wind != null || hour.gust != null || hour.snow)
    if (status === 'forecast' && (!hasConditions || !Array.isArray(raw.alerts) || !raw.alerts.every(validAlert))) status = 'pending'
    let timeZone = typeof raw.timeZone === 'string' ? raw.timeZone : undefined
    try { if (timeZone) new Intl.DateTimeFormat('en-US', { timeZone }) } catch { timeZone = undefined }
    return [applyVenueRoof({
      id: String(raw.id), name: typeof raw.name === 'string' ? raw.name : teams.join(' · '),
      kickoff: timestamp(raw.kickoff) ?? '', state: ['pre', 'in', 'post'].includes(String(raw.state)) ? String(raw.state) : '',
      teams, venue: typeof raw.venue === 'string' ? raw.venue : 'Venue pending',
      roof: ['outdoor', 'indoor', 'retractable'].includes(String(raw.roof)) ? raw.roof as GameWeather['roof'] : 'unknown',
      roofState: ['open', 'closed'].includes(String(raw.roofState)) ? raw.roofState as GameWeather['roofState'] : 'unknown',
      timeZone, status, hours, alerts: status === 'forecast' ? alerts : [],
      source: typeof raw.source === 'string' ? raw.source : undefined, issuedAt: timestamp(raw.issuedAt),
    })]
  })
  return { games, byeTeams: strings(data.byeTeams).map(nflAbbreviation), season, week, checkedAt: timestamp(data.checkedAt) }
}

// Keep both teams and kickoff for lineup locks. A retractable roof's existence
// does not establish its operating state; withhold outdoor impacts until known.
export function applyVenueRoof(game: GameWeather): GameWeather {
  if (game.roof === 'outdoor' || (game.roof === 'retractable' && game.roofState === 'open')) return game
  const covered = game.roof === 'indoor' || (game.roof === 'retractable' && game.roofState === 'closed')
  return {
    ...game,
    status: game.status === 'final' ? 'final' : covered ? 'indoor' : 'pending',
    hours: [], alerts: [], source: undefined, issuedAt: undefined,
  }
}

/** A forecast flag explains conditions, not a fabricated fantasy-point penalty. */
export function weatherOutlook(game: GameWeather): string {
  if (game.roof === 'retractable' && !['open', 'closed'].includes(game.roofState ?? 'unknown')) {
    return 'Roof status unconfirmed. Outdoor weather impact is not applied.'
  }
  if (game.status === 'indoor') return 'Covered field. Outdoor weather does not affect this game.'
  if (game.status !== 'forecast') return 'Game conditions are not yet confirmed.'
  if (game.alerts.includes('wind')) return 'Wind is flagged during the game window. Review the hourly forecast before a lineup change.'
  if (game.alerts.includes('snow')) return 'Wintry conditions are forecast. Check field conditions and your lineup options before kickoff.'
  if (game.alerts.includes('rain')) return 'Rain is possible during the game. The chance of rain does not indicate its intensity.'
  if (game.alerts.includes('cold')) return 'Freezing conditions are forecast. Weigh player and matchup context when reviewing your lineup.'
  return 'No weather conditions meet the alert thresholds for this game.'
}

export const weatherLabels: Record<WeatherKind, string> = {
  rain: 'Rain', snow: 'Snow', wind: 'Wind', cold: 'Cold',
}

export function weatherAlerts(hours: WeatherHour[]): WeatherKind[] {
  const alerts: WeatherKind[] = []
  if (hours.some(hour => hour.rainChance != null && hour.rainChance >= 35)) alerts.push('rain')
  if (hours.some(hour => hour.snow)) alerts.push('snow')
  if (hours.some(hour => (hour.wind ?? 0) >= 15 || (hour.gust ?? 0) >= 25)) alerts.push('wind')
  if (hours.some(hour => hour.temperature != null && hour.temperature <= 32)) alerts.push('cold')
  return alerts
}

export function nflAbbreviation(team: string) {
  const key = team.trim().toUpperCase()
  return ({ JAC: 'JAX', LA: 'LAR', WSH: 'WAS', OAK: 'LV', SD: 'LAC' } as Record<string, string>)[key] ?? key
}
