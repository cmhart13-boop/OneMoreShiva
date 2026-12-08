import { expect, test } from '@playwright/test'
import { savedLeague } from './account-fixture'

test('account settings, recovery and theme preference work across a reload', async ({ page }) => {
  const user = { id: 'test', email: 'manager@example.test', firstName: 'Chris', lastName: 'Hart', username: '' }
  await page.route('**/api/auth/session', route => route.fulfill({json:{user}}))
  await page.route('**/api/leagues*', route => route.fulfill({json:{leagues:[savedLeague]}}))
  await page.route('**/api/auth/profile', route => {
    expect(route.request().postDataJSON()).toEqual({name:'Chris Hart', username:'commissioner'})
    user.username = 'commissioner'
    return route.fulfill({json:{user}})
  })
  await page.route('**/api/auth/change-password', route => {
    expect(route.request().postDataJSON()).toEqual({email:user.email, password:'sample-change-42'})
    return route.fulfill({json:{ok:true}})
  })
  await page.goto('/settings')
  await expect(page.getByRole('button', {name:'My Account'})).toHaveAttribute('aria-pressed','true')
  await expect(page.getByLabel('Email',{exact:true})).toHaveValue(user.email)
  await page.getByLabel('Username').fill('commissioner')
  await page.getByRole('button',{name:'Save changes'}).click()
  await expect(page.getByRole('status')).toHaveText('Account details saved.')
  await page.getByRole('link',{name:'Reset my password'}).click()
  await page.getByLabel('Registered email').fill(user.email)
  await page.getByLabel('New password',{exact:true}).fill('sample-change-42')
  await page.getByLabel('Confirm new password').fill('sample-change-42')
  await page.getByRole('button',{name:'Save new password'}).click()
  await page.getByRole('link',{name:'Back to My Account'}).click()
  await page.getByRole('button',{name:'App Settings'}).click()
  await page.getByRole('radio',{name:/Light/i}).check()
  await expect(page.locator('body')).toHaveCSS('background-color','rgb(245, 247, 250)')
  await page.reload()
  await expect(page.getByLabel('Username')).toHaveValue('commissioner')
  await page.getByRole('button',{name:'App Settings'}).click()
  await expect(page.getByRole('radio',{name:/Light/i})).toBeChecked()
  await page.getByRole('link',{name:'Back to Home'}).click()
  await expect(page.locator('.shiva-app')).toHaveCSS('background-color','rgb(245, 247, 250)')
  await expect(page.getByRole('link',{name:'Settings',exact:true})).toBeVisible()
})

test('emailed recovery link opens its form, drops the token from the URL and handles expired links', async ({page}) => {
  const token = 'simulated-recovery-session'
  await page.route('**/api/auth/reset-password', route => {
    expect(route.request().headers().authorization).toBe('Bearer ' + token)
    expect(route.request().postDataJSON()).toEqual({password:'new-password-example'})
    return route.fulfill({json:{ok:true}})
  })
  await page.goto('/#access_token=' + token + '&type=recovery')
  await expect(page.getByRole('heading',{name:'Choose a new password'})).toBeVisible()
  await expect(page).toHaveURL(/\/reset-password$/)
  await page.getByLabel('New password',{exact:true}).fill('new-password-example')
  await page.getByLabel('Confirm new password').fill('not-the-same')
  await page.getByRole('button',{name:'Save new password'}).click()
  await expect(page.locator('main').getByRole('alert')).toHaveText('The passwords must match.')
  await page.getByLabel('Confirm new password').fill('new-password-example')
  await page.getByRole('button',{name:'Save new password'}).click()
  await expect(page.getByRole('heading',{name:'Password updated'})).toBeVisible()
  await page.goto('/#error=access_denied&error_code=otp_expired')
  await expect(page.getByLabel('Registered email')).toBeVisible()
  await expect(page.locator('main').getByRole('alert')).toContainText('invalid or expired')
})
