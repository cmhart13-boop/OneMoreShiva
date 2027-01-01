import { test, expect } from '@playwright/test'

test('keeps all leagues’ Tuesday scores and both full home lists until Wednesday at 3 a.m. Eastern', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-08T16:00:00Z') })
  const week14 = Date.parse('2026-12-09T08:00:00Z')
  const weeks = [13, 14].map(week => ({ week, start: week14 + (week - 14) * 604800000, end: week14 + (week - 13) * 604800000 }))
  const teams = ['My team', 'Tuesday opponent', 'New opponent'].map((name, i) => ({ id: i + 1, name, owners: [], wins: 7, losses: 5 }))
  const matchups = [13, 14].map((period, i) => ({ period, homeTeamId: 1, awayTeamId: i + 2,
    homeScore: i ? 0 : 127.62, awayScore: i ? 0 : 114.25, homeProjected: null, awayProjected: null }))
  const freeAgents = [1, 2, 3, 4, 5].map(i => ({ playerId: String(i), player: `Pickup ${i}`, status: 'WAIVERS',
    position: 'RB', proTeamId: 1, percentOwned: 8, rosterChange: i }))
  const league = { league: { id: '123', name: 'My league', season: 2026, provider: 'espn', scoringPeriod: 14,
    matchupPeriod: 14, rosterSlots: [], scoringSettings: {} }, teams, matchups, freeAgents,
    roster: [{ teamId: 1, playerId: '5', player: 'Pickup 5', slot: 'BE' }] }
  const saved = { id: 'saved', team_id: 1, league_id: '123', season: 2026, provider: 'espn', league_data: league }
  const secondLeague = { ...league, league: { ...league.league, id: '456', name: 'Second league' },
    teams: ['Other managed team', 'Other Tuesday opponent', 'Other new opponent'].map((name, index) => ({ ...teams[index], name })),
    matchups: matchups.map((matchup, index) => ({ ...matchup, homeScore: index ? 0 : 108.4, awayScore: index ? 0 : 95.3 })) }
  const secondSaved = { ...saved, id: 'second-saved', league_id: '456', league_data: secondLeague }
  await page.route('**/api/auth/session', route => route.fulfill({ json: { user: { id: 'test' } } }))
  await page.route('**/api/leagues*', route => {
    const query = new URL(route.request().url()).searchParams
    const selected = query.get('id') === secondSaved.id ? secondLeague : league
    return route.fulfill({ json: query.get('week') === '13'
      ? { league: { ...selected, league: { ...selected.league, scoringPeriod: 13, matchupPeriod: 13 } } }
      : { leagues: [saved, secondSaved] } })
  })
  await page.route('**/api/scoreboard*', route => route.fulfill({ json: { season: 2026, weeks, games: [] } }))
  await page.route('**/api/rankings*', route => {
    const week = Number(new URL(route.request().url()).searchParams.get('week') || 14)
    const players = [1, 2, 3, 4].map(i => ({ id: String(i), name: `Scorer ${i}`, pos: 'WR', team: 'ATL',
      scoredPoints: week === 13 ? 10 * i : null, projectedPoints: 100 - i }))
    return route.fulfill({ json: { week, players } })
  })
  for (const path of ['news', 'game-weather', 'defense-matchups']) {
    await page.route(`**/api/${path}*`, route => route.fulfill({ json: { games: [], players: [], articles: [] } }))
  }
  await page.route('https://a.espncdn.com/**', route => route.abort())
  await page.goto('/')
  await page.clock.fastForward(3000)
  const myTeam = page.getByRole('article', { name: 'My league matchup', exact: true })
  const otherTeam = page.getByRole('article', { name: 'Second league matchup', exact: true })
  const performers = page.getByRole('region', { name: 'Top Performers', exact: true })
  const waivers = page.getByRole('region', { name: 'Top Waiver Pickups', exact: true })
  await expect(myTeam).toContainText('Week 13')
  await expect(myTeam).toContainText('Tuesday opponent')
  await expect(myTeam).toContainText('127.62')
  await expect(otherTeam).toContainText('Week 13')
  await expect(otherTeam).toContainText('Other Tuesday opponent')
  await expect(otherTeam).toContainText('108.4')
  await expect(page.getByRole('article', { name: / matchup$/ })).toHaveCount(2)
  await expect(performers.getByRole('listitem')).toHaveCount(4)
  await expect(performers.getByRole('listitem').first()).toContainText('Scorer 4')
  for (const card of await performers.getByRole('listitem').all()) {
    const offsets = await card.evaluate(item => {
      const bounds = item.getBoundingClientRect()
      const center = bounds.left + bounds.width / 2
      return [...item.querySelectorAll('.iq-athlete, b, small, strong')].map(node => {
        const box = node.getBoundingClientRect()
        return Math.abs(box.left + box.width / 2 - center)
      })
    })
    expect(offsets).toHaveLength(4)
    expect(Math.max(...offsets)).toBeLessThan(1)
  }
  const boxes = await performers.getByRole('listitem').evaluateAll(items => items.map(item => {
    const bounds = item.getBoundingClientRect()
    return { y: bounds.top, left: bounds.left, right: bounds.right, width: window.innerWidth }
  }))
  expect(boxes.every(box => box.y === boxes[0].y && box.left >= 0 && box.right <= box.width)).toBeTruthy()
  await performers.getByRole('button', { name: 'See more top performers' }).click()
  await expect(performers.getByRole('listitem')).toHaveCount(4)
  await page.getByRole('button', { name: 'Go back' }).click()
  await performers.getByRole('button', { name: 'Top Waiver Pickups' }).click()
  await expect(waivers.getByRole('listitem')).toHaveCount(4)
  await expect(waivers.getByRole('listitem').first()).toContainText('Pickup 4')
  await waivers.getByRole('button', { name: 'See more top waiver pickups' }).click()
  await expect(waivers.getByRole('listitem')).toHaveCount(4)
  await expect(waivers).not.toContainText('Pickup 5')
  await page.getByRole('button', { name: 'Go back' }).click()
  await expect(waivers.getByRole('button', { name: 'Top Waiver Pickups', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await waivers.getByRole('list').evaluate(node => {
    const touch = (type: string, x: number) => node.dispatchEvent(Object.assign(new Event(type, { bubbles: true }),
      { [type === 'touchstart' ? 'touches' : 'changedTouches']: [{ clientX: x, clientY: 150 }] }))
    touch('touchstart', 40)
    touch('touchend', 200)
  })
  await expect(performers).toBeVisible()
  await myTeam.getByRole('button', { name: 'Matchup' }).click()
  await expect(page.getByRole('region', { name: 'Matchup score' })).toContainText('127.62')
  await page.getByRole('button', { name: 'Go back' }).click()
  await page.clock.fastForward(week14 - 5000 - await page.evaluate(() => Date.now()))
  await expect(myTeam).toContainText('Week 13')
  await expect(otherTeam).toContainText('Week 13')
  await expect(performers.getByRole('listitem').first()).toContainText('Scorer 4')
  await page.clock.fastForward(5000)
  await expect(myTeam).toContainText('Week 14')
  await expect(myTeam).toContainText('New opponent')
  await expect(otherTeam).toContainText('Week 14')
  await expect(otherTeam).toContainText('Other new opponent')
  await expect(performers.getByRole('button', { name: 'Top Performers', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(performers).toContainText('Last scored week')
  await expect(performers).toContainText('Scorer 4')
})
