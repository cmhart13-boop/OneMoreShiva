import { expect, test } from '@playwright/test'
import { savedLeague } from './account-fixture'

test('cold launch never paints the connect-league placeholder for a signed-in manager', async ({ page }) => {
  const row = { ...savedLeague, league_data: { ...savedLeague.league_data,
    teams: [...savedLeague.league_data.teams, { id:'2',name:'Opponent',owners:[],wins:0,losses:0 }],
    matchups:[{period:1,homeTeamId:'1',awayTeamId:'2',homeScore:31.5,awayScore:20.1,homeProjected:101,awayProjected:94}]
  }}
  await page.addInitScript(() => {
    const bad = () => {
      if (document.body?.innerText.includes('Connect your league to see your matchup.')) {
        (window as any).__startupFlash = true
      }
    }
    new MutationObserver(bad).observe(document,{childList:true,subtree:true,characterData:true})
  })
  let savedRequests=0
  await page.route('**/api/auth/session',r=>r.fulfill({json:{user:{id:'manager',email:'manager@example.test'}}}))
  await page.route('**/api/leagues*',async r=>{
    const live=new URL(r.request().url()).searchParams.has('live')
    if(!live)savedRequests++
    await new Promise(resolve=>setTimeout(resolve,live?4000:600))
    await r.fulfill({json:{leagues:[row]}})
  })
  await page.route('**/api/rankings*',async r=>{
    await new Promise(resolve=>setTimeout(resolve,900))
    await r.fulfill({json:{players:[],season:2026,week:1}})
  })
  for(const path of ['scoreboard','news','defense-matchups'])await page.route('**/api/'+path+'*',r=>r.fulfill({json:{games:[],articles:[]}}))
  await page.goto('/',{waitUntil:'domcontentloaded'})
  await expect(page.getByLabel('Shiva IQ loading')).toBeVisible()
  const card=page.getByRole('article',{name:'My Teams'})
  await expect(card.getByRole('heading')).toHaveText('Test League')
  await expect(card).toContainText('31.5')
  await expect(page.getByLabel('Shiva IQ loading')).toHaveCount(0)
  await expect(page.getByText('Connect your league to see your matchup.')).toHaveCount(0)
  expect(await page.evaluate(()=>Boolean((window as any).__startupFlash))).toBe(false)
  expect(savedRequests).toBe(1)
})
