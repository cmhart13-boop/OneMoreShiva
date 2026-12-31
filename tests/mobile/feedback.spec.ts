import { expect, test, type Page } from '@playwright/test'
import { savedLeague } from './account-fixture'

const SHARE_FEEDBACK = 'Share Feedback'

const manager = { id: 'manager', email: 'manager@example.test', firstName: 'Test', lastName: 'Manager' }
const entry = {
  id: '3c4e8482-855e-43aa-97c3-55fe0b90f1ca', senderName: 'Test Manager', senderEmail: manager.email,
  categories: ['tools', 'bugs'], preview: 'The lineup comparison lost my selection.', pageName: 'Start / Sit', pagePath: '/',
  createdAt: '2026-12-31T13:00:00Z', readAt: null as string | null, status: 'open',
  message: 'The lineup comparison lost my selection.\n\nExpected: keep both players.\nActual: the second player cleared.',
  leagueContext: { provider: 'espn', leagueId: '123', leagueName: 'Test League' },
}

async function account(page: Page, { owner = false, missingName = false, expired = false } = {}) {
  let profileName = missingName ? '' : 'Test Manager'
  let accessCalls = 0
  await page.route('**/api/auth/session', route => route.fulfill({ json: { user: manager } }))
  await page.route('**/api/leagues*', route => route.fulfill({ json: { leagues: [savedLeague] } }))
  await page.route('**/api/feedback/access', route => {
    accessCalls++
    if (expired && accessCalls === 1) return route.fulfill({ status: 401, json: { error: 'Sign in.' } })
    return route.fulfill({ json: { isOwner: owner, unreadCount: owner ? 1 : 0, user: { id: manager.id, name: profileName, email: manager.email } } })
  })
  await page.route('**/api/auth/profile', async route => {
    profileName = route.request().postDataJSON().name
    return route.fulfill({ json: { user: { ...manager, firstName: profileName.split(' ')[0] } } })
  })
  for (const path of ['rankings', 'scoreboard', 'news', 'defense-matchups', 'shiva-history', 'game-weather']) {
    await page.route('**/api/' + path + '*', route => route.fulfill({ json: { players: [], games: [], articles: [], latest: [], season: 2026, week: 17 } }))
  }
}

test('feedback stays on the current page, accepts multiple topics, and preserves full text', async ({ page }) => {
  await account(page)
  const submitted: any[] = []
  await page.route('**/api/feedback', async route => {
    submitted.push(route.request().postDataJSON())
    await route.fulfill({ status: 201, json: { id: entry.id, createdAt: entry.createdAt } })
  })
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'League History', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'League History', exact: true }).click()
  const headerFeedback = page.locator('.shiva-header').getByRole('button', { name: SHARE_FEEDBACK, exact: true })
  await expect(headerFeedback).toBeVisible()
  await expect(page.locator('.feedback-dock')).toHaveCount(0)
  await headerFeedback.click()
  const dialog = page.getByRole('dialog', { name: 'Share your feedback' })
  await expect(dialog).toBeVisible()
  await expect(dialog.locator('.feedback-source')).toHaveText('AboutLeague History')
  await expect(dialog.getByRole('checkbox')).toHaveCount(8)
  await dialog.getByRole('checkbox', { name: 'Tools', exact: true }).check()
  await dialog.getByRole('checkbox', { name: 'Format / Layout', exact: true }).check()
  const message = 'Please make the trophy year clearer.\n\nThe names look great — this is detailed feedback. 🏆'
  await dialog.getByLabel('Your feedback', { exact: true }).fill(message)
  await dialog.getByRole('button', { name: 'Minimize feedback and keep draft' }).click()
  await expect(page.getByRole('dialog', { name: 'Share your feedback' })).toHaveCount(0)
  await expect(page.locator('.si-screen-title')).toHaveText('League History')
  await page.getByRole('button', { name: SHARE_FEEDBACK, exact: true }).click()
  await expect(dialog.getByLabel('Your feedback', { exact: true })).toHaveValue(message)
  await expect(page).toHaveURL(/\/$/)
  await dialog.getByRole('button', { name: 'Submit feedback' }).click()
  await expect(page.getByRole('heading', { name: 'Feedback received' })).toBeVisible()
  expect(submitted).toHaveLength(1)
  expect(submitted[0]).toMatchObject({ categories: ['tools', 'layout'], message, pageName: 'League History', pagePath: '/', leagueContext: { provider: 'espn', leagueId: '123', leagueName: 'Test League' } })
  expect(submitted[0]).not.toHaveProperty('senderEmail')
  expect(submitted[0]).not.toHaveProperty('senderName')
  await page.getByRole('button', { name: 'Done', exact: true }).click()
  await expect(page.locator('.si-screen-title')).toHaveText('League History')
  expect(await page.evaluate(() => sessionStorage.getItem('shiva-feedback-draft:manager'))).toBeNull()
})

