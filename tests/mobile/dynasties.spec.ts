import { expect, test } from '@playwright/test'
import { signedInAccount } from './account-fixture'
import { dynastyRuns, record, scoped, seasons } from '../../lib/history-records'

test('All 22 finals and each non-overlapping dynasty use the verified ESPN archive', () => {
  const completed = seasons.filter((s) => s.complete)
  expect(completed).toHaveLength(22)
  expect(completed.reduce((n, s) => n + s.picks, 0)).toBe(3424)
  expect(completed.every((s) => s.teams.filter((t) => t.finish === 1).length === 1)).toBe(true)
  const runs = dynastyRuns()
  expect(runs).toHaveLength(10)
  expect([...new Set(runs.map((r) => r.end - r.start + 1))].sort()).toEqual([2, 3, 4])
  expect(runs[0]).toMatchObject({ manager: 'Chris Hart', start: 2015, end: 2018, finals: 5, opportunities: 7 })
  expect(runs[0].trophies).toHaveLength(4)
  expect(runs[0].leagueSummaries).toEqual([
    { league: '1465338', years: [2015, 2016, 2017, 2018], championships: 3, finals: 3 },
    { league: '1506903', years: [2016, 2017, 2018], championships: 1, finals: 2 },
  ])
  expect(runs.find((r) => r.manager === 'Chris Hart' && r.start === 2023)?.leagueSummaries).toEqual([
    { league: '1465338', years: [2023, 2024, 2025], championships: 2, finals: 3 },
    { league: '1506903', years: [2023, 2024, 2025], championships: 1, finals: 1 },
  ])
  expect(runs.find((r) => r.manager === 'Dustin Hodges' && r.start === 2019)?.leagueSummaries).toContainEqual(
    { league: '1506903', years: [2020], championships: 1, finals: 1 },
  )
  expect(runs.find((r) => r.manager === 'Zack Brower' && r.start === 2023)?.leagueSummaries).toContainEqual(
    { league: '1465338', years: [2023, 2024, 2025], championships: 0, finals: 0 },
  )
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
      expect(run.leagues).toEqual([...new Set(expected.map((t) => t.league))].sort())
      expect(run.opportunities).toBe(expected.length)
      const totals = expected.reduce((a, t) => ({
        w: a.w + t.w, l: a.l + t.l, t: a.t + t.t,
      }), { w: 0, l: 0, t: 0 })
      expect(run.combinedRecord).toEqual(totals)
      expect(new Set(expected.map((t) => t.year)).size).toBe(run.end - run.start + 1)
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
  expect(first.highlights.join(' ')).toContain('First back-to-back champion in Shiva Kamini (2015–2016)')
  expect(first.highlights.join(' ')).toContain('First to win both leagues in the same season (2016)')
  expect(later.highlights.join(' ')).toContain('Won both leagues in 2024')
  expect(later.highlights.join(' ')).not.toContain('First')
  expect(dynastyRuns('1465338')[0].highlights.join(' ')).not.toContain('both leagues')
})

