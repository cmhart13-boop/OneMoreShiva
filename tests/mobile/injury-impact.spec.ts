import { expect, test, type Page } from '@playwright/test'
import type { GameWeather } from '../../lib/game-weather'
import type { LeagueRosterRow, LeagueState } from '../../lib/types'

async function injuryRoster(page: Page, weatherFails = false) {
  const kickoff = new Date(Date.now() + 3_600_000).toISOString()
  const row = (playerId: string, player: string, slot: string, position: string, proTeam: string,
    injuryStatus: string, teamId = 1): LeagueRosterRow => ({
    playerId, player, slot, position, proTeam, injuryStatus, teamId,
    team: teamId === 1 ? 'My Team' : 'Other Team', slotId: slot, proTeamId: null,
    projectedPoints: 15, percentOwned: null, percentStarted: null,
  })
  const league: LeagueState = {
    syncedAt: new Date().toISOString(),
    league: { id: '32145', provider: 'espn', season: 2026, name: 'Injury Test League', scoringPeriod: 15,
      matchupPeriod: 15, rosterSlots: ['QB', 'RB', 'WR'], scoringSettings: {} },
    teams: [
      { id: 1, name: 'My Team', owners: [], wins: 8, losses: 6 },
      { id: 2, name: 'Other Team', owners: [], wins: 7, losses: 7 },
    ],
    roster: [
      // Bench IR comes first in the provider response: starters must still lead the preview.
      row('bench', 'Reserve Receiver', 'BE', 'WR', 'CHI', 'INJURY_RESERVE'),
      row('questionable', 'Questionable Receiver', 'WR', 'WR', 'CHI', 'QUESTIONABLE'),
      row('doubtful', 'Doubtful Back', 'RB', 'RB', 'CHI', 'Doubtful'),
      row('out', 'Indoor Quarterback', 'QB', 'QB', 'HOU', 'OUT'),
      row('active', 'Healthy Active Back', 'BE', 'RB', 'CHI', 'ACTIVE'),
      row('healthy', 'Healthy Receiver', 'BE', 'WR', 'HOU', ''),
      row('other', 'Other Team Injury', 'WR', 'WR', 'CHI', 'QUESTIONABLE', 2),
    ],
    freeAgents: [], playerPoolAvailable: false,
  }
  const games: GameWeather[] = [
    { id: 'outdoor', name: 'TEN at CHI', kickoff, state: 'pre', teams: ['TEN', 'CHI'],
      venue: 'Soldier Field', roof: 'outdoor', status: 'forecast', alerts: ['rain', 'wind'],
      hours: [{ time: kickoff, temperature: 45, rainChance: 70, snow: false, wind: 20, gust: 30, description: 'Rain' }] },
    { id: 'indoor', name: 'JAX at HOU', kickoff, state: 'pre', teams: ['JAX', 'HOU'],
      venue: 'NRG Stadium', roof: 'retractable', status: 'indoor', alerts: [], hours: [] },
  ]
  await page.route('**/api/auth/session', route => route.fulfill({ json: { user: { id: 'test', email: 'test@example.com' } } }))
  await page.route('**/api/leagues*', route => route.fulfill({ json: {
    leagues: [{ id: 'saved', provider: 'espn', league_id: '32145', season: 2026, team_id: 1, league_data: league }],
  } }))
  await page.route('**/api/game-weather?*', route => weatherFails
    ? route.fulfill({ status: 503, json: { error: 'Forecast temporarily unavailable' } })
    : route.fulfill({ json: { season: 2026, week: 15, games, byeTeams: [], checkedAt: new Date().toISOString() } }))
  for (const path of ['rankings', 'news', 'defense-matchups', 'scoreboard']) {
    await page.route(`**/api/${path}*`, route => route.fulfill({ json: { games: [], players: [], articles: [] } }))
  }
  await page.route('https://a.espncdn.com/**', route => route.abort())
  await page.goto('/')
  return page.getByRole('region', { name: 'Playoff Push' })
}