test('uncertain delivery keeps the exact draft and retry ID across a reload', async ({ page }) => {
  await account(page)
  const requests: any[] = []
  await page.route('**/api/feedback', async route => {
    requests.push(route.request().postDataJSON())
    if (requests.length === 1) return route.abort('failed')
    return route.fulfill({ status: 201, json: { id: entry.id, createdAt: entry.createdAt } })
  })
  await page.goto('/settings')
  await page.getByRole('button', { name: SHARE_FEEDBACK, exact: true }).click()
  await page.getByRole('checkbox', { name: 'Issues / Bugs' }).check()
  await page.getByLabel('Your feedback', { exact: true }).fill('Do not lose this message.\nSecond line remains intact.')
  await page.getByRole('button', { name: 'Submit feedback' }).click()
  await expect(page.getByRole('dialog', { name: 'Share your feedback' }).getByRole('alert')).toContainText('could not confirm delivery')
  await expect(page.getByLabel('Your feedback', { exact: true })).toBeDisabled()
  await page.reload()
  await page.getByRole('button', { name: SHARE_FEEDBACK, exact: true }).click()
  await expect(page.getByLabel('Your feedback', { exact: true })).toHaveValue(requests[0].message)
  await page.getByRole('button', { name: 'Confirm delivery' }).click()
  await expect(page.getByRole('heading', { name: 'Feedback received' })).toBeVisible()
  expect(requests).toHaveLength(2)
  expect(requests[1]).toEqual(requests[0])
})

test('legacy users add a real name inline and submit a long message without truncation', async ({ page }) => {
  await account(page, { missingName: true })
  let captured: any
  await page.route('**/api/feedback', route => { captured = route.request().postDataJSON(); return route.fulfill({ status: 201, json: { id: entry.id, createdAt: entry.createdAt } }) })
  await page.goto('/settings')
  await page.getByRole('button', { name: SHARE_FEEDBACK, exact: true }).click()
  await page.getByRole('checkbox', { name: 'Other', exact: true }).check()
  const message = 'Detailed paragraph.\n'.repeat(1000)
  await page.getByLabel('Your feedback', { exact: true }).fill(message)
  await page.getByLabel('Your full name').fill('Chris Hart')
  await page.getByRole('button', { name: 'Submit feedback' }).click()
  await expect(page.getByRole('heading', { name: 'Feedback received' })).toBeVisible()
  expect(captured.message).toBe(message)
  await expect(page).toHaveURL(/\/settings$/)
})

