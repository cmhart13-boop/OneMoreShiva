import { expect, test } from '@playwright/test'
import { NextRequest } from 'next/server'
import { GET } from '../../app/api/game-weather/route'
import type { GameWeather } from '../../lib/game-weather'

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
    for (const id of ['houston', 'atlanta', 'detroit', 'madrid']) {
      expect(byId.get(id)).toMatchObject({ status: 'indoor', hours: [], alerts: [] })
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