test('separate full-width injury and weather views show only the selected roster', async ({ page }, testInfo) => {
  const push = await injuryRoster(page)
  await expect(push.getByRole('button', { name: 'Weather', exact: true })).toHaveAttribute('aria-pressed', 'true')
  const injuries = push.getByRole('region', { name: 'Injury update', exact: true })
  const weather = push.getByRole('region', { name: 'Weather update', exact: true })
  await expect(injuries).toHaveCount(0)
  await expect(weather.getByRole('button', { name: /Forecast for Indoor Quarterback|Forecast for Other Team Injury/ })).toHaveCount(0)
  await expect(weather.getByRole('button', { name: /^Forecast for / }).first()).toBeVisible()
  const weatherBox = (await weather.boundingBox())!
  const cardBox = (await push.boundingBox())!
  expect(weatherBox.width).toBeGreaterThan(cardBox.width - 40)
  await expect(push.getByRole('button', { name: 'All forecasts & lineup options' })).toBeVisible()
  await push.getByRole('button', { name: 'Injuries', exact: true }).click()
  await expect(push.getByRole('button', { name: 'Injuries', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(weather).toHaveCount(0)
  await expect(injuries.locator('.si-injury-row')).toHaveCount(3)
  for (const [name, status] of [
    ['Questionable Receiver', 'Questionable'], ['Doubtful Back', 'Doubtful'], ['Indoor Quarterback', 'Out'],
  ]) {
    const player = injuries.locator('.si-injury-row').filter({ hasText: name })
    await expect(player).toBeVisible()
    await expect(player.locator('.si-injury-status')).toHaveText(status)
    const nameBox = (await player.locator('.si-injury-name').boundingBox())!
    const statusBox = (await player.locator('.si-injury-status').boundingBox())!
    expect(statusBox.x).toBeGreaterThanOrEqual(nameBox.x + nameBox.width - 1)
    expect(statusBox.y).toBeLessThan(nameBox.y + nameBox.height)
    expect(statusBox.y + statusBox.height).toBeGreaterThan(nameBox.y)
    expect(await player.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBeTruthy()
  }
  await expect(injuries).not.toContainText(/Healthy Active Back|Healthy Receiver|Other Team Injury|Reserve Receiver/)
  const injuryBox = (await injuries.boundingBox())!
  expect(Math.abs(injuryBox.x - weatherBox.x)).toBeLessThan(2)
  expect(Math.abs(injuryBox.width - weatherBox.width)).toBeLessThan(2)
  expect(await push.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBeTruthy()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBeTruthy()
  await push.screenshot({ path: testInfo.outputPath('injury-updates.png') })

  await push.getByRole('button', { name: 'All injury updates' }).click()
  await expect(page.getByRole('heading', { name: 'Injury Updates', exact: true })).toBeVisible()
  const allInjuries = page.getByRole('region', { name: 'Injury update', exact: true })
  await expect(allInjuries.locator('.si-injury-row')).toHaveCount(4)
  await expect(allInjuries.locator('.si-injury-row').last()).toContainText('Reserve Receiver')
  await expect(allInjuries.locator('.si-injury-row').last().locator('.si-injury-status')).toHaveText('IR')
  await expect(allInjuries).not.toContainText(/Healthy Active Back|Healthy Receiver|Other Team Injury/)
  await expect(page.getByRole('region', { name: 'Weather update', exact: true })).toHaveCount(0)
})

test('injury designations remain available when stadium forecasts fail', async ({ page }) => {
  const push = await injuryRoster(page, true)
  const injuries = push.getByRole('region', { name: 'Injury update', exact: true })
  const weather = push.getByRole('region', { name: 'Weather update', exact: true })
  await expect(weather).toContainText('Weather is temporarily unavailable.')
  await expect(weather.getByRole('button', { name: /^Forecast for / })).toHaveCount(0)
  await push.getByRole('button', { name: 'Injuries', exact: true }).click()
  await expect(injuries.locator('.si-injury-row')).toHaveCount(3)
  await expect(injuries.locator('.si-injury-row').filter({ hasText: 'Indoor Quarterback' }).locator('.si-injury-status')).toHaveText('Out')
  await expect(weather).toHaveCount(0)
})
