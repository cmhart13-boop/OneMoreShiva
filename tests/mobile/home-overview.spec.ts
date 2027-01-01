import { expect, test, type Page } from '@playwright/test'
import type { LeagueRosterRow, SavedLeague } from '../../lib/types'

const names = ['Shiva Kamini Somakandarkram', 'Shiva 2.0', 'Not Another Shiva']

function savedLeagues(): SavedLeague[] {
  return names.map((name, index) => {
    const own = index * 10 + 1
    const away = own + 1
    const row = (teamId: number, playerId: string, player: string, slot: string, proTeam: string, injuryStatus = ''): LeagueRosterRow => ({
      teamId, team: `Team ${teamId}`, playerId, player, slot, position: slot === 'BE' ? 'RB' : slot,
      slotId: slot, proTeam, proTeamId: null, injuryStatus, percentOwned: 70, percentStarted: 50,
      projectedPoints: 15, scoredPoints: 5,
    })
    return {
      id: `league-${index}`, provider: 'espn', league_id: String(index + 1), league_name: name,
      team_id: own, team_name: `My team ${index + 1}`, season: 2026,
      league_data: {
        syncedAt: new Date().toISOString(),
        league: { id: String(index + 1), name, provider: 'espn', season: 2026, scoringPeriod: 17,
          matchupPeriod: 16, matchupPeriods: { 16: [16, 17] }, rosterSlots: ['QB', 'RB'], scoringSettings: {} },
        teams: [
          { id: own, name: `My team ${index + 1}`, owners: ['Test Manager'], wins: 9, losses: 5 },
          { id: away, name: `Opponent ${index + 1}`, owners: ['Other Manager'], wins: 10, losses: 4 },
        ],
        roster: [
          row(own, `q${index}`, `Quarterback ${index + 1}`, 'QB', 'BUF', index === 0 ? 'QUESTIONABLE' : ''),
          row(own, `r${index}`, `Running Back ${index + 1}`, 'RB', 'KC', index === 1 ? 'OUT' : ''),
          row(own, `b${index}`, `Bench Player ${index + 1}`, 'BE', 'CIN', 'OUT'),
          row(away, `oq${index}`, `Opponent Quarterback ${index + 1}`, 'QB', 'CIN'),
          row(away, `or${index}`, `Opponent Runner ${index + 1}`, 'RB', 'PIT'),
        ],
        freeAgents: [], matchups: [{ period: 16, homeTeamId: own, awayTeamId: away,
          homeScore: 103.82 + index, awayScore: 149.16 - index, homeProjected: 206.38, awayProjected: 267.58 }],
      },
    }
  })
}

async function seed(page: Page, rows = savedLeagues()) {
  await page.route('**/api/auth/session', route => route.fulfill({ json: { user: { id: 'overview-manager', email: 'overview@example.test' } } }))
  await page.route('**/api/leagues*', route => route.fulfill({ json: { leagues: rows } }))
  await page.route('**/api/scoreboard*', route => route.fulfill({ json: {
    season: 2026, week: 17, games: [
      { id: 'one', name: 'BUF at KC', state: 'in', status: 'In progress', completed: false, date: new Date().toISOString(), teams: [{ abbreviation: 'BUF' }, { abbreviation: 'KC' }] },
      { id: 'two', name: 'CIN at PIT', state: 'pre', status: 'Scheduled', completed: false, date: new Date(Date.now() + 3600000).toISOString(), teams: [{ abbreviation: 'CIN' }, { abbreviation: 'PIT' }] },
    ],
  } }))
  await page.route('**/api/feedback/access', route => route.fulfill({ json: { isOwner: false, user: { id: 'overview-manager', name: 'Test Manager', email: 'overview@example.test' } } }))
  for (const path of ['rankings', 'news', 'defense-matchups', 'game-weather', 'shiva-history']) {
    await page.route(`**/api/${path}*`, route => route.fulfill({ json: { players: [], games: [], articles: [], latest: [], season: 2026, week: 17 } }))
  }
  await page.route('https://a.espncdn.com/**', route => route.abort())
}

