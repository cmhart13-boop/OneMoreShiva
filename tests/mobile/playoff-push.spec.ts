import { expect, test } from '@playwright/test'
import type { GameWeather } from '../../lib/game-weather'
import type { LeagueRosterRow, LeagueState } from '../../lib/types'

test('Home shows each affected player and only actionable lineup moves', async ({ page }, testInfo) => {
  // This spans weather views, motion preferences, comparison, and lineup handoff;
  // mobile WebKit needs time for each real scroll, stable click, and screenshot.
  test.setTimeout(90_000)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  const now = Date.now()
  const future = new Date(now + 3_600_000).toISOString()
  const past = new Date(now - 3_600_000).toISOString()
  const players = [
    ['a', 'Starting Back', 'RB', 'RB', 'CHI', 8],
    ['b', 'Bench Back', 'BE', 'RB', 'TEN', 13],
    ['c', 'Starting Receiver', 'WR', 'WR', 'ARI', 14],
    ['d', 'Locked Receiver', 'BE', 'WR', 'GB', 25],
    ['e', 'Starting Quarterback', 'QB', 'QB', 'CHI', 22],
    ['k', "Ka'imi Fairbairn", 'K', 'K', 'HOU', 10],
    ['dst', 'Jaguars D/ST', 'D/ST', 'D/ST', 'JAX', 7],
  ] as const
  const roster: LeagueRosterRow[] = players.map(([playerId, player, slot, position, proTeam, projectedPoints]) => ({
    teamId: 1, team: 'My Team', playerId, player, slot, position, proTeam, projectedPoints,
    slotId: slot, proTeamId: null, injuryStatus: '', percentOwned: null, percentStarted: null,
  }))
  const league: LeagueState = {
    league: { id: '32145', provider: 'espn', season: 2026, name: 'Test League', scoringPeriod: 15,
      matchupPeriod: 15, rosterSlots: ['QB', 'RB', 'WR', 'K', 'D/ST'], scoringSettings: {} },
    teams: [{ id: 1, name: 'My Team', owners: [], wins: 8, losses: 6 }],
    roster, playerPoolAvailable: true,
    freeAgents: [
      { playerId: 'f', player: 'Available Receiver', position: 'WR', status: 'FREEAGENT',
        proTeamId: 3, projectedPoints: 15, injuryStatus: '', percentOwned: null, percentStarted: null },
      { playerId: 'w', player: 'Waivers Pending', position: 'WR', status: 'WAIVERS',
        proTeamId: 3, projectedPoints: 30, injuryStatus: '', percentOwned: null, percentStarted: null },
    ],
  }
  const games: GameWeather[] = [
    { id: '1', name: 'TEN at CHI', kickoff: future, state: 'pre', teams: ['CHI', 'TEN'], venue: 'Soldier Field',
      roof: 'outdoor', status: 'forecast', alerts: ['rain', 'wind', 'cold', 'snow'], source: 'National Weather Service',
      hours: [{ time: future, temperature: 30, rainChance: 39, snow: true, wind: 20, gust: 31, description: 'Wintry mix' }] },
    { id: '3', name: 'ARI at SEA', kickoff: future, state: 'pre', teams: ['ARI', 'SEA'], venue: 'Lumen Field',
      roof: 'outdoor', status: 'forecast', alerts: ['rain', 'wind'],
      hours: [{ time: future, temperature: 45, rainChance: 60, snow: false, wind: 20, gust: 25, description: 'Rain' }] },
    { id: '2', name: 'GB at DET', kickoff: past, state: 'in', teams: ['GB', 'DET'], venue: 'Ford Field',
      roof: 'indoor', status: 'indoor', alerts: [], hours: [] },
    // A cached forecast from before retractable roofs were excluded.
    { id: '4', name: 'JAX at HOU', kickoff: future, state: 'pre', teams: ['HOU', 'JAX'], venue: 'Reliant Stadium',
      roof: 'retractable', status: 'forecast', alerts: ['rain', 'wind', 'cold', 'snow'],
      hours: [{ time: future, temperature: 31, rainChance: 99, snow: true, wind: 25, gust: 35, description: 'Wintry mix' }] },
  ]
  await page.route('**/api/auth/session', route => route.fulfill({ json: { user: { id: 'test', email: 'test@example.com' } } }))
  await page.route('**/api/leagues*', route => route.fulfill({ json: {
    leagues: [{ id: 'saved', provider: 'espn', league_id: '32145', season: 2026, team_id: 1, league_data: league }],
  } }))
  await page.route('**/api/game-weather?*', route => route.fulfill({ json: {
    season: 2026, week: 15, games, byeTeams: [], checkedAt: new Date(now).toISOString(),
  } }))
  await page.route('**/api/scoreboard*', route => route.fulfill({ json: {
    games: games.map(game => ({
      id: game.id, name: game.name, date: game.kickoff, state: game.state,
      status: game.state === 'in' ? 'In progress' : 'Scheduled', completed: false, detail: '',
      teams: game.teams.map((abbreviation, i) => ({
        abbreviation, displayName: abbreviation, homeAway: i ? 'home' : 'away', score: '0',
      })),
    })),
  } }))
  await page.route('https://a.espncdn.com/**', route => route.abort())
  for (const path of ['rankings', 'news', 'defense-matchups']) {
    await page.route(`**/api/${path}*`, route => route.fulfill({ json: { games: [], players: [], articles: [] } }))
  }

  await page.goto('/')
  const push = page.getByRole('region', { name: 'Playoff Push' })
  const wordmark = push.getByRole('heading', { name: 'Playoff Push' })
  await expect(wordmark).toBeVisible()
  const titleSize = await wordmark.evaluate(el => parseFloat(getComputedStyle(el).fontSize))
  expect(titleSize).toBeGreaterThanOrEqual(18)
  expect(titleSize).toBeLessThanOrEqual(20)
  await expect(push.locator('.si-insight-context')).toContainText('Test League')
  await expect(push.getByRole('navigation', { name: 'Weekly guidance' }).getByRole('button')).toHaveText(['Injuries', 'Weather', 'Start/Sit'])
  await expect(push.getByRole('button', { name: 'Injuries', exact: true })).toHaveAttribute('aria-pressed','true')
  await push.getByRole('button', { name: 'Weather', exact: true }).click()
  await expect(push.getByText('Snow preview')).toHaveCount(0)
  await expect(push.getByRole('button', { name: 'Weather', exact: true })).toHaveAttribute('aria-pressed','true')
  await expect(push.getByRole('region', { name: 'Injury update', exact: true })).toHaveCount(0)
  await expect(push.getByRole('button', { name: /^Forecast for / })).toHaveCount(3)
  await expect(push.getByRole('button', { name: /Forecast for .*Fairbairn|Forecast for Jaguars/ })).toHaveCount(0)
  const quarterback = push.getByRole('button', { name: /Forecast for Starting Quarterback/ })
  const receiver = push.getByRole('button', { name: /Forecast for Starting Receiver/ })
  await expect(quarterback.locator('.wx-label')).toHaveText(['Rain', 'Wind', 'Snow', 'Cold'])
  await expect(receiver.locator('.wx-label')).toHaveText(['Rain', 'Wind'])
  await expect(receiver.locator('.wx-condition[data-active=true] .wx-label')).toHaveText(['Rain', 'Wind'])
  await expect(quarterback.locator('.conditions')).toContainText('39% rain')
  await expect(receiver.locator('.wx-snow')).toHaveCount(0)
  await expect(push.locator('.wx-snow[data-active=true]')).toHaveCount(2)
  for (const card of [quarterback, receiver]) {
    expect(await card.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBeTruthy()
    const bounds = (await card.boundingBox())!
    const playerName = (await card.locator('.si-forecast-name').boundingBox())!
    const rail = (await card.locator('.wx-symbols').boundingBox())!
    expect(rail.x).toBeGreaterThanOrEqual(playerName.x + playerName.width - 1)
    expect(rail.y).toBeLessThan(playerName.y + playerName.height)
    expect(rail.y + rail.height).toBeGreaterThan(playerName.y)
    const icons = await card.locator('.wx-condition').evaluateAll(nodes => nodes.map(node => {
      const { top, right, bottom, left } = node.getBoundingClientRect()
      return { top, right, bottom, left }
    }))
    for (const [index, box] of icons.entries()) {
      expect(box.left).toBeGreaterThanOrEqual(bounds.x)
      expect(box.right).toBeLessThanOrEqual(bounds.x + bounds.width + 1)
      for (const other of icons.slice(index + 1)) {
        const separated = other.left >= box.right + 2 || box.left >= other.right + 2 || other.top >= box.bottom + 2 || box.top >= other.bottom + 2
        expect(separated).toBeTruthy()
      }
    }
  }
  const activeColors = await quarterback.locator('.wx-condition[data-active=true] .wx-symbol')
    .evaluateAll(nodes => nodes.map(node => getComputedStyle(node).color))
  expect(new Set(activeColors).size).toBe(1)
  await expect(push.locator('.wx-condition[data-active=false]')).toHaveCount(0)
  for (const badge of await quarterback.locator('.wx-condition[data-active=true]').all()) {
    expect(await badge.evaluate(node => node.getAnimations({ subtree: true }).length)).toBeGreaterThan(0)
  }
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect.poll(() => quarterback.evaluate(node => node.getAnimations({ subtree: true }).length)).toBe(0)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBeTruthy()
  await push.evaluate(el => el.scrollIntoView({ block:'center' }))
  await push.screenshot({ path: testInfo.outputPath('weather-alerts.png') })
  await push.getByRole('button', { name: /Forecast for Starting Quarterback/ }).click()
  await expect(page.getByRole('heading', { name: 'Weather Impact', exact: true })).toBeVisible()
  await expect(push.getByRole('region', { name: 'Injury update', exact: true })).toHaveCount(0)
  const leaguePicker = page.locator('.weather-view .shiva-league-strip .si-choice')
  await expect(leaguePicker).toHaveCSS('clip-path','none')
  await expect(leaguePicker.locator('b')).toBeVisible()
  expect((await leaguePicker.boundingBox())!.width).toBeGreaterThan(44)
  await expect(push.getByRole('cell', { name: '39% possible' })).toBeVisible()
  await expect(push.getByText('Start Bench Back at RB')).toBeVisible()
  await expect(push.getByText('8.0 → 13.0 projected')).toBeVisible()
  await expect(push.getByText('Consider adding Available Receiver at WR')).toBeVisible()
  await expect(push.getByText(/Locked Receiver|Waivers Pending/)).toHaveCount(0)
  await expect(push.getByRole('link', { name: 'Open lineup in ESPN ↗' })).toHaveAttribute('href', /teamId=1/)
  await expect(page.getByText('GB at DET · Ford Field · Indoors')).toBeVisible()
  await expect(push.getByText('JAX at HOU · Reliant Stadium · Roof status unconfirmed; outdoor impact withheld')).toBeVisible()
  await expect(push.getByText(/Fairbairn|Jaguars D\/ST|99% rain/i)).toHaveCount(0)
  await page.evaluate(() => window.scrollTo(0,0))
  await page.screenshot({path:testInfo.outputPath('weather.png')})
  await expect(push.locator('.conditions').first()).toContainText('39% rain')
  const row = push.locator('.iq-weather-player').first()
  expect(await row.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBeTruthy()
  const actions = push.getByRole('button',{name:'Compare & ask Shiva'})
  await expect(actions).toHaveCount(2)
  await actions.first().click()
  const comparison = push.getByRole('region',{name:'Start or sit comparison'})
  await expect(comparison.getByLabel('First player')).toHaveValue('a')
  await expect(comparison.getByLabel('Second player')).toHaveValue('b')
  await actions.last().click()
  await expect(comparison.getByLabel('Second player')).toHaveValue('f')
  await expect(comparison).toContainText('Free agent')
  expect(await comparison.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBeTruthy()
  await comparison.evaluate(el => el.scrollIntoView({block:'start'}))
  await page.screenshot({path:testInfo.outputPath('comparison.png')})
  let context = ''
  await page.route('**/api/ask', route => {
    context = route.request().postDataJSON().context
    return route.fulfill({json:{answer:'Scoped answer'}})
  })
  await comparison.getByRole('button',{name:'Ask Shiva',exact:true}).click()
  await expect(comparison).toContainText('Scoped answer')
  for (const fact of ['Starting Receiver','Available Receiver','Free agent','Test League']) expect(context).toContain(fact)
  // The first player previously got an artificial snow badge when only rain and wind were forecast.
  games[0].alerts = ['rain', 'wind']
  games[0].hours[0].snow = false
  games[0].hours[0].temperature = 42
  games[0].hours[0].description = 'Rain'
  await page.getByRole('button',{name:'Go back'}).click()
  await push.getByRole('button', { name: 'Weather', exact: true }).click()
  await expect(quarterback.locator('.wx-condition[data-active=true] .wx-label')).toHaveText(['Rain','Wind'])
  await expect(push.locator('.wx-snow[data-active=true]')).toHaveCount(0)
  await expect(quarterback.locator('.wx-snow')).toHaveCount(0)
  await expect(push.getByRole('button',{name:'Dynasties',exact:true})).toHaveCount(0)
  await push.getByRole('button',{name:'Start/Sit',exact:true}).click()
  await push.getByRole('button',{name:'Compare & ask Shiva'}).click()
  await expect(comparison.getByLabel('First player')).toHaveValue('a')
  await expect(comparison.getByLabel('Second player')).toHaveValue('b')
  await push.getByRole('button',{name:'Review lineup in Shiva Assist'}).click()
  await expect(page.getByText('Shiva Assist',{exact:true}).first()).toBeVisible()
  await expect(page.getByRole('link',{name:/Open my lineup in ESPN/})).toHaveAttribute('href', /teamId=1/)
  await expect(page.getByText('Bench Back', {exact:true})).toBeVisible()
  await expect(page.getByText('Locked Receiver', {exact:true})).toHaveCount(0)
})