test('Home League insights opens both leagues and History filters records, trophies and draft rounds', async ({
  page,
}, testInfo) => {
  await page.route('**/api/shiva-history', (route) => route.fulfill({ json: { latest: [] } }))
  await signedInAccount(page)
  await page.route('**/api/news*', (route) => route.fulfill({ json: { articles: [] } }))
  await page.route('**/api/rankings*', (route) => route.fulfill({ json: { players: [] } }))
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  const insights = page.getByRole('region', { name: 'League insights' })
  await expect(insights.getByRole('heading', { name: 'League insights' })).toBeVisible()
  await insights.getByRole('button', { name: /Dynasties Championship runs, by league/ }).click()
  await expect(page.getByRole('heading', { name: 'Dynasty Runs', exact: true })).toBeVisible()
  await expect(page.locator('.hist-meta')).toContainText('two to four years')
  await expect(page.locator('.hist-method')).toHaveCount(0)
  await expect(page.getByLabel('League', { exact: true })).toHaveValue('both')
  await expect(page.locator('.hist-run')).toHaveCount(10)
  const first = page.locator('.hist-run').first()
  await expect(first.locator('.hist-run-leagues')).toHaveText('Shiva Kamini & Shiva 2.0')
  await expect(first.locator('.hist-prize')).toHaveCount(4)
  await expect(first.getByRole('img', { name: '2016 Shiva Kamini champion' })).toBeVisible()
  await expect(first.getByRole('img', { name: '2016 Shiva 2.0 champion' })).toBeVisible()
  await expect(first.locator('.hist-prize-year')).toHaveText(['2015', '2016', '2016', '2018'])
  await expect(first.locator('.hist-prize-league')).toHaveText([
    'Shiva Kamini', 'Shiva Kamini', 'Shiva 2.0', 'Shiva Kamini',
  ])
  for (const caption of await first.locator('.hist-prize-year, .hist-prize-league').all())
    await expect(caption).toBeVisible()
  await expect(first.locator('.hist-run-league-heading h4')).toHaveText(['Shiva Kamini', 'Shiva 2.0'])
  await expect(first.locator('.hist-run-league-heading span')).toHaveText(['2015–2018', '2016–2018'])
  await expect(first.locator('.hist-run-stats dd')).toHaveText([
    '3 out of 4 years', '3 out of 4 years', '1 out of 3 years', '2 out of 3 years', '61–30',
  ])
  await expect(first.locator('.hist-run-total dt')).toHaveText('Combined record')
  await expect(page.locator('.hist-run-summary').filter({ hasText: 'seasons' })).toHaveCount(0)
  const later = page.locator('.hist-run').nth(1)
  await expect(later.locator('.hist-run-league-heading span')).toHaveText(['2023–2025', '2023–2025'])
  await expect(later.locator('.hist-run-league .hist-run-stats dd')).toHaveText([
    '2 out of 3 years', '3 out of 3 years', '1 out of 3 years', '1 out of 3 years',
  ])
  const dustin = page.locator('.hist-run').filter({
    has: page.getByRole('heading', { name: 'Dustin Hodges', exact: true }),
  }).filter({ has: page.locator('.hist-years', { hasText: '2019–2020' }) })
  const oneYear = dustin.getByRole('region', { name: 'Shiva 2.0 results', exact: true })
  await expect(oneYear.locator('.hist-run-league-heading span')).toHaveText('2020')
  await expect(oneYear.locator('dd')).toHaveText(['1 out of 1 year', '1 out of 1 year'])
  await expect(first).not.toContainText('36–16')
  await expect.poll(() => first.locator('.hist-award img').evaluateAll((images) =>
    images.length === 4 && images.every((img) =>
      img instanceof HTMLImageElement && img.complete && img.naturalWidth > 0)
  )).toBe(true)
  expect(await first.locator('.hist-award').evaluateAll((awards) => {
    const boxes = awards.map((award) => award.getBoundingClientRect())
    return boxes.length === 4 && boxes.every((b) => b.height >= 72 && b.top === boxes[0].top)
  })).toBe(true)
  await first.screenshot({ path: testInfo.outputPath('dynasty-run.png') })
  await first.locator('summary').click()
  const lines = first.locator('.hist-line')
  await expect(lines).toHaveCount(7)
  await expect(lines.filter({ hasText: 'Champion' })).toHaveCount(4)
  await expect(lines.filter({ hasText: '2016' })).toContainText([
    /Shiva Kamini · Champion.*9–4/, /Shiva 2\.0 · Champion.*10–3/,
  ])
  await expect(first).not.toContainText('ranking record')
  await expect(first).toContainText('First back-to-back champion')
  await expect(first).toContainText('First to win both leagues')
  await page.getByLabel('League', { exact: true }).selectOption('1465338')
  await expect(first.locator('.hist-run-league')).toHaveCount(1)
  await expect(first.locator('.hist-run-league-heading h4')).toHaveText('Shiva Kamini')
  await expect(first.locator('.hist-run-league-heading span')).toHaveText('2015–2018')
  await expect(first.locator('.hist-run-stats dd')).toHaveText(['3 out of 4 years', '3 out of 4 years', '35–17'])
  await expect(first.locator('.hist-run-total dt')).toHaveText('Total record')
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
