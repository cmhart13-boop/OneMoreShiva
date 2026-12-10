import { expect, test } from '@playwright/test'
import { signedInAccount, savedLeague } from './account-fixture'
import { fieldPosition } from '../../lib/field-position'

test('field spots use the named end zone', () => {
  expect(fieldPosition('CHI 23', '', 'CHI', 'GB')).toBe(23)
  expect(fieldPosition('GB 23', '', 'CHI', 'GB')).toBe(77)
  expect(fieldPosition('', '2nd & 7 at GB 30', 'CHI', 'GB')).toBe(70)
  expect(fieldPosition('50', '', 'CHI', 'GB')).toBe(50)
  expect(fieldPosition('ATL 32', '', 'CHI', 'GB')).toBeNull()
  expect(fieldPosition(null, '', 'CHI', 'GB')).toBeNull()
})

test('NFL field follows reported drives and clears unreported positions',async({page})=>{
  await signedInAccount(page)
  await page.clock.install()
  let snap=0
  await page.route('**/api/scoreboard*',route=>route.fulfill({json:{games:[{id:'123',name:'Chicago at Green Bay',date:'',state:'in',status:'2nd Quarter',period:2,clockSeconds:378,clockText:'6:18',clockRunning:false,
    possession:snap===2?'GB':'CHI',downDistance:'1st & 10',spot:snap===0?'CHI 30':snap<3?'GB 25':'',fieldPosition:[30,75,75,null][snap],
    teams:[{abbreviation:'CHI',displayName:'Chicago Bears',homeAway:'away',score:'14'},{abbreviation:'GB',displayName:'Green Bay Packers',homeAway:'home',score:'7'}]}]}}))
  await page.route('**/api/news*',r=>r.fulfill({json:{articles:[]}}))
  await page.route('**/api/rankings*',r=>r.fulfill({json:{players:[],week:1}}))
  await page.goto('/');await page.clock.fastForward(3000)
  await page.getByRole('navigation',{name:'Primary navigation'}).getByRole('button',{name:'News'}).click()
  const board=page.getByRole('region',{name:'NFL game tracker'})
  await expect(board.getByLabel('Chicago Bears ball at CHI 30')).toBeVisible()
  await expect(board.getByText('Q2 · 6:18')).toBeVisible()
  await expect(board.locator('[data-ball=true]')).toContainText('Chicago Bears')
  for(snap=1;snap<=3;snap++){
    await page.clock.fastForward(15500)
    if(snap===1)await expect(board.locator('.iq-ball')).toHaveAttribute('style',/75%/)
    if(snap===2)await expect(board.locator('[data-ball=true]')).toContainText('Green Bay Packers')
    if(snap===3){await expect(board.locator('.iq-ball')).toHaveCount(0);await expect(board.getByText(/Ball spot pending/)).toBeVisible()}
  }
})

test('Players opens the selected league waiver wire and All Players remains accessible',async({page})=>{
 await signedInAccount(page)
 const league={...savedLeague,league_data:{...savedLeague.league_data,freeAgents:[{playerId:'102',player:'Available Runner',status:'WAIVERS'},{playerId:'101',player:'Rostered Runner',status:'FREEAGENT'}],roster:[{playerId:'101',player:'Rostered Runner',teamId:'1',slot:'RB'}]}}
 await page.route('**/api/leagues*',r=>r.fulfill({json:{leagues:[league]}}))
 await page.route('**/api/rankings*',r=>r.fulfill({json:{week:1,players:['Rostered Runner','Available Runner'].map((name,i)=>({name,id:String(101+i),espnId:String(101+i),team:'CHI',pos:'RB',rank:i+1,projectedPoints:13-i}))}}))
 await page.route('**/api/scoreboard*',r=>r.fulfill({json:{games:[]}}))
 await page.route('**/api/news*',r=>r.fulfill({json:{articles:[]}}))
 await page.goto('/');await page.getByRole('navigation',{name:'Primary navigation'}).getByRole('button',{name:'More'}).click()
 await page.getByRole('button',{name:'Players',exact:true}).click()
 await expect(page.getByRole('heading',{name:'Waiver Wire'})).toBeVisible()
 await expect(page.locator('.players-live-list')).toContainText('Available Runner')
 await expect(page.locator('.players-live-list')).not.toContainText('Rostered Runner')
 await page.getByRole('button',{name:'All Players',exact:true}).click()
 await expect(page.locator('.players-live-list')).toContainText('Rostered Runner')
})
