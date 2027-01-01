import { expect, test } from '@playwright/test'
import { signedInAccount } from './account-fixture'

test.beforeEach(async ({ page }) => {
  await signedInAccount(page)
})

async function assertMobileShell(page:any){
  const body=page.locator('body');await expect(body).toBeVisible()
  const overflow=await page.evaluate(()=>({width:document.documentElement.scrollWidth,viewport:window.innerWidth}))
  expect(overflow.width).toBeLessThanOrEqual(overflow.viewport+2)
  const nav=page.locator('.og-bottom');await expect(nav).toBeVisible();await expect(nav.getByRole('button')).toHaveCount(5)
  const bg=await body.evaluate((el:HTMLElement)=>getComputedStyle(el).backgroundColor);expect(bg).not.toBe('rgb(255, 255, 255)')
}

async function assertHome(page:any){
  const brand = page.getByRole('button', { name: 'Shiva IQ home' })
  const wordmark = brand.locator('.iq-header-type')
  const trophy = brand.locator('img.shiva-lockup-trophy')
  await expect(wordmark).toHaveText('SHIVA IQ')
  await expect(wordmark).toHaveCSS('color', 'rgb(255, 255, 255)')
  await expect(wordmark.getByText('IQ', { exact: true })).toHaveCSS('color', 'rgb(137, 185, 255)')
  await expect(trophy).toHaveAttribute('src', '/shiva-trophy-header.png')
  await expect(trophy).toBeVisible()
  await expect.poll(() => trophy.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0)
  await page.evaluate(() => document.fonts.ready)
  const titleBox = (await wordmark.boundingBox())!
  const trophyBox = (await trophy.boundingBox())!
  expect(trophyBox.x + trophyBox.width).toBeLessThanOrEqual(titleBox.x)
  const lettering = await wordmark.evaluate((element: HTMLElement) => {
    const probe = document.createElement('i')
    probe.style.cssText = 'display:inline-block;width:0;height:0;padding:0;border:0;margin:0;vertical-align:baseline'
    element.append(probe)
    const baseline = probe.getBoundingClientRect().top
    probe.remove()
    const style = getComputedStyle(element)
    const context = document.createElement('canvas').getContext('2d')!
    context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
    const ink = context.measureText('SHIVA IQ')
    return {
      bottom: baseline + ink.actualBoundingBoxDescent,
      height: ink.actualBoundingBoxAscent + ink.actualBoundingBoxDescent,
    }
  })
  // The visible lettering and trophy base share a bottom edge, not a vertical center.
  expect(lettering.height).toBeGreaterThan(0)
  expect(Math.abs(trophyBox.y + trophyBox.height - lettering.bottom)).toBeLessThan(3)
  const lockup = (await brand.locator('.shiva-lockup').boundingBox())!
  expect(Math.abs(lockup.x + lockup.width / 2 - (await page.evaluate(() => window.innerWidth)) / 2)).toBeLessThan(2)
  const dashboard = page.getByRole('region', {name:'League dashboard'})
  await expect(dashboard.getByRole('article',{name:'My Teams'})).toBeVisible()
  await dashboard.getByText('Player insights', {exact:true}).click()
  await expect(dashboard.getByRole('heading',{name:'Key Players'})).toBeVisible()
  await expect(dashboard.getByRole('article',{name:'My Teams'})).toContainText('Test League')
  const features = page.getByRole('navigation',{name:'Shiva features'})
  for (const label of ['Start / Sit','Waivers','Trade Analyzer','Draft Guide','Power Rankings','Draft Grade']) {
    await expect(features.getByRole('button',{name:label,exact:true})).toBeVisible()
  }
  await expect(page.getByRole('heading',{name:'Ask Shiva',exact:true})).toBeVisible()
  await expect(page.getByLabel('Ask Shiva home question')).toBeVisible()
}

