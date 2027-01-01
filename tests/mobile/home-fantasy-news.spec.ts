import { expect, test } from '@playwright/test'
import { signedInAccount } from './account-fixture'

test('ESPN fantasy news follows the team overview and optional weekly rankings',async({page})=>{
  await signedInAccount(page)
  await page.route('**/api/scoreboard*',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({games:[]})}))
  await page.route('**/api/defense-matchups*',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({baselineSeason:2025,methodology:'test',source:'test',defenses:{}})}))
  await page.route('**/api/rankings*',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({season:2026,week:1,players:[
    {id:'1',espnId:'1',name:'Alpha Runner',team:'ATL',pos:'RB',rank:1,percentStarted:92,projectedPoints:20},
    {id:'2',espnId:'2',name:'Bravo Receiver',team:'BUF',pos:'WR',rank:2,percentStarted:71,projectedPoints:18},
    {id:'3',espnId:'3',name:'Charlie Tight End',team:'KC',pos:'TE',rank:3,percentStarted:55,projectedPoints:15},
    {id:'4',espnId:'4',name:'Delta Flex',team:'DET',pos:'WR',rank:4,percentStarted:41,projectedPoints:13},
    {id:'5',espnId:'5',name:'Echo Back',team:'LV',pos:'RB',rank:5,percentStarted:10,projectedPoints:8}
  ]})}))
  const articles=Array.from({length:4},(_,i)=>({headline:`Fantasy Story ${i+1}`,description:'Fantasy football lineup news',published:new Date(Date.now()-i*3600000).toISOString(),url:`https://www.espn.com/fantasy/story-${i+1}`,image:`https://example.com/thumb-${i+1}.jpg`}))
  await page.route('**/api/news*',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({articles,source:'espn-live'})}))
  await page.route('https://example.com/**',route=>route.fulfill({status:200,contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADElEQVR42mNk+M/wHwAF/gL+NqFrWQAAAABJRU5ErkJggg==','base64')}))

  await page.goto('/',{waitUntil:'domcontentloaded'})
  const dashboard=page.getByRole('region',{name:'League dashboard',exact:true})
  const matchup=dashboard.getByRole('article',{name:'Test League matchup',exact:true})
  const rankings=dashboard.getByRole('region',{name:'Weekly rankings',exact:true,includeHidden:true})
  await expect(matchup).toBeVisible()
  await expect(rankings).toBeHidden()
  await page.getByText('Player insights',{exact:true}).click()
  await expect(rankings).toBeVisible()
  await rankings.getByRole('group',{name:'Ranking position'}).getByRole('button',{name:'RB',exact:true}).click()
  const rankedPlayers=rankings.locator('.shiva-ranking-row')
  await expect(rankedPlayers).toHaveCount(2)
  await expect(rankedPlayers.nth(0)).toContainText('Alpha Runner')
  await expect(rankedPlayers.nth(0)).toContainText('20.0')
  await expect(rankedPlayers.nth(1)).toContainText('Echo Back')
  await expect(rankedPlayers.nth(1)).toContainText('8.0')
  const news=page.getByRole('region',{name:'ESPN fantasy football news',exact:true})
  await expect(news).toBeVisible()
  await expect(dashboard.getByRole('region',{name:'ESPN fantasy football news'})).toHaveCount(0)

  const rows=news.locator('.og-fantasy-news-row')
  await expect(rows).toHaveCount(4)
  for(let i=0;i<4;i++){
    const row=rows.nth(i)
    await expect(row).toHaveAttribute('href',`https://www.espn.com/fantasy/story-${i+1}`)
    await expect(row).toHaveAttribute('target','_blank')
    await expect(row).toHaveAttribute('rel',/noopener/)
    await expect(row.locator('img')).toHaveAttribute('src',`https://example.com/thumb-${i+1}.jpg`)
    await expect(row).toContainText(`Fantasy Story ${i+1}`)
  }

  const matchupBox=await matchup.boundingBox()
  const rankingsBox=await rankings.boundingBox()
  const dashboardBox=await dashboard.boundingBox()
  const newsBox=await news.boundingBox()
  expect(matchupBox).not.toBeNull();expect(rankingsBox).not.toBeNull();expect(dashboardBox).not.toBeNull();expect(newsBox).not.toBeNull()
  expect(rankingsBox!.y).toBeGreaterThan(matchupBox!.y+matchupBox!.height)
  expect(newsBox!.y).toBeGreaterThanOrEqual(dashboardBox!.y+dashboardBox!.height+8)
  for(let i=1;i<4;i++){
    const previous=await rows.nth(i-1).boundingBox();const current=await rows.nth(i).boundingBox()
    expect(previous).not.toBeNull();expect(current).not.toBeNull()
    expect(current!.y).toBeGreaterThanOrEqual(previous!.y+previous!.height-1)
  }
})
