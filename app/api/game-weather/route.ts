import { NextRequest, NextResponse } from 'next/server'
import { applyVenueRoof, nflAbbreviation, weatherAlerts, type GameWeather, type WeatherHour } from '../../../lib/game-weather'
import { fetchNflScoreboard } from '../../../lib/nfl-scoreboard'
import { nflVenues } from '../../../lib/nfl-venues'

export const maxDuration = 60
const hour = 3_600_000

const finite = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value : null

async function json(url: string, revalidate: number, nws = false) {
  const response = await fetch(url, {
    next: { revalidate },
    signal: AbortSignal.timeout(6500),
    headers: nws ? { Accept: 'application/geo+json', 'User-Agent': 'ShivaIQ (shiva-app-eight.vercel.app)' } : undefined,
  })
  if (!response.ok) throw new Error(`Forecast provider returned ${response.status}`)
  return response.json()
}

function gustAt(values: Array<{ validTime: string; value: number | null }>, time: string) {
  const timestamp = Date.parse(time)
  for (const item of values) {
    const [from, duration] = item.validTime.split('/')
    const parts = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?$/.exec(duration)
    const start = Date.parse(from)
    if (!parts || item.value == null || timestamp < start) continue
    const length = ((Number(parts[1] || 0) * 24 + Number(parts[2] || 0)) * 60 + Number(parts[3] || 0)) * 60_000
    if (timestamp < start + length) return Math.round(item.value / 1.609344)
  }
  return null
}

type Forecast = { source: string; issuedAt?: string; hours: WeatherHour[] }

async function nwsForecast(latitude: number, longitude: number): Promise<Forecast> {
  const point = (await json(`https://api.weather.gov/points/${latitude.toFixed(4)},${longitude.toFixed(4)}`, 86400, true)).properties
  const [hourly, grid] = await Promise.all([
    json(point.forecastHourly, 900, true),
    json(point.forecastGridData, 900, true).catch(() => null),
  ])
  const gusts = grid?.properties?.windGust?.values ?? []
  const hours = (hourly.properties.periods ?? []).map((period: any): WeatherHour => {
    const description = String(period.shortForecast || '')
    const speeds = String(period.windSpeed || '').match(/\d+/g)?.map(Number) ?? []
    return {
      time: period.startTime,
      temperature: finite(period.temperature),
      rainChance: /rain|drizzle|shower|thunderstorm/i.test(description) && !/snow showers/i.test(description)
        ? finite(period.probabilityOfPrecipitation?.value) : null,
      snow: /snow|flurries|blizzard/i.test(description),
      wind: speeds.length ? Math.max(...speeds) : null,
      gust: gustAt(gusts, period.startTime),
      description,
    }
  })
  return { source: 'National Weather Service', issuedAt: hourly.properties.updateTime, hours }
}

async function openMeteoForecast(latitude: number, longitude: number): Promise<Forecast> {
  const apiKey = process.env.OPEN_METEO_API_KEY
  const query = new URLSearchParams({
    latitude: String(latitude), longitude: String(longitude), temperature_unit: 'fahrenheit',
    wind_speed_unit: 'mph', timeformat: 'unixtime', past_days: '1', forecast_days: '8',
    hourly: 'temperature_2m,precipitation_probability,weather_code,snowfall,wind_speed_10m,wind_gusts_10m',
  })
  if (apiKey) query.set('apikey', apiKey)
  const { hourly } = await json(`https://${apiKey ? 'customer-' : ''}api.open-meteo.com/v1/forecast?${query}`, 900)
  const hours = hourly.time.map((timestamp: number, i: number): WeatherHour => {
    const code = hourly.weather_code[i]
    const snow = hourly.snowfall[i] > 0 || [71, 73, 75, 77, 85, 86].includes(code)
    const rain = [51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 99].includes(code)
    return {
      time: new Date(timestamp * 1000).toISOString(),
      temperature: finite(hourly.temperature_2m[i]),
      rainChance: rain ? finite(hourly.precipitation_probability[i]) : null,
      snow, wind: finite(hourly.wind_speed_10m[i]), gust: finite(hourly.wind_gusts_10m[i]),
      description: [snow && 'Snow', rain && 'Rain'].filter(Boolean).join(' / '),
    }
  })
  return { source: 'Open-Meteo', hours }
}

