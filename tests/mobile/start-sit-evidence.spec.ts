import {test,expect} from '@playwright/test'
import {decision,defenseWindow} from '../../lib/start-sit'
import {signedInAccount,savedLeague} from './account-fixture'
const runner={name:'Runner',projection:12,injury:'ACTIVE',locked:false,bye:false}
test('comparison handles unavailable options, ties, blanks and locked games',()=>{
 expect(decision(runner,{...runner,name:'Other'}).title).toBe('Even on projections')
 expect(decision({...runner,projection:null},runner).title).toContain('Insufficient')
 expect(decision({...runner,bye:true},{...runner,name:'Other'}).title).toBe('Start Other')
 expect(decision({...runner,injury:'OUT'},{...runner,bye:true}).title).toContain('another starter')
 expect(decision({...runner,locked:true},runner).title).toContain('locked')
})
test('count only unique current-season player weeks with actual full-PPR data',()=>{
 const r={player_id:'one',season:'2026',season_type:'REG',week:'13',position:'RB',opponent_team:'LA',fantasy_points_ppr:'12'}
 const result=defenseWindow([r,r,{...r,week:'10',fantasy_points_ppr:'-2'},{...r,week:'14'},{...r,season:'2025'},{...r,week:'9'},{...r,week:'11',fantasy_points_ppr:''}],2026,14)
 expect(result['LAR/RB']).toEqual({weeks:[10,13],total:10})
})
test('two real roster choices expose projection, opponent context and a scoped follow-up',async({page})=>{
 await signedInAccount(page)
 const rows=['Runner One','Runner Two'].map((name,i)=>({player:name,playerId:String(i+1),teamId:'1',proTeam:'CHI',position:'RB',slot:i?'BE':'RB',eligibleSlots:['RB'],projectedPoints:14-i*3,injuryStatus:'ACTIVE'}))
 const lg={...savedLeague,league_data:{...savedLeague.league_data,league:{...savedLeague.league_data.league,rosterSlots:['RB'],scoringPeriod:14},roster:rows}}
 await page.route('**/api/leagues*',r=>r.fulfill({json:{leagues:[lg]}}))
 await page.route('**/api/game-weather*',r=>r.fulfill({json:{byeTeams:[],games:[{teams:['CHI','GB'],kickoff:'2099-01-01T00:00:00Z',hours:[],state:'pre',status:'indoor',alerts:[]}]}}))
 await page.route('**/api/start-sit-trends*',r=>r.fulfill({json:{groups:{'GB/RB':{weeks:[10,11,12,13],total:47}}}}))
 await page.route('**/api/ask',r=>r.fulfill({json:{answer:r.request().postDataJSON().context.includes('47.0')?'Evidence received':'Missing evidence'}}))
 await page.goto('/');await page.locator('.og-shortcuts').getByRole('button',{name:/Start \/ Sit/}).click()
 const panel=page.getByRole('region',{name:'Start or sit comparison'})
 await expect(panel.getByRole('heading',{name:'Start Runner One'})).toBeVisible()
 await panel.locator('summary').click()
 await expect(panel.getByText(/47.0 full-PPR points/).first()).toBeVisible()
 await panel.getByRole('button',{name:'Ask Shiva',exact:true}).click()
 await expect(panel.getByText('Evidence received')).toBeVisible()
})

test('featured FLEX waits for the slate and compares the starter with playable bench depth',async({page})=>{
 await signedInAccount(page)
 const specs=[
   ['Chase Brown','RB','CIN',17,'ACTIVE'],['CeeDee Lamb','BE','DAL',29,'ACTIVE'],
   ['Locked Runner','BE','MIN',26,'ACTIVE'],['Injured Runner','BE','CHI',25,'OUT'],
   ['Jaylen Warren','FLEX','PIT',13,'ACTIVE'],['Luther Burden III','BE','CHI',12.7,'ACTIVE'],
   ['Backup Runner','BE','CIN',11,'ACTIVE'],['Unscheduled Runner','BE','FA',23,'ACTIVE'],
 ]
 const roster=specs.map(([player,slot,proTeam,projectedPoints,injuryStatus],i)=>({
   player,slot,proTeam,projectedPoints,injuryStatus,playerId:String(i),position:'RB',eligibleSlots:['FLEX'],teamId:'1'
 }))
 const lg={...savedLeague,league_data:{...savedLeague.league_data,league:{...savedLeague.league_data.league,rosterSlots:['FLEX'],scoringPeriod:14},roster}}
 await page.route('**/api/leagues*',r=>r.fulfill({json:{leagues:[lg]}}))
 const games=[['CHI','CIN'],['PIT','JAX'],['MIN','NE']].map((teams,i)=>({teams,state:i===2?'post':'pre',kickoff:i===2?'2020-01-01':'2099-01-01',hours:[],status:'indoor'}))
 let release!:()=>void
 const gate=new Promise<void>(r=>{release=r})
 await page.route('**/api/game-weather*',async r=>{await gate;await r.fulfill({json:{byeTeams:['DAL'],games}})})
 await page.goto('/');await page.locator('.og-shortcuts').getByRole('button',{name:/Start \/ Sit/}).click()
 const panel=page.getByRole('region',{name:'Start or sit comparison'})
 await expect(panel.getByText('Checking this week’s games…')).toBeVisible()
 await expect(panel.locator('.iq-call')).toHaveCount(0);release()
 await expect(panel.getByLabel('First player')).toHaveValue('4')
 await expect(panel.getByLabel('Second player')).toHaveValue('5')
 await expect(panel.getByRole('heading',{name:'Lean Jaylen Warren'})).toBeVisible()
 const choices=await panel.locator('select option').allTextContents()
 for(const name of ['CeeDee Lamb','Locked Runner','Injured Runner','Unscheduled Runner','Chase Brown'])expect(choices).not.toContain(name)
 let context=''
 await page.route('**/api/ask',r=>{context=r.request().postDataJSON().context;return r.fulfill({json:{answer:'Receipt'}})})
 await panel.getByRole('button',{name:'Ask Shiva',exact:true}).click()
 await expect(panel.getByText('Receipt')).toBeVisible()
 expect(context).toContain('Backup Runner')
 expect(context).not.toContain('CeeDee Lamb')
})