test('Shiva home exposes league tools and account controls in the mobile shell',async({page})=>{
  const consoleErrors:string[]=[];const pageErrors:string[]=[]
  page.on('console',msg=>{if(msg.type()==='error')consoleErrors.push(msg.text())});page.on('pageerror',err=>pageErrors.push(err.message))
  await page.route('https://a.espncdn.com/**',route=>route.fulfill({status:200,contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADElEQVR42mNk+M/wHwAF/gL+NqFrWQAAAABJRU5ErkJggg==','base64')}))
  await page.route('**/api/scoreboard*',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({games:[]})}))
  await page.route('**/api/rankings*',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({players:[
    {id:'1',espnId:'1',name:'Alpha Runner',team:'ATL',pos:'RB',rank:1,percentStarted:92,projectedPoints:20},
    {id:'2',espnId:'2',name:'Bravo Receiver',team:'BUF',pos:'WR',rank:2,percentStarted:71,projectedPoints:18},
    {id:'3',espnId:'3',name:'Charlie Tight End',team:'KC',pos:'TE',rank:3,percentStarted:55,projectedPoints:15},
    {id:'4',espnId:'4',name:'Delta Flex',team:'DET',pos:'WR',rank:4,percentStarted:41,projectedPoints:13},
    {id:'5',espnId:'5',name:'Echo Back',team:'LV',pos:'RB',rank:5,percentStarted:10,projectedPoints:8,injuryStatus:'OUT'},
  ]})}))
  await page.goto('/',{waitUntil:'domcontentloaded'});await expect(page.locator('.spec-shell')).toBeVisible();await assertMobileShell(page);await assertHome(page);await page.screenshot({path:'test-results/mobile-home.png',fullPage:true})
  await heroAuthIsViewportSafe(page)
  await page.locator('.og-bottom').getByRole('button',{name:'My Team',exact:true}).click();await assertMobileShell(page)
  await page.locator('.og-bottom').getByRole('button',{name:'Leagues',exact:true}).click();await assertMobileShell(page)
  await page.locator('.og-bottom').getByRole('button',{name:'More',exact:true}).click();await assertMobileShell(page);await expect(page.getByRole('heading',{name:'More Shiva',exact:true})).toBeVisible()
  expect(pageErrors).toEqual([]);expect(consoleErrors.filter(m=>!/Failed to load resource|ERR_NETWORK_ACCESS_DENIED/.test(m))).toEqual([])
})

async function heroAuthIsViewportSafe(page:any){
  await page.getByRole('link',{name:'Settings',exact:true}).click()
  await page.getByRole('button',{name:'Leagues',exact:true}).click()
  await page.getByRole('button',{name:'Manage leagues'}).click()
  const dialogs=page.getByRole('dialog',{name:'Shiva account'});await expect(dialogs).toHaveCount(1);await expect(dialogs).toBeVisible()
  const box=await dialogs.boundingBox();const viewportWidth=await page.evaluate(()=>window.innerWidth);expect(box).not.toBeNull();expect(box!.x).toBeGreaterThanOrEqual(0);expect(box!.x+box!.width).toBeLessThanOrEqual(viewportWidth)
  await dialogs.getByRole('button',{name:'Close',exact:true}).click();await expect(dialogs).toHaveCount(0)
  await page.getByRole('link',{name:'Back to Home'}).click()
}