async function gameForecast(event: any, now: number): Promise<GameWeather> {
  const competition = event.competitions?.[0]
  const venue = competition?.venue
  const known = nflVenues[String(venue?.id)]
  const status = event.status?.type ?? competition?.status?.type
  const game: GameWeather = {
    id: String(event.id), name: event.shortName || event.name, kickoff: competition?.date || event.date,
    state: status?.state ?? '',
    teams: (competition?.competitors ?? []).map((side: any) => nflAbbreviation(String(side.team?.abbreviation ?? ''))),
    venue: venue?.fullName || 'Venue pending',
    roof: known ? known[2] ?? 'outdoor' : venue?.indoor === true ? 'indoor' : 'unknown',
    // The schedule identifies the building, not the operating roof state.
    // Do not turn an unconfirmed retractable roof into an indoor forecast.
    ...(known?.[2] === 'retractable' ? { roofState: 'unknown' as const } : {}),
    timeZone: known?.[1],
    status: 'pending', hours: [], alerts: [],
  }
  const kickoff = Date.parse(game.kickoff)
  if (status?.completed || status?.state === 'post') return { ...game, status: 'final' }
  if (game.roof !== 'outdoor') return applyVenueRoof(game)
  if (!known || !Number.isFinite(kickoff) || now > kickoff + 4 * hour || kickoff - now > 7 * 24 * hour) return game
  const [latitude, longitude] = known[0]
  const duringWindow = (item: WeatherHour) => {
    const time = Date.parse(item.time)
    return time + hour > kickoff - 4 * hour && time <= kickoff + 4 * hour
  }
  try {
    let forecast = venue?.address?.country === 'USA'
      ? await nwsForecast(latitude, longitude).catch(() => null)
      : null
    let hours = forecast?.hours.filter(duringWindow) ?? []
    if (!hours.length) {
      forecast = await openMeteoForecast(latitude, longitude)
      hours = forecast.hours.filter(duringWindow)
    }
    if (!hours.length || !forecast) return game
    // Retain pregame hours for context; only the four-hour game window flags a
    // roster impact. A storm that clears before kickoff should not create one.
    const gameHours = hours.filter(item => {
      const time = Date.parse(item.time)
      return time + hour > kickoff && time < kickoff + 4 * hour
    })
    return { ...game, status: gameHours.length ? 'forecast' : 'pending', hours,
      alerts: weatherAlerts(gameHours), source: forecast.source, issuedAt: forecast.issuedAt }
  } catch {
    return { ...game, status: 'unavailable' }
  }
}

export async function GET(request: NextRequest) {
  const week = Number(request.nextUrl.searchParams.get('week') ?? 0)
  const season = Number(request.nextUrl.searchParams.get('season') ?? 0)
  if (!Number.isInteger(week) || week < 0 || week > 18 || !Number.isInteger(season) || season < 0 || season > 2100) {
    return NextResponse.json({ error: 'Invalid NFL season or week.' }, { status: 400 })
  }
  try {
    const board = await fetchNflScoreboard(week, season)
    const now = Date.now()
    const games: GameWeather[] = []
    const events: any[] = board.events ?? []
    for (let i = 0; i < events.length; i += 8) {
      games.push(...await Promise.all(events.slice(i, i + 8).map(event => gameForecast(event, now))))
    }
    return NextResponse.json({
      games, week: week || board.week?.number || null, season: season || board.season?.year || null,
      byeTeams: (board.week?.teamsOnBye ?? []).map((team: { abbreviation: string }) => nflAbbreviation(team.abbreviation)),
      checkedAt: new Date(now).toISOString(),
    })
  } catch {
    return NextResponse.json({ error: 'NFL schedule unavailable.' }, { status: 502 })
  }
}
