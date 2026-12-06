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
  timeZone?: string
  status: 'forecast' | 'indoor' | 'pending' | 'unavailable' | 'final'
  source?: string
  issuedAt?: string
  hours: WeatherHour[]
  alerts: WeatherKind[]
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
