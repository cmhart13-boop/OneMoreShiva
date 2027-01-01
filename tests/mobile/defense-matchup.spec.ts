import { expect, test } from '@playwright/test'

test('defense context informs a close RB comparison without changing provider projections',async({page})=>{
  await page.clock.setFixedTime(new Date('2026-10-03T12:00:00Z'))
  const leagueData={league:{id:'dvp',provider:'espn',season:2026,name:'Defense Test',scoringPeriod:5,matchupPeriod:5,rosterSlots:['RB','RB','WR','TE','QB'],scoringSettings:{}},teams:[{id:'1',name:'Matchup Team',owners:[],wins:0,losses:0},{id:'2',name:'Opponent',owners:[],wins:0,losses:0}],roster:[
    {teamId:'1',team:'Matchup Team',playerId:'s',player:'Slightly Higher Projection',slotId:'2',slot:'RB',proTeamId:1,proTeam:'ATL',position:'RB',eligibleSlots:['RB','FLEX'],injuryStatus:'',percentOwned:90,percentStarted:70,projectedPoints:12},
    {teamId:'1',team:'Matchup Team',playerId:'b',player:'Better Matchup Back',slotId:'20',slot:'BE',proTeamId:2,proTeam:'BUF',position:'RB',eligibleSlots:['RB','FLEX'],injuryStatus:'',percentOwned:88,percentStarted:68,projectedPoints:11.8},
    {teamId:'1',team:'Matchup Team',playerId:'w',player:'Receiver',slotId:'4',slot:'WR',proTeamId:12,proTeam:'KC',position:'WR',eligibleSlots:['WR','FLEX'],injuryStatus:'',percentOwned:95,percentStarted:90,projectedPoints:18},
    {teamId:'1',team:'Matchup Team',playerId:'t',player:'Tight End',slotId:'6',slot:'TE',proTeamId:8,proTeam:'DET',position:'TE',eligibleSlots:['TE','FLEX'],injuryStatus:'',percentOwned:85,percentStarted:72,projectedPoints:13},
    {teamId:'1',team:'Matchup Team',playerId:'q',player:'Quarterback',slotId:'0',slot:'QB',proTeamId:13,proTeam:'LV',position:'QB',eligibleSlots:['QB'],injuryStatus:'',percentOwned:99,percentStarted:95,projectedPoints:21}
  ],freeAgents:[],matchups:[{period:5,homeTeamId:'1',awayTeamId:'2',homeScore:null,awayScore:null,homeProjected:75,awayProjected:73}]}
  await page.addInitScript(({league})=>{sessionStorage.setItem('shiva-league',JSON.stringify(league));sessionStorage.setItem('shiva-team-id','1')},{league:leagueData})
  await page.route('**/api/auth/session',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({user:{id:'u1'}})}))
  await page.route('**/api/leagues*',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({leagues:[{id:'saved',provider:'espn',league_id:'dvp',season:2026,team_id:'1',league_data:leagueData}]})}))
  await page.route('**/api/scoreboard*',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({games:[
    {id:'1',name:'ATL at BAL',date:'',status:'',teams:[{abbreviation:'ATL',homeAway:'away'},{abbreviation:'BAL',homeAway:'home'}]},
    {id:'2',name:'BUF vs CAR',date:'',status:'',teams:[{abbreviation:'BUF',homeAway:'home'},{abbreviation:'CAR',homeAway:'away'}]}
  ]})}))
  await page.route('**/api/rankings*',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({season:2026,week:5,players:[
    {id:'s',espnId:'s',name:'Slightly Higher Projection',team:'ATL',pos:'RB',rank:30,percentStarted:70,projectedPoints:12},
    {id:'b',espnId:'b',name:'Better Matchup Back',team:'BUF',pos:'RB',rank:35,percentStarted:68,projectedPoints:11.8},
    {id:'w',espnId:'w',name:'Receiver',team:'KC',pos:'WR',rank:10,percentStarted:90,projectedPoints:18},
    {id:'t',espnId:'t',name:'Tight End',team:'DET',pos:'TE',rank:20,percentStarted:72,projectedPoints:13},
    {id:'q',espnId:'q',name:'Quarterback',team:'LV',pos:'QB',rank:5,percentStarted:95,projectedPoints:21}
  ]})}))
  await page.route('**/api/news*',route=>route.fulfill({json:{articles:[]}}))
  await page.route('**/api/game-weather*',route=>route.fulfill({json:{season:2026,week:5,byeTeams:[],games:[
    {id:'1',name:'ATL at BAL',teams:['ATL','BAL'],kickoff:'2026-10-04T17:00:00Z',state:'pre',venue:'Test outdoor stadium',roof:'outdoor',status:'pending',hours:[],alerts:[]},
    {id:'2',name:'BUF vs CAR',teams:['BUF','CAR'],kickoff:'2026-10-04T17:00:00Z',state:'pre',venue:'Test outdoor stadium',roof:'outdoor',status:'pending',hours:[],alerts:[]}
  ]}}))
  await page.route('**/api/start-sit-trends*',route=>route.fulfill({json:{groups:{
    'BAL/RB':{weeks:[1,2,3,4],total:60},'CAR/RB':{weeks:[1,2,3,4],total:128}
  }}}))
  await page.goto('/',{waitUntil:'domcontentloaded'})
  await page.getByText('Player insights',{exact:true}).click()
  const rankings=page.getByRole('region',{name:'Weekly rankings',exact:true})
  await rankings.getByRole('group',{name:'Ranking position'}).getByRole('button',{name:'RB',exact:true}).click()
  const rows=rankings.locator('.shiva-ranking-row')
  await expect(rows).toHaveCount(2)
  await expect(rows.nth(0)).toContainText('Slightly Higher Projection')
  await expect(rows.nth(0)).toContainText('12.0')
  await expect(rows.nth(1)).toContainText('Better Matchup Back')
  await expect(rows.nth(1)).toContainText('11.8')
  await page.getByRole('navigation',{name:'Shiva features'}).getByRole('button',{name:'Start / Sit',exact:true}).click()
  const comparison=page.getByRole('region',{name:'Start or sit comparison',exact:true})
  await expect(comparison.getByLabel('First player')).toHaveValue('s')
  await expect(comparison.getByLabel('Second player')).toHaveValue('b')
  await expect(comparison.getByRole('heading',{name:'Lean Slightly Higher Projection',exact:true})).toBeVisible()
  await expect(comparison).toContainText('leads by 0.2 projected points')
  await comparison.getByText('Weather, availability & matchups',{exact:true}).click()
  await expect(comparison).toContainText('BAL allowed 60.0 full-PPR points to RBs in reported weeks 1, 2, 3, 4.')
  await expect(comparison).toContainText('CAR allowed 128.0 full-PPR points to RBs in reported weeks 1, 2, 3, 4.')
  await expect(comparison).toContainText('Positional totals provide context and do not add points to the projection.')
})
