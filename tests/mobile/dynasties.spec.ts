import { expect, test } from '@playwright/test'
import { signedInAccount } from './account-fixture'
import { dynastyRuns, record, runSummary, scoped, seasons } from '../../lib/history-records'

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

test('Every league result is visible while only one record per year counts for ranking', () => {
  for (const scope of ['both', '1465338', '1506903']) {
    const rows = scoped(scope)
    for (const run of dynastyRuns(scope)) {
      const expected = rows.filter((r) =>
        r.manager === run.manager && r.year >= run.start && r.year <= run.end
      ).sort((a, b) => a.year - b.year || a.league.localeCompare(b.league))
      expect(run.breakdown).toEqual(expected)
      expect(run.selected.map((r) => r.year)).toEqual([...new Set(expected.map((r) => r.year))])
      expect(run.breakdown.filter((r) => r.finish === 1)).toEqual(run.trophies)
      expect(run.breakdown.filter((r) => r.finish <= 2)).toHaveLength(run.finals)
    }
  }
})

test('The first repeat and the first sweep both belong to the 2015–2018 run', () => {
  const [first, later] = dynastyRuns('both', [...seasons].reverse())
  expect(first.breakdown.filter((r) => r.year === 2016).map((r) => [r.league, r.finish, record(r)]))
    .toEqual([['1465338', 1, '9–4'], ['1506903', 1, '10–3']])
  expect(record(first)).toBe('36–16')
  expect(record(first.combinedRecord)).toBe('61–30')
  expect(runSummary(first)).toContain('First back-to-back champion in Shiva Kamini (2015–2016)')
  expect(runSummary(first)).toContain('First to win both leagues in the same season (2016)')
  expect(runSummary(later)).toContain('Won both leagues in 2024')
  expect(runSummary(later)).not.toContain('First')
  expect(runSummary(dynastyRuns('1465338')[0])).not.toContain('both leagues')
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
  const first = page.locator('.hist-run').first()
  await expect(first.locator('.hist-prize')).toHaveCount(4)
  await first.locator('summary').click()
  const lines = first.locator('.hist-line')
  await expect(lines).toHaveCount(7)
  await expect(lines.filter({ hasText: 'Champion' })).toHaveCount(4)
  await expect(lines.filter({ hasText: '2016' })).toContainText([
    /Shiva Kamini · Champion.*9–4/, /Shiva 2\.0 · Champion.*10–3/,
  ])
  await expect(first.getByRole('img', { name: 'Counts toward ranking record' })).toHaveCount(4)
  await expect(first.locator('.hist-numbers')).toContainText('36–16')
  await expect(first.locator('.hist-totals')).toContainText('61–30')
  await expect(first).toContainText('First back-to-back champion')
  await expect(first).toContainText('First to win both leagues')
  await page.getByLabel('League', { exact: true }).selectOption('1465338')
  await expect(first.locator('.hist-line')).toHaveCount(4)
  await expect(first).not.toContainText('Shiva 2.0')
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
