import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'

const root = process.cwd()
const browser = await chromium.launch({ headless: true })
const page = await browser.newPage({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 1 })
const players = [
  { id:'1',espnId:'1',name:'Alpha Runner',team:'ATL',pos:'RB',rank:1,percentStarted:92,projectedPoints:20 },
  { id:'2',espnId:'2',name:'Bravo Receiver',team:'BUF',pos:'WR',rank:2,percentStarted:71,projectedPoints:18 },
  { id:'3',espnId:'3',name:'Charlie Tight End',team:'KC',pos:'TE',rank:3,percentStarted:55,projectedPoints:15 },
  { id:'4',espnId:'4',name:'Delta Flex',team:'DET',pos:'WR',rank:4,percentStarted:41,projectedPoints:13 },
  { id:'5',espnId:'5',name:'Echo Back',team:'LV',pos:'RB',rank:5,percentStarted:10,projectedPoints:8,injuryStatus:'OUT' },
]
const mime = { '.css':'text/css', '.js':'text/javascript', '.png':'image/png', '.jpg':'image/jpeg', '.jpeg':'image/jpeg', '.webp':'image/webp', '.svg':'image/svg+xml', '.woff2':'font/woff2', '.json':'application/json', '.webmanifest':'application/manifest+json' }
const savedLeague = { id: 'saved', provider: 'espn', league_id: '123', season: 2026, team_id: '1', league_name: 'Test League', team_name: 'Test Team' }
const safe = (base, path) => { const target=normalize(join(base,path)); if(!target.startsWith(base))throw new Error('Unsafe path'); return target }

await page.route('**/*', async route => {
  const url = new URL(route.request().url())
  try {
    if (url.pathname === '/settings') return route.fulfill({status:200,contentType:'text/html',body:await readFile(join(root,'.next/server/app/settings.html'))})
    if (url.pathname === '/') return route.fulfill({ status:200, contentType:'text/html', body:await readFile(join(root,'.next/server/app/index.html')) })
    if (url.pathname === '/api/auth/session') return route.fulfill({ status:200, contentType:'application/json', body:JSON.stringify({user:{id:'manager',email:'manager@example.test'}}) })
    if (url.pathname === '/api/leagues') return route.fulfill({ status:200, contentType:'application/json', body:JSON.stringify({leagues:[savedLeague]}) })
    if (url.pathname === '/api/rankings') return route.fulfill({ status:200, contentType:'application/json', body:JSON.stringify({players}) })
    if (url.pathname === '/api/ask') return route.fulfill({ status:200, contentType:'application/json', body:'{"answer":"Start Jeanty. Verified response."}' })
    if (url.pathname.startsWith('/_next/image')) { const source=decodeURIComponent(url.searchParams.get('url')||'').replace(/^\//,''); const file=safe(join(root,'public'),source); return route.fulfill({status:200,contentType:mime[extname(file)]||'application/octet-stream',body:await readFile(file)}) }
    if (url.pathname.startsWith('/_next/static/')) { const file=safe(join(root,'.next/static'),url.pathname.slice('/_next/static/'.length)); return route.fulfill({status:200,contentType:mime[extname(file)]||'application/octet-stream',body:await readFile(file)}) }
    const file=safe(join(root,'public'),url.pathname.replace(/^\//,'')); return route.fulfill({status:200,contentType:mime[extname(file)]||'application/octet-stream',body:await readFile(file)})
  } catch { return route.fulfill({status:404,body:'Not found'}) }
})

await page.goto('http://shiva.local/',{waitUntil:'networkidle'})
await page.waitForTimeout(2700)
await page.screenshot({path:'test-results/mobile-home-final.png',fullPage:true})
const result = await page.evaluate(() => ({
  overflow: document.documentElement.scrollWidth - window.innerWidth,
  navButtons: document.querySelectorAll('.shiva-nav button').length,
  featureButtons: document.querySelectorAll('.og-shortcuts button').length,
  askValue: document.querySelector('.og-home-composer input').value,
}))
assert.ok(result.overflow <= 2)
assert.equal(result.navButtons, 5)
assert.equal(result.featureButtons, 8)
assert.equal(result.askValue, '')
await page.getByRole('link',{name:'Settings',exact:true}).click()
await page.getByRole('button',{name:'Leagues',exact:true}).click()
await page.getByRole('button',{name:'Manage leagues'}).click()
const dialog=page.getByRole('dialog',{name:'Shiva account'})
const box=await dialog.boundingBox()
assert.ok(box&&box.x>=0&&box.x+box.width<=393)
await dialog.getByRole('button',{name:'Close',exact:true}).click()
await page.getByRole('link',{name:'Back to Home'}).click()
await page.getByRole('button',{name:'All My Leagues',exact:true}).click()
assert.ok((await page.getByRole('button',{name:'All My Leagues',exact:true}).getAttribute('class'))?.includes('active'))
await page.getByLabel('Ask Shiva home question').fill('Jeanty or Skattebo?')
await page.getByRole('button',{name:'Send home question to Shiva',exact:true}).click()
await page.getByText('Start Jeanty. Verified response.',{exact:true}).waitFor()
await page.getByRole('link',{name:'Settings',exact:true}).click()
await page.getByRole('button',{name:'My Account',exact:true}).waitFor()
await browser.close()