test('shows every league, prioritizes real starter flags, and opens the correct roster', async ({ page }) => {
  await seed(page)
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Your teams', exact: true })).toBeVisible()
  await expect(page.getByText('Across all 3 connected leagues')).toBeVisible()
  await expect(page.locator('.home-team-card')).toHaveCount(3)
  await expect(page.getByRole('region', { name: 'Needs attention' }).getByRole('listitem')).toHaveCount(2)
  await expect(page.getByRole('region', { name: 'Needs attention' }).getByRole('listitem').first()).toContainText('Running Back 2')
  await expect(page.getByRole('region', { name: 'Needs attention' })).not.toContainText('Bench Player')
  const third = page.getByRole('article', { name: `${names[2]} matchup` })
  await third.getByRole('button', { name: 'My Team', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Starting roster', exact: true })).toContainText('Quarterback 3')
  await expect(page.getByRole('region', { name: 'Starting roster', exact: true })).not.toContainText('Quarterback 1')
  await page.getByRole('navigation', { name: 'Primary navigation' }).getByRole('button', { name: 'Home', exact: true }).click()
  await page.getByRole('article', { name: `${names[1]} matchup` }).getByRole('button', { name: 'Matchup', exact: false }).click()
  await expect(page.getByRole('region', { name: 'Matchup score', exact: true })).toContainText('My team 2')
  await page.getByRole('navigation', { name: 'Primary navigation' }).getByRole('button', { name: 'Home', exact: true }).click()
  await page.getByLabel('League for weekly advice').selectOption('league-2')
  await expect(page.locator('.si-insight-context')).toContainText(names[2])
  await page.getByRole('navigation', { name: 'Primary navigation' }).getByRole('button', { name: 'My Team', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Starting roster', exact: true })).toContainText('Quarterback 3')
})

test('explains cumulative rounds and projection estimates without opponent-green styling', async ({ page }) => {
  await seed(page)
  await page.goto('/')
  const first = page.getByRole('article', { name: `${names[0]} matchup` })
  await expect(first).toContainText('Weeks 16–17 · Week 2 of 2')
  await first.getByText('Details', { exact: false }).click()
  await expect(first).toContainText('Projected round total')
  await expect(first).toContainText('Projection-based estimate')
  await expect(first.getByRole('img', { name: /Projection-based win estimate/ })).toHaveAttribute('aria-label', /your team 3 percent, opponent 97 percent/)
  const colors = await first.locator('.home-win-track').evaluate(el => [getComputedStyle(el).backgroundColor, getComputedStyle(el.querySelector('i')!).backgroundColor])
  expect(colors[0]).not.toBe(colors[1])
  await expect(first).toContainText('Players left this week')
})

test('unavailable or unidentified teams cannot silently open another roster', async ({ page }) => {
  const rows = savedLeagues()
  rows[1].league_data = null
  rows[1].syncError = 'Provider is temporarily unavailable.'
  rows[2].team_id = null
  await seed(page, rows)
  await page.goto('/')
  const unavailable = page.getByRole('article', { name: `${names[1]} matchup` })
  await expect(unavailable).toContainText('Provider is temporarily unavailable.')
  await expect(unavailable.getByRole('button', { name: 'My Team', exact: true })).toHaveCount(0)
  await unavailable.getByRole('button', { name: 'Retry sync' }).click()
  await expect(page.getByRole('heading', { name: 'Your teams', exact: true })).toBeVisible()
  const unidentified = page.getByRole('article', { name: `${names[2]} matchup` })
  await expect(unidentified).toContainText('Choose your team')
  await page.getByLabel('League for weekly advice').selectOption('league-2')
  await expect(unidentified).not.toContainText('Your team ·')
  await expect(page.locator('.si-insight-context')).toContainText('Choose your team')
  await unidentified.getByRole('button', { name: 'Choose team' }).click()
  await expect(page.getByLabel('Active team')).toHaveValue('')
})

test('mobile hierarchy, full controls, and named destinations stay usable at narrow widths', async ({ page }, testInfo) => {
  await seed(page)
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Your teams', exact: true })).toBeVisible()
  for (const width of [320, 375, 393, 430]) {
    await page.setViewportSize({ width, height: 852 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy()
    const overviewWidth=(await page.locator('.home-overview').boundingBox())!.width
    for(const selector of ['.shiva-home .shiva-top-performers','.shiva-home-insights']) {
      expect(Math.abs((await page.locator(selector).boundingBox())!.width-overviewWidth)).toBeLessThan(2)
    }
    const purpose = page.locator('.shiva-home-purpose')
    await expect(purpose).toHaveText('Lineup advice and league insights for all your teams.')
    expect(await purpose.evaluate(el => getComputedStyle(el).display)).toBe('block')
    const header = (await page.locator('.shiva-header').boundingBox())!
    expect(header.height).toBeLessThan(115)
    for (const control of [page.getByRole('link', { name: 'Settings', exact: true }), page.locator('.shiva-header').getByRole('button', { name: 'Share Feedback', exact: true })]) {
      const box = (await control.boundingBox())!
      expect(box.width).toBeGreaterThanOrEqual(44)
      expect(box.height).toBeGreaterThanOrEqual(44)
      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width).toBeLessThanOrEqual(width)
    }
  }
  const active = page.getByRole('navigation', { name: 'Primary navigation' }).getByRole('button', { name: 'Home', exact: true })
  await expect(active).toHaveAttribute('aria-current', 'page')
  const colors = await page.locator('.shiva-nav button').evaluateAll(buttons => buttons.map(button => getComputedStyle(button).color))
  expect(colors[0]).not.toBe(colors[1])
  await page.setViewportSize({ width: 393, height: 852 })
  await page.screenshot({ path: testInfo.outputPath('home-overview-phone.png'), fullPage: true })
  await page.screenshot({ path: testInfo.outputPath('home-first-screen.png') })
  await page.locator('.home-weekly-section').screenshot({path:testInfo.outputPath('home-weekly-advice.png')})
  await page.getByRole('button', { name: /Dynasties Championship runs/ }).click()
  await expect(page.locator('.si-screen-title')).toHaveText('League History')
})

test('a new account gets a concrete connection step without demonstration teams', async ({ page }) => {
  await seed(page, [])
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Connect your first league' })).toBeVisible()
  await expect(page.getByLabel('League provider')).toBeVisible()
  await expect(page.locator('.home-team-card')).toHaveCount(0)
  await expect(page.getByText('Bring your matchups, lineup checks, and league insights into one home. Choose a provider to connect your first team.')).toBeVisible()
})
