import { expect, test } from '@playwright/test'

function league(qbStarter:'Old Quarterback'|'New Quarterback'){
  const oldSlot=qbStarter==='Old Quarterback'?'QB':'BE'
  const newSlot=qbStarter==='New Quarterback'?'QB':'BE'
  return {
    league:{id:'12345',provider:'espn',season:2026,name:'Shiva One',scoringPeriod:1,matchupPeriod:1,rosterSlots:['QB','RB','WR','TE'],scoringSettings:{}},
    teams:[{id:'1',name:'My Selected Team',owners:[],wins:0,losses:0},{id:'2',name:'Opponent Team',owners:[],wins:0,losses:0}],
    roster:[
      {teamId:'1',team:'My Selected Team',playerId:'old',player:'Old Quarterback',slotId:oldSlot==='QB'?'0':'20',slot:oldSlot,proTeamId:1,position:'QB',eligibleSlots:['QB'],injuryStatus:'',percentOwned:90,percentStarted:55,projectedPoints:17},
      {teamId:'1',team:'My Selected Team',playerId:'new',player:'New Quarterback',slotId:newSlot==='QB'?'0':'20',slot:newSlot,proTeamId:2,position:'QB',eligibleSlots:['QB'],injuryStatus:'',percentOwned:91,percentStarted:56,projectedPoints:18},
      {teamId:'1',team:'My Selected Team',playerId:'rb',player:'Starting Runner',slotId:'2',slot:'RB',proTeamId:3,position:'RB',eligibleSlots:['RB','FLEX'],injuryStatus:'',percentOwned:92,percentStarted:80,projectedPoints:15},
      {teamId:'1',team:'My Selected Team',playerId:'wr',player:'Starting Receiver',slotId:'4',slot:'WR',proTeamId:4,position:'WR',eligibleSlots:['WR','FLEX'],injuryStatus:'',percentOwned:93,percentStarted:82,projectedPoints:16},
      {teamId:'1',team:'My Selected Team',playerId:'te',player:'Starting Tight End',slotId:'6',slot:'TE',proTeamId:5,position:'TE',eligibleSlots:['TE','FLEX'],injuryStatus:'',percentOwned:85,percentStarted:70,projectedPoints:11},
      {teamId:'2',team:'Opponent Team',playerId:'opp',player:'Opponent Quarterback',slotId:'0',slot:'QB',proTeamId:6,position:'QB',eligibleSlots:['QB'],injuryStatus:'',percentOwned:99,percentStarted:95,projectedPoints:20}
    ],
    freeAgents:[],
    matchups:[{period:1,homeTeamId:'1',awayTeamId:'2',homeScore:null,awayScore:null,homeProjected:59,awayProjected:70}]
  }
}

test('league refresh updates standings and the starting lineup from any tab', async ({page},testInfo) => {
  const stale = league('Old Quarterback')
  const fresh = league('New Quarterback')
  fresh.teams[0].wins = 1
  let returnFresh = false
  let refreshes = 0

  await page.route('**/api/auth/session', route => route.fulfill({json:{user:{id:'u1',email:'owner@example.com'}}}))
  await page.route('**/api/leagues*', route => {
    const live = new URL(route.request().url()).searchParams.has('live')
    if (live) refreshes++
    return route.fulfill({json:{leagues:[{
      id:'saved',provider:'espn',league_id:'12345',season:2026,team_id:'1',league_name:'Shiva One',
      league_data:live && returnFresh ? fresh : stale,
    }]}})
  })
  await page.route('**/api/scoreboard*', route => route.fulfill({json:{games:[]}}))
  await page.route('**/api/defense-matchups*', route => route.fulfill({json:{defenses:{}}}))
  await page.route('**/api/rankings*', route => route.fulfill({json:{players:[]}}))
  await page.goto('/')
  await page.getByRole('article', { name: 'Shiva One matchup', exact: true }).getByRole('button', { name: 'Matchup', exact: true }).click()
  const starters = page.getByRole('region', { name: 'Starting lineups' })
  const quarterbackRow = starters.locator('.shiva-match-row').filter({ hasText: 'Old Quarterback' })
  await expect(quarterbackRow.getByRole('button', {name:/Opponent Quarterback/})).toBeVisible()
  await page.getByRole('navigation',{name:'Primary navigation'}).getByRole('button',{name:'Leagues'}).click()
  await expect(page.getByRole('heading',{name:'League Standings'})).toBeVisible()
  await page.screenshot({path:testInfo.outputPath('standings.png')})
  await expect(page.getByRole('table').getByRole('row')).toHaveCount(3)
  returnFresh = true
  await page.getByRole('button',{name:'Refresh standings'}).click()
  await expect(page.locator('.shiva-standing-row.mine')).toContainText('1-0')
  await page.getByRole('navigation',{name:'Primary navigation'}).getByRole('button',{name:'My Team'}).click()
  await page.getByRole('button',{name:'Matchup',exact:true}).click()
  await expect(page.getByRole('button',{name:/New Quarterback/})).toBeVisible()
  await expect(page.getByRole('button',{name:/Old Quarterback/})).toHaveCount(0)
  expect(refreshes).toBeGreaterThanOrEqual(2)
})

