import { expect, test } from '@playwright/test'
import { NextRequest } from 'next/server'
import { GET } from '../../app/api/game-weather/route'
import { applyVenueRoof, readWeatherSlate, type GameWeather } from '../../lib/game-weather'

test('ESPN game location controls weather for both teams, including neutral sites', async () => {
  const kickoff = new Date(Date.now() + 3_600_000)
  const event = (id: string, away: string, home: string, venueId: string, neutralSite = false) => ({
    id, shortName: away + ' @ ' + home, date: kickoff.toISOString(), status: { type: { state: 'pre' } },
    competitions: [{
      neutralSite, venue: { id: venueId },
      competitors: [
        { homeAway: 'home', team: { abbreviation: home } },
        { homeAway: 'away', team: { abbreviation: away } },
      ],
    }],
  })
  const events = [
    event('houston', 'JAC', 'HOU', '3891'),
    event('atlanta', 'BUF', 'ATL', '5348'),
    event('detroit', 'GB', 'DET', '3727'),
    event('buffalo', 'ATL', 'BUF', '11938'),
    event('madrid', 'HOU', 'BUF', '1353', true),
    event('london', 'BUF', 'HOU', '2455', true),
    event('unknown', 'ATL', 'BUF', 'missing'),
  ]
  const requested: string[] = []
  const original = globalThis.fetch
  globalThis.fetch = async input => {
    const url = new URL(String(input))
    if (url.hostname === 'site.api.espn.com') return Response.json({ events })
    requested.push(url.searchParams.get('latitude') + ',' + url.searchParams.get('longitude'))
    return Response.json({ hourly: {
      time: [Math.floor(kickoff.getTime() / 1000)], temperature_2m: [30], precipitation_probability: [90],
      weather_code: [71], snowfall: [1], wind_speed_10m: [22], wind_gusts_10m: [35],
    } })
  }
  try {
    const response = await GET(new NextRequest('http://localhost/api/game-weather?season=2026&week=15'))
    expect(response.status).toBe(200)
    const { games }: { games: GameWeather[] } = await response.json()
    const byId = new Map(games.map(game => [game.id, game]))
    expect(byId.get('detroit')).toMatchObject({ status: 'indoor', hours: [], alerts: [] })
    for (const id of ['houston', 'atlanta', 'madrid']) {
      expect(byId.get(id)).toMatchObject({ roofState: 'unknown', status: 'pending', hours: [], alerts: [] })
    }
    expect(byId.get('houston')).toMatchObject({ teams: ['HOU', 'JAX'], roof: 'retractable' })
    expect(byId.get('unknown')).toMatchObject({ status: 'pending', alerts: [] })
    for (const id of ['buffalo', 'london']) {
      expect(byId.get(id)).toMatchObject({ status: 'forecast', alerts: ['snow', 'wind', 'cold'] })
    }
    expect(requested.sort()).toEqual(['42.7719,-78.792', '51.556,-0.2796'])
  } finally {
    globalThis.fetch = original
  }
})

test('cached roofed forecasts require an explicit open state before applying outdoor conditions', () => {
  const game: GameWeather = {
    id: 'roof', name: 'JAX at HOU', kickoff: new Date().toISOString(), state: 'pre',
    teams: ['JAX', 'HOU'], venue: 'NRG Stadium', roof: 'retractable', status: 'forecast',
    alerts: ['rain', 'wind'], hours: [{ time: new Date().toISOString(), temperature: 40,
      rainChance: 90, snow: false, wind: 25, gust: 35, description: 'Rain' }],
  }
  expect(applyVenueRoof(game)).toMatchObject({ status: 'pending', hours: [], alerts: [] })
  expect(applyVenueRoof({ ...game, roofState: 'closed' })).toMatchObject({ status: 'indoor', hours: [], alerts: [] })
  expect(applyVenueRoof({ ...game, roofState: 'open' })).toMatchObject({ status: 'forecast', alerts: ['rain', 'wind'] })
  expect(applyVenueRoof({ ...game, roof: 'indoor', roofState: 'open' })).toMatchObject({ status: 'indoor', hours: [], alerts: [] })
  expect(applyVenueRoof({ ...game, roof: 'unknown' })).toMatchObject({ status: 'pending', hours: [], alerts: [] })
})

test('pregame-only weather remains in hourly context without creating a game-time alert', async () => {
  const kickoff = new Date(Date.now() + 3_600_000)
  const events = [{ id: 'clearing', shortName: 'HOU at CHI', date: kickoff.toISOString(),
    status: { type: { state: 'pre' } }, competitions: [{ venue: { id: '3933' },
      competitors: [{ team: { abbreviation: 'HOU' } }, { team: { abbreviation: 'CHI' } }] }] }]
  const original = globalThis.fetch
  globalThis.fetch = async input => {
    if (new URL(String(input)).hostname === 'site.api.espn.com') return Response.json({ events })
    return Response.json({ hourly: {
      time: [Math.floor(kickoff.getTime() / 1000) - 3 * 3600, Math.floor(kickoff.getTime() / 1000)],
      temperature_2m: [30, 45], precipitation_probability: [90, 0], weather_code: [71, 0],
      snowfall: [1, 0], wind_speed_10m: [22, 5], wind_gusts_10m: [35, 8],
    } })
  }
  try {
    const response = await GET(new NextRequest('http://localhost/api/game-weather?season=2026&week=15'))
    const { games }: { games: GameWeather[] } = await response.json()
    expect(games[0]).toMatchObject({ status: 'forecast', alerts: [], teams: ['HOU', 'CHI'] })
    expect(games[0].hours).toHaveLength(2)
  } finally {
    globalThis.fetch = original
  }
})

test('sparse weather envelopes normalize safely without reporting missing conditions as clear', () => {
  expect(readWeatherSlate({ games: [] }, 2026, 15)).toEqual({
    games: [], byeTeams: [], season: 2026, week: 15, checkedAt: undefined,
  })
  const sparse = readWeatherSlate({
    games: [null, {}, { id: 'partial', teams: ['CHI', null], roof: 'outdoor', status: 'forecast',
      hours: [null, { time: 'invalid' }, { time: new Date().toISOString() }], alerts: [], timeZone: 'invalid/zone' }],
    byeTeams: null, checkedAt: 'invalid',
  }, 2026, 15)
  expect(sparse.games).toHaveLength(1)
  expect(sparse.games[0]).toMatchObject({ status: 'pending', teams: ['CHI'], alerts: [], timeZone: undefined })
  expect(sparse.checkedAt).toBeUndefined()
  expect(() => readWeatherSlate({ games: null }, 2026, 15)).toThrow('Weather schedule unavailable')
  expect(() => readWeatherSlate({ games: [], season: 2025, week: 15 }, 2026, 15)).toThrow('does not match this week')
})