test('selected league team drives personalized Key Players and roster start sit',async({page})=>{
  const leagueData={league:{id:'12345',provider:'espn',season:2026,name:'Shiva One',scoringPeriod:1,matchupPeriod:1,rosterSlots:['QB','RB','WR','TE','RB'],scoringSettings:{}},teams:[{id:'1',name:'My Selected Team',owners:[],wins:0,losses:0},{id:'2',name:'Other Team',owners:[],wins:0,losses:0}],roster:[
    {teamId:'1',team:'My Selected Team',playerId:'a',player:'Starter Back',slotId:'2',slot:'RB',proTeamId:1,proTeam:'ATL',position:'RB',eligibleSlots:['RB','FLEX'],injuryStatus:'',percentOwned:90,percentStarted:70,projectedPoints:8},
    {teamId:'1',team:'My Selected Team',playerId:'b',player:'Bench Back',slotId:'20',slot:'BE',proTeamId:2,proTeam:'BUF',position:'RB',eligibleSlots:['RB','FLEX'],injuryStatus:'',percentOwned:80,percentStarted:55,projectedPoints:14},
    {teamId:'1',team:'My Selected Team',playerId:'c',player:'Alpha Receiver',slotId:'4',slot:'WR',proTeamId:12,proTeam:'KC',position:'WR',eligibleSlots:['WR','FLEX'],injuryStatus:'',percentOwned:95,percentStarted:86,projectedPoints:18},
    {teamId:'1',team:'My Selected Team',playerId:'d',player:'Alpha Tight End',slotId:'6',slot:'TE',proTeamId:8,proTeam:'DET',position:'TE',eligibleSlots:['TE','FLEX'],injuryStatus:'',percentOwned:85,percentStarted:72,projectedPoints:12},
    {teamId:'1',team:'My Selected Team',playerId:'e',player:'Alpha Quarterback',slotId:'0',slot:'QB',proTeamId:13,proTeam:'LV',position:'QB',eligibleSlots:['QB'],injuryStatus:'',percentOwned:99,percentStarted:92,projectedPoints:20},
    {teamId:'2',team:'Other Team',playerId:'x',player:'Wrong Team Star',slotId:'0',slot:'QB',proTeamId:15,proTeam:'MIA',position:'QB',eligibleSlots:['QB'],injuryStatus:'',percentOwned:99,percentStarted:99,projectedPoints:30}
  ],freeAgents:[],matchups:[{period:1,homeTeamId:'1',awayTeamId:'2',homeScore:null,awayScore:null,homeProjected:72,awayProjected:85}]}
  await page.addInitScript(({league})=>{sessionStorage.setItem('shiva-league',JSON.stringify(league));sessionStorage.setItem('shiva-team-id','1')},{league:leagueData})
  await page.route('**/api/auth/session',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({user:{id:'u1',email:'owner@example.com'}})}))
  await page.route('**/api/leagues*',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({leagues:[{id:'saved',provider:'espn',league_id:'12345',season:2026,team_id:'1',league_name:'Shiva One',team_name:'My Selected Team',league_data:leagueData}]})}))
  await page.route('**/api/scoreboard*',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({games:[{id:'g1',name:'ATL at CAR',date:'',status:'',teams:[{abbreviation:'ATL',homeAway:'away'},{abbreviation:'CAR',homeAway:'home'}]},{id:'g2',name:'BUF vs NYJ',date:'',status:'',teams:[{abbreviation:'BUF',homeAway:'home'},{abbreviation:'NYJ',homeAway:'away'}]}]})}))
  await page.route('**/api/rankings*',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({players:[
    {id:'a',espnId:'a',name:'Starter Back',team:'ATL',pos:'RB',rank:50,percentStarted:70,projectedPoints:8},
    {id:'b',espnId:'b',name:'Bench Back',team:'BUF',pos:'RB',rank:40,percentStarted:55,projectedPoints:14},
    {id:'c',espnId:'c',name:'Alpha Receiver',team:'KC',pos:'WR',rank:10,percentStarted:86,projectedPoints:18},
    {id:'d',espnId:'d',name:'Alpha Tight End',team:'DET',pos:'TE',rank:20,percentStarted:72,projectedPoints:12},
    {id:'e',espnId:'e',name:'Alpha Quarterback',team:'LV',pos:'QB',rank:5,percentStarted:92,projectedPoints:20},
    {id:'x',espnId:'x',name:'Wrong Team Star',team:'MIA',pos:'QB',rank:1,percentStarted:99,projectedPoints:30}
  ]})}))
  await page.route('**/api/news*', route => route.fulfill({json:{articles:[]}}))
  await page.route('**/api/defense-matchups*', route => route.fulfill({json:{defenses:{}}}))
  await page.goto('/', {waitUntil:'domcontentloaded'})
  await page.getByText('Player insights', {exact:true}).click()
  const dashboard=page.locator('.og-snapshot-page').first();await expect(dashboard.getByRole('article',{name:'My Teams'}).getByText('My Selected Team',{exact:true})).toBeVisible();const keyPlayers=dashboard.locator('.og-key-players');await expect(keyPlayers.getByText('Wrong Team Star',{exact:true})).toHaveCount(0);for(const name of ['Starter Back','Bench Back','Alpha Receiver','Alpha Tight End','Alpha Quarterback'])await expect(keyPlayers.getByText(name,{exact:true})).toBeVisible();const starterRow=keyPlayers.locator('.og-key-list>div').filter({hasText:'Starter Back'});const benchRow=keyPlayers.locator('.og-key-list>div').filter({hasText:'Bench Back'});await expect(starterRow).toHaveAttribute('data-recommendation','sit');await expect(starterRow.getByText('SIT',{exact:true})).toBeVisible();await expect(benchRow).toHaveAttribute('data-recommendation','start');await expect(benchRow.getByText('START',{exact:true})).toBeVisible();await expect(benchRow).toContainText('vs NYJ');await expect(starterRow).toContainText('@ CAR')
})