test('My Team fits all nine starters above the fold and scrolls into the bench', async ({page}) => {
  test.skip((page.viewportSize()?.width ?? 0) >= 700, 'Mobile viewport layout')
  const data = league('New Quarterback')
  data.league.rosterSlots = ['QB','RB','RB','WR','WR','TE','DST','K','BE','IR','FLEX']
  for (const [slot, player, position] of [
    ['RB','Second Runner','RB'], ['WR','Second Receiver','WR'],
    ['DST','Starting Defense','DST'], ['K','Starting Kicker','K'],
    ['FLEX','Flex Receiver','WR'], ['IR','Injured Receiver','WR'],
    ['BE','Reserve Receiver','WR'], ['BE','Reserve Runner','RB'], ['BE','Reserve Tight End','TE'],
  ]) {
    data.roster.push({...data.roster[2], slot, player, position, playerId:player, slotId:slot})
  }
  await page.route('**/api/auth/session', route => route.fulfill({json:{user:{id:'u1',email:'owner@example.com'}}}))
  await page.route('**/api/leagues*', route => route.fulfill({json:{leagues:[{
    id:'saved', provider:'espn', league_id:'12345', season:2026, team_id:'1', league_data:data,
  }]}}))
  await page.route('**/api/scoreboard*', route => route.fulfill({json:{games:[]}}))
  await page.route('**/api/rankings*', route => route.fulfill({json:{players:[]}}))
  await page.goto('/')
  await page.getByRole('navigation', {name:'Primary navigation'}).getByRole('button', {name:'My Team'}).click()

  const starters = page.getByRole('region', {name:'Starting roster'})
  const bench = page.getByRole('region', {name:'Bench and injured reserve'})
  const quarterback = starters.getByRole('button', {name:'View New Quarterback'})
  await expect(quarterback).toBeVisible()
  await expect(quarterback).toContainText('18.0')
  await expect(bench.getByRole('button', {name:'View Old Quarterback'})).toBeVisible()
  await expect(page.getByRole('combobox', {name:'Active team'})).toHaveValue('1')
  const slots = starters.locator('.team-roster-slot')
  await expect(slots).toHaveText(['QB','RB','RB','WR','WR','TE','FLEX','D/ST','K'])
  await expect(bench.locator('.team-roster-slot')).toHaveText(['BE','BE','BE','BE','IR'])

  const geometry = await starters.locator('.team-roster-row').evaluateAll(rows => rows.map(row => {
    const { top, bottom, height } = row.getBoundingClientRect()
    return { top, bottom, height, color:getComputedStyle(row).backgroundColor }
  }))
  const colors = geometry.slice(0, 2).map(row => row.color)
  expect(colors[0]).not.toBe(colors[1])
  for (const [index, row] of geometry.entries()) {
    expect(row.height).toBeCloseTo(geometry[0].height, 1)
    expect(row.color).toBe(colors[index % 2])
    if (index > 0) expect(row.top).toBeCloseTo(geometry[index - 1].bottom, 1)
  }

  const rosterTabs = page.getByRole('navigation', {name:'League views'})
  const navigation = page.getByRole('navigation', {name:'Primary navigation'})
  const players = starters.getByRole('button')
  const bottomOffset = async (player: typeof quarterback) => {
    const bounds = (await player.boundingBox())!
    return bounds.y + bounds.height - (await navigation.boundingBox())!.y
  }
  await expect.poll(() => bottomOffset(players.last())).toBeCloseTo(0, 0)
  const navTop = (await navigation.boundingBox())!.y
  expect((await bench.boundingBox())!.y).toBeGreaterThanOrEqual(navTop - 1)

  const header = page.locator('.shiva-roster-screen > .shiva-header')
  const bottomOf = async (element: typeof quarterback) => {
    const bounds = (await element.boundingBox())!
    return bounds.y + bounds.height
  }
  // The Back row scrolls away before the tabs pin directly below the header.
  // Their initial document position is therefore not their sticky position.
  expect((await rosterTabs.boundingBox())!.y).toBeGreaterThanOrEqual(await bottomOf(header) - 1)
  const scrollPast = async (player: typeof quarterback) => {
    const bounds = (await player.boundingBox())!
    const stickyBottom = await bottomOf(header) + (await rosterTabs.boundingBox())!.height
    const distance = bounds.y + bounds.height - stickyBottom + 1
    await page.evaluate(top => window.scrollBy({top, behavior:'instant'}), distance)
    await expect.poll(async () => (await rosterTabs.boundingBox())!.y - await bottomOf(header)).toBeCloseTo(0, 0)
    await expect.poll(async () => {
      return await bottomOf(player) - await bottomOf(rosterTabs)
    }).toBeLessThanOrEqual(1)
  }
  const expectNextRowUnobscured = async (player: typeof quarterback) => {
    const row = (await player.boundingBox())!
    expect(row.y).toBeGreaterThanOrEqual(await bottomOf(rosterTabs) - 2)
    expect(row.y + row.height).toBeLessThanOrEqual((await navigation.boundingBox())!.y + 1)
    expect(await player.evaluate(element => {
      const bounds = element.getBoundingClientRect()
      const visible = document.elementFromPoint(bounds.left + bounds.width / 2, bounds.top + bounds.height / 2)
      return visible != null && element.contains(visible)
    })).toBe(true)
  }
  await scrollPast(quarterback)
  expect((await bench.boundingBox())!.y).toBeLessThan(navTop)
  await expectNextRowUnobscured(players.nth(1))
  await scrollPast(players.nth(2))
  await expectNextRowUnobscured(players.nth(3))
})
