import { expect, test } from '@playwright/test'

test('trade workspace builds offers, filters player tiers and finds a roster fit', async ({ page }) => {
  const squads = [
    { id: 1, name: 'My Team', owners: ['Chris'], wins: 7, losses: 5 },
    { id: 2, name: 'North Division', owners: ['Morgan'], wins: 6, losses: 6 },
  ]
  const players = [
    { id:'1', name:'Starting Quarterback', pos:'QB', team:'BUF', projectedPoints:20, remainingPoints:100 },
    { id:'2', name:'Lead Runner', pos:'RB', team:'DET', projectedPoints:19, remainingPoints:110 },
    { id:'3', name:'Depth Runner', pos:'RB', team:'KC', projectedPoints:15, remainingPoints:80 },
  ]
  const league = {
    league:{ id:'12345',name:'Shiva',provider:'espn',season:2026,scoringPeriod:13,matchupPeriod:13,rosterSlots:['QB','RB'],scoringSettings:{} },
    teams:squads,
    roster:players.map((player, index) => ({ playerId:player.id, player:player.name,
      teamId:index === 0 ? 1 : 2, position:player.pos, slot:player.pos, projectedPoints:player.projectedPoints })),
    freeAgents:[],
  }
  await page.route('**/api/auth/session', route => route.fulfill({ json:{user:{id:'1',email:'owner@example.com'}} }))
  await page.route('**/api/leagues*', route => route.fulfill({ json:{leagues:[{
    id:'shiva',provider:'espn',season:2026,league_id:'12345',team_id:1,league_data:league,
  }]}}))
  await page.route('**/api/rankings*', route => route.fulfill({ json:{players,week:13} }))
  await page.route('**/api/defense-matchups*', route => route.fulfill({ json:{defenses:{}} }))
  await page.route('**/api/scoreboard*', route => route.fulfill({ json:{games:[]} }))
  await page.route('**/api/news*', route => route.fulfill({ json:{articles:[]} }))

  await page.goto('/')
  await page.getByRole('button',{name:'More',exact:true}).click()
  await page.getByRole('button',{name:'Trade Analyzer',exact:true}).click()
  await expect(page.getByRole('heading',{name:'Trade Navigator'})).toBeVisible()
  await page.getByRole('button',{name:'Add Starting Quarterback to send'}).click()
  await page.getByRole('button',{name:/You receive/}).click()
  await page.getByLabel('Search trade players').fill('depth')
  await page.getByRole('button',{name:'Add Depth Runner to receive'}).click()
  await page.getByRole('button',{name:'View Analysis'}).click()
  await expect(page.getByRole('status')).toContainText('−20.0')

  await page.getByRole('button',{name:'Value Charts'}).click()
  await page.getByLabel('Manager',{exact:true}).selectOption('Morgan')
  await page.getByLabel('NFL team',{exact:true}).selectOption('DET')
  await expect(page.getByRole('button',{name:/Lead Runner/})).toBeVisible()
  await expect(page.getByRole('button',{name:/Depth Runner/})).toHaveCount(0)
  await expect(page.getByRole('heading',{name:'Tier 1'})).toBeVisible()

  await page.getByRole('button',{name:'Partner Finder'}).click()
  await page.getByLabel('Position you want').selectOption('RB')
  await page.getByLabel('Player you can offer').selectOption('1')
  await expect(page.locator('.trade-fit')).toContainText('1 beyond starting RB spots')
  await page.getByRole('button',{name:'Build offer'}).click()
  await expect(page.getByRole('button',{name:'Remove Depth Runner',exact:true})).toBeVisible()
})

test('sign-in submits an existing password shorter than the new-account policy', async ({ page }) => {
  await page.route('**/api/auth/session', route => route.fulfill({ json:{user:null} }))
  await page.route('**/api/leagues*', route => route.fulfill({ json:{leagues:[]} }))
  await page.route('**/api/rankings*', route => route.fulfill({ json:{players:[]} }))
  await page.route('**/api/news*', route => route.fulfill({ json:{articles:[]} }))
  let payload: { email?: string; password?: string } = {}
  await page.route('**/api/auth/signin', route => {
    payload = route.request().postDataJSON()
    return route.fulfill({ json:{user:{id:'1',email:'owner@example.com',firstName:'Chris'}} })
  })
  await page.goto('/')
  await page.getByRole('dialog',{name:'Welcome to Shiva'}).getByRole('button',{name:'Log In',exact:true}).click()
  const dialog = page.getByRole('dialog',{name:'Shiva account'})
  await dialog.getByLabel('Email', {exact:true}).fill('owner@example.com')
  await dialog.getByLabel('Password').fill('abc123')
  await dialog.getByRole('button',{name:'Sign In',exact:true}).last().click()
  await expect(dialog).toHaveCount(0)
  expect(payload).toMatchObject({ email:'owner@example.com', password:'abc123' })
  await expect(page.getByRole('button',{name:/Open Shiva account for Chris/})).toBeVisible()
})