test('Ask Shiva scope, composer and answer actions are interactive',async({page})=>{
  await page.route('**/api/ask',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({answer:'Start Jeanty. Better volume and matchup.'})}))
  await page.goto('/',{waitUntil:'domcontentloaded'})
  const ask=page.locator('.og-home-ask')
  await ask.getByRole('button',{name:'All My Leagues',exact:true}).click()
  await expect(ask.getByRole('button',{name:'All My Leagues',exact:true})).toHaveClass(/active/)
  await ask.getByLabel('Ask Shiva home question').fill('Jeanty or Skattebo?')
  await ask.getByRole('button',{name:'Send home question to Shiva',exact:true}).click()
  await expect(ask.getByText('Start Jeanty. Better volume and matchup.',{exact:true})).toBeVisible()
  await ask.getByRole('button',{name:/Ask Why/}).click()
  await expect(ask.getByLabel('Ask Shiva home question')).toHaveValue(/^Why\? /)
  await ask.getByRole('button',{name:'Send home question to Shiva',exact:true}).click()
  await expect(ask.getByText('Start Jeanty. Better volume and matchup.',{exact:true})).toBeVisible()
  await ask.getByRole('button',{name:/Fix Lineup/}).click()
  await expect(page.getByText(/My Team|Lineup/i).first()).toBeVisible()
})

