import { expect, test } from '@playwright/test'
import { signedInAccount } from './account-fixture'
import { dynastyRuns, seasons } from '../../lib/history-records'

test('All 22 finals and each non-overlapping dynasty use the verified ESPN archive', () => {
  const completed = seasons.filter((s) => s.complete)
  expect(completed).toHaveLength(22)
  expect(completed.reduce((n, s) => n + s.picks, 0)).toBe(3424)
  expect(completed.every((s) => s.teams.filter((t) => t.finish === 1).length === 1)).toBe(true)
  const runs = dynastyRuns()
  expect(runs).toHaveLength(10)
  expect(runs[0]).toMatchObject({ manager: 'Chris Hart', start: 2015, end: 2018, finals: 5, opportunities: 7 })
  expect(runs[0].trophies).toHaveLength(4)
  for (const [i, r] of runs.entries())
    expect(
      runs
        .slice(i + 1)
        .some((other) => other.manager === r.manager && other.end >= r.start && other.start <= r.end),
    ).toBe(false)
  const kamini = dynastyRuns('1465338')
  expect(kamini.every((r) => r.selected.every((s) => s.league === '1465338'))).toBe(true)
})

test('Home preview opens both leagues and History filters records, trophies and draft rounds', async ({
  page,
}, testInfo) => {
  await page.route('**/api/shiva-history', (route) => route.fulfill({ json: { latest: [] } }))
  await signedInAccount(page)
  await page.route('**/api/news*', (route) => route.fulfill({ json: { articles: [] } }))
  await page.route('**/api/rankings*', (route) => route.fulfill({ json: { players: [] } }))
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  const home = page.getByRole('region', { name: 'Playoff Push' })
  await home.getByRole('button', { name: 'Dynasties', exact: true }).click()
  await expect(home.locator('li')).toHaveCount(3)
  await home.getByRole('button', { name: 'All dynasties' }).click()
  await expect(page.getByRole('heading', { name: 'Shiva Dynasty Runs' })).toBeVisible()
  await expect(page.getByLabel('League', { exact: true })).toHaveValue('both')
  await expect(page.locator('.hist-run')).toHaveCount(10)
  await expect(page.locator('.hist-run').first().locator('.hist-prize')).toHaveCount(4)
  await page.getByLabel('League', { exact: true }).selectOption('1465338')
  await page.getByRole('button', { name: 'Championships', exact: true }).click()
  await page.screenshot({path:testInfo.outputPath('titles.png')})
  await expect(page.locator('.hist-card').first().locator('.hist-prize')).toHaveCount(5)
  await page.getByRole('button', { name: 'Record Book' }).click()
  await expect(page.locator('.hist-scroll tbody tr').first()).toContainText('1,979.4')
  await page.getByLabel('Leaderboard').selectOption('Four-year win leaders')
  await expect(page.locator('.hist-scroll tbody tr').first()).toContainText('45–11')
  await page.getByRole('navigation', {name:'History sections'}).getByRole('button', { name: 'Sako: Worst of the Worst', exact:true }).click()
  for (const region of ['.hist-tabs','.season-ranks']) {
    expect(await page.locator(region).evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBeTruthy()
  }
  await page.screenshot({path:testInfo.outputPath('sako.png')})
  await page.getByLabel('League', { exact: true }).selectOption('1506903')
  const worst = page.locator('.hist-scroll tbody tr')
  await expect(worst).toHaveCount(10)
  await expect(worst.first()).toContainText('Dustin Hodges')
  await expect(worst.first()).toContainText('2018')
  await expect(worst.first()).toContainText('2–11')
  await expect(worst.nth(1)).toContainText('Garrett Schoudt')
  await page.getByRole('button', { name: 'By Year' }).click()
  await page.getByLabel('League', { exact: true }).selectOption('1465338')
  await page.getByLabel('Year', { exact: true }).selectOption('2014')
  await page.getByText('Draft board', { exact: false }).click()
  await expect(page.locator('.hist-draft tbody tr')).toHaveCount(128)
  await expect(page.locator('.hist-draft tbody tr').last()).toContainText('16 / 128')
  await expect(page.locator('.hist-draft tbody')).toContainText('D/ST')
  await page.getByLabel('Team', { exact: true }).selectOption('1')
  await expect(page.locator('.hist-draft tbody tr')).toHaveCount(16)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
  expect(errors).toEqual([])
})
