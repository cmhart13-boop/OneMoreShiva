import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import type { SavedLeague } from '../../lib/types'

const names = ['Not Another Shiva', 'Shiva 2.0', 'Shiva Kamini Somakandarkram', 'Fourth League', 'Fifth League']

async function seed(page: Page, count: number) {
  const leagues: SavedLeague[] = names.slice(0, count).map((name, index) => ({
    id: String(index + 1), league_id: String(index + 1), league_name: name, team_id: 1, season: 2026, provider: 'espn',
    league_data: {
      league: { id: String(index + 1), name, season: 2026, provider: 'espn', scoringPeriod: 12,
        matchupPeriod: 12, rosterSlots: [], scoringSettings: {} },
      teams: [{ id: 1, name: `${name} Team`, owners: [], wins: 1, losses: 0 }],
      roster: [], freeAgents: [],
    },
  }))
  await page.route('**/api/auth/session', route => route.fulfill({ json: { user: { id: 'test', email: 'test@example.com' } } }))
  await page.route('**/api/leagues*', route => route.fulfill({ json: { leagues } }))
  for (const path of ['scoreboard', 'rankings', 'news', 'defense-matchups']) {
    await page.route(`**/api/${path}*`, route => route.fulfill({ json: { games: [], players: [], articles: [] } }))
  }
}

async function swipe(page: Page, direction: 'left' | 'right') {
  const card = page.getByRole('article', { name: 'My Teams' })
  await card.evaluate((element, sign) => {
    const dispatch = (name: string, x: number) => element.dispatchEvent(Object.assign(
      new Event(name, { bubbles: true }), {
        [name === 'touchend' ? 'changedTouches' : 'touches']: [{ clientX: x, clientY: 160 }],
      },
    ))
    dispatch('touchstart', 180)
    dispatch('touchmove', 180 + sign * 80)
    dispatch('touchend', 180 + sign * 130)
  }, direction === 'left' ? -1 : 1)
}

test('opens on Shiva 1 and cycles in either direction with the active dot centered', async ({ page }) => {
  await seed(page, 3)
  await page.goto('/')
  const card = page.getByRole('article', { name: 'My Teams' })
  const dots = page.getByRole('navigation', { name: 'Team cards' }).getByRole('button')
  await expect(card.getByRole('heading')).toHaveText(names[2])
  await expect(dots).toHaveCount(3)
  await expect(dots.nth(1)).toHaveAttribute('aria-current', 'true')
  await expect(dots.nth(0)).toHaveAccessibleName(`Select ${names[0]}`)
  await expect(dots.nth(2)).toHaveAccessibleName(`Select ${names[1]}`)
  await swipe(page, 'left')
  await expect(page.locator('.shiva-carousel-track')).toHaveAttribute('data-moving', 'true')
  await expect(card.getByRole('heading')).toHaveText(names[1])
  await swipe(page, 'left')
  await expect(card.getByRole('heading')).toHaveText(names[0])
  await swipe(page, 'left')
  await expect(card.getByRole('heading')).toHaveText(names[2])
  await swipe(page, 'right')
  await expect(card.getByRole('heading')).toHaveText(names[0])
  await expect(dots.nth(1)).toHaveAttribute('aria-current', 'true')
  await page.reload()
  await expect(card.getByRole('heading')).toHaveText(names[2])
})

for (const count of [4, 5]) {
  test(`shows one dot per team with ${count} leagues`, async ({ page }) => {
    await seed(page, count)
    await page.goto('/')
    const dots = page.getByRole('navigation', { name: 'Team cards' }).getByRole('button')
    await expect(dots).toHaveCount(count)
    await expect(dots.nth(Math.floor((count - 1) / 2))).toHaveAttribute('aria-current', 'true')
  })
}