test('login form fits the viewport and returns to the splash', async ({page}) => {
  await page.route('**/api/auth/session', route => route.fulfill({json:{user:null}}))
  await page.goto('/', { waitUntil: 'commit' })
  const splash = page.getByLabel('Shiva IQ loading')
  const title = splash.locator('.shiva-wordmark')
  const trophy = splash.getByAltText('The Shiva trophy')
  await expect(title).toHaveText('SHIVA IQ')
  await expect(title).toHaveCSS('color', 'rgb(255, 255, 255)')
  await expect(title.getByText('IQ', { exact: true })).toHaveCSS('color', 'rgb(72, 140, 255)')
  await expect(trophy).toHaveAttribute('src', '/shiva-trophy.png')
  await expect.poll(() => trophy.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0)
  const titleBox = (await title.boundingBox())!
  const trophyBox = (await trophy.boundingBox())!
  expect(titleBox.y + titleBox.height).toBeLessThan(trophyBox.y)
  expect(Math.abs(titleBox.x + titleBox.width / 2 - trophyBox.x - trophyBox.width / 2)).toBeLessThan(1)
  const welcome = page.getByRole('dialog',{name:'Welcome to Shiva'})
  const welcomeLogo = welcome.locator('.shiva-wordmark')
  await expect(welcomeLogo).toBeVisible()
  await expect(welcomeLogo).toHaveText('SHIVA IQ')
  await expect(welcomeLogo).toHaveCSS('color','rgb(255, 255, 255)')
  await expect(welcomeLogo.getByText('IQ',{exact:true})).toHaveCSS('color','rgb(72, 140, 255)')
  await expect(welcome.locator('.shiva-mark')).toHaveCount(0)
  await page.getByRole('button',{name:'Log In'}).click()
  const dialog = page.getByRole('dialog',{name:'Shiva account'})
  await expect(dialog.locator('.shiva-wordmark')).toHaveText('SHIVA IQ')
  await expect(dialog.locator('.shiva-wordmark > span')).toHaveCSS('color','rgb(72, 140, 255)')
  await expect(dialog.getByLabel('Password')).toBeVisible()
  const bounds = (await dialog.boundingBox())!
  expect(bounds.x).toBeGreaterThanOrEqual(0)
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(page.viewportSize()!.width)
  await dialog.getByRole('button',{name:'Back'}).click()
  await expect(page.getByRole('button',{name:'Sign Up'})).toBeVisible()
})

test('Guide remains native and expandable',async({page})=>{
  await page.goto('/',{waitUntil:'domcontentloaded'});await page.locator('.og-shortcuts').getByRole('button',{name:/^Draft Guide/}).click();await expect(page.getByRole('heading',{level:1,name:'Shiva’s Draft Guide',exact:true})).toBeVisible();await expect(page.locator('iframe')).toHaveCount(0);await expect(page.getByRole('link',{name:/Full Draft Guide PDF/i})).toBeVisible();const topics=page.locator('.guide-topic-pills');await topics.getByRole('button',{name:'Charts',exact:true}).click();await expect(page.getByRole('heading',{level:1,name:'Charts',exact:true})).toBeVisible();await expect(page.locator('.guide-chart-image-button img')).toHaveCount(6)
})

test('live football APIs return usable data and article links',async({request})=>{
  const health=await request.get('/api/health');expect(health.ok()).toBeTruthy();expect((await health.json()).ok).toBe(true)
  const authHealth=await request.get('/api/auth/health');expect(authHealth.ok()).toBeTruthy();expect((await authHealth.json()).ok).toBe(true)
  const news=await request.get('/api/news');expect(news.ok()).toBeTruthy();const newsData=await news.json();expect(Array.isArray(newsData.articles)).toBeTruthy();expect(newsData.articles.length).toBeGreaterThan(0);expect(newsData.articles.filter((a:any)=>typeof a.url==='string'&&/^https?:\/\//.test(a.url)).length).toBeGreaterThan(0)
  const scores=await request.get('/api/scoreboard');expect(scores.ok()).toBeTruthy();expect(Array.isArray((await scores.json()).games)).toBeTruthy()
  const rankings=await request.get('/api/rankings');expect(rankings.ok()).toBeTruthy();expect(Array.isArray((await rankings.json()).players)).toBeTruthy()
  const edges=await request.get('/api/edges');expect(edges.ok()).toBeTruthy();expect(Array.isArray((await edges.json()).players)).toBeTruthy()
})

test('launch never exposes a white screen on mobile',async({page})=>{await page.goto('/',{waitUntil:'domcontentloaded'});const colors=await page.evaluate(async()=>{const seen:string[]=[];for(let i=0;i<12;i++){seen.push(getComputedStyle(document.body).backgroundColor);await new Promise(r=>setTimeout(r,50))}return seen});expect(colors).not.toContain('rgb(255, 255, 255)')})