test('owner inbox opens individual messages, marks read, and keeps the complete body', async ({ page }) => {
  await account(page, { owner: true, expired: true })
  let current = { ...entry }
  const patches: any[] = []
  await page.route(/\/api\/feedback\?/, route => route.fulfill({ json: { messages: [current], total: 1, unreadCount: current.readAt ? 0 : 1, hasMore: false } }))
  await page.route('**/api/feedback/' + entry.id, async route => {
    if (route.request().method() === 'PATCH') {
      const patch = route.request().postDataJSON(); patches.push(patch)
      if (patch.isRead !== undefined) current.readAt = patch.isRead ? entry.createdAt : null
      if (patch.status) current.status = patch.status
    }
    return route.fulfill({ json: { message: current } })
  })
  await page.goto('/settings')
  await page.getByRole('link', { name: /Feedback Inbox/ }).click()
  await expect(page).toHaveURL(/\/feedback-inbox$/)
  await expect(page.getByRole('button', { name: /Open unread feedback from Test Manager/ })).toBeVisible()
  await expect(page.locator('.feedback-original-message')).toHaveCount(0)
  await page.getByRole('button', { name: /Open unread feedback from Test Manager/ }).click()
  await expect(page.locator('.feedback-original-message')).toHaveText(entry.message)
  await expect(page.getByRole('button', { name: 'Mark unread', exact: true })).toBeVisible()
  expect(patches).toContainEqual({ isRead: true })
  await page.getByRole('button', { name: 'Mark unread', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Mark read', exact: true })).toBeVisible()
  await page.getByLabel('Submission status').selectOption('in_review')
  await expect(page.getByLabel('Submission status')).toHaveValue('in_review')
  expect(patches).toContainEqual({ status: 'in_review' })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

test('ordinary users cannot open the inbox and never request its messages', async ({ page }) => {
  await account(page)
  let inboxRequests = 0
  await page.route(/\/api\/feedback\?/, route => { inboxRequests++; return route.fulfill({ status: 403, json: { error: 'Private' } }) })
  await page.goto('/feedback-inbox')
  await expect(page.getByRole('heading', { name: 'This inbox is private' })).toBeVisible()
  expect(inboxRequests).toBe(0)
  await expect(page.getByRole('link', { name: /Feedback Inbox/ })).toHaveCount(0)
  await expect(page.getByRole('button', { name: SHARE_FEEDBACK, exact: true })).toBeVisible()
})

test('feedback is reachable during the first league connection without leaving that form', async ({ page }) => {
  await account(page)
  await page.route('**/api/leagues*', route => route.fulfill({ json: { leagues: [] } }))
  await page.goto('/')
  const accountDialog = page.getByRole('dialog', { name: 'Shiva account' })
  await expect(accountDialog.getByLabel('League provider')).toBeVisible()
  await accountDialog.getByRole('button', { name: SHARE_FEEDBACK, exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Share your feedback' })
  await expect(dialog.locator('.feedback-source')).toHaveText('AboutConnecting Leagues')
  expect(await page.locator('.account-overlay').evaluate(element => (element as HTMLElement).inert)).toBe(true)
  await dialog.getByRole('checkbox', { name: 'Connecting Leagues' }).check()
  await dialog.getByRole('button', { name: 'Minimize feedback and keep draft' }).click()
  await expect(page.getByLabel('League provider')).toBeVisible()
  expect(await page.locator('.account-overlay').evaluate(element => (element as HTMLElement).inert)).toBe(false)
  await expect(page).toHaveURL(/\/$/)
})

test('dialog leaves the app visible, contains keyboard focus, and fits the phone viewport', async ({ page }) => {
  await account(page)
  await page.goto('/settings')
  await page.getByRole('button', { name: SHARE_FEEDBACK, exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Share your feedback' })
  const bounds = await dialog.boundingBox()
  const viewport = page.viewportSize()!
  expect(bounds!.x).toBeGreaterThanOrEqual(0)
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(viewport.width)
  expect(bounds!.y).toBeGreaterThan(20)
  expect(bounds!.height).toBeLessThan(viewport.height - 30)
  await page.keyboard.press('Shift+Tab')
  await expect(dialog.getByRole('button', { name: 'Submit feedback' })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(dialog.getByRole('button', { name: 'Minimize feedback and keep draft' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: SHARE_FEEDBACK, exact: true })).toBeFocused()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})
