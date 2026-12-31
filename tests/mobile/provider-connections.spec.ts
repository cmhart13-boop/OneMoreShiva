import { test, expect } from '@playwright/test'
import { normalizeYahooLeague } from '../../lib/league-adapters/yahoo'
import { normalizeSleeperLeague } from '../../lib/league-adapters/sleeper'

const yahooTeam = (id: number, name: string) => [
  [{ team_key:`461.l.123.t.${id}` }, { team_id:String(id) }, { name }, { managers:[{ manager:{ nickname:'Manager', guid:'account-1' } }] }],
  { team_standings:{ rank:1, outcome_totals:{ wins:9, losses:5, ties:0 }, points_for:'1200.45' } },
]

test('Yahoo nested responses preserve league, team, roster and matchup identity', () => {
  const metadata = { fantasy_content:{ league:[
    { league_key:'461.l.123', name:'Yahoo Test', season:'2026', current_week:'17' },
    { settings:[{ roster_positions:[{ roster_position:{ position:'QB', count:1 } }, { roster_position:{ position:'W/R/T', count:1 } }], stat_modifiers:{ stats:[{ stat:{ stat_id:11, value:'0.5' } }] } }] },
    { standings:[{ teams:{ 0:{ team:yahooTeam(1,'First Team') }, 1:{ team:yahooTeam(2,'Second Team') }, count:2 } }] },
  ] } }
  const rosters = { fantasy_content:{ league:[{}, { teams:{ 0:{ team:[...yahooTeam(1,'First Team'), { roster:{ players:{ 0:{ player:[
    [{ player_key:'461.p.100', player_id:'100' }, { name:{ full:'Sample Quarterback' } }, { editorial_team_abbr:'BUF' }, { display_position:'QB' }, { eligible_positions:[{ position:'QB' }] }],
    { selected_position:[{ coverage_type:'week', week:'17', position:'QB' }] },
  ] }, count:1 } } }] } } }] } }
  const scoreboard = { fantasy_content:{ league:[{}, { scoreboard:{ matchups:{ 0:{ matchup:[{ week:'17' }, { teams:{
    0:{ team:[...yahooTeam(1,'First Team'), { team_points:{ total:'99.8' }, team_projected_points:{ total:'117.2' } }] },
    1:{ team:[...yahooTeam(2,'Second Team'), { team_points:{ total:'102.4' }, team_projected_points:{ total:'118.1' } }] }, count:2,
  } }] }, count:1 } } }] } }
  const league = normalizeYahooLeague(metadata, rosters, scoreboard)
  expect(league.league).toMatchObject({ id:'461.l.123', provider:'yahoo', season:2026, scoringPeriod:17, rosterSlots:['QB','FLEX'], scoringSettings:{ rec:0.5 } })
  expect(league.teams[0]).toMatchObject({ id:'461.l.123.t.1', name:'First Team', wins:9, providerOwnerIds:['account-1'] })
  expect(league.roster[0]).toMatchObject({ teamId:'461.l.123.t.1', playerId:'461.p.100', player:'Sample Quarterback', slot:'QB', proTeam:'BUF' })
  expect(league.matchups?.[0]).toMatchObject({ period:17, homeTeamId:'461.l.123.t.1', awayTeamId:'461.l.123.t.2', homeScore:99.8, awayScore:102.4 })
  expect(league.playerPoolAvailable).toBe(false)
})

test('Sleeper retains reserved players, co-owners and commissioner score overrides', () => {
  const league = normalizeSleeperLeague({
    league:{ league_id:'123', name:'Sleeper Test', season:2026, roster_positions:['QB','BN','BN'], settings:{ leg:17 } },
    users:[{ user_id:'owner', display_name:'Manager' }],
    rosters:[{ roster_id:1, owner_id:'owner', co_owners:['co-owner'], players:['1','2','3'], starters:['1'], reserve:['2'], taxi:['3'], settings:{ fpts:1000, fpts_decimal:25 } }],
    players:{ '1':{ full_name:'Starter', position:'QB' }, '2':{ full_name:'Injured', position:'RB' }, '3':{ full_name:'Prospect', position:'WR' } },
    matchups:[{ roster_id:1, matchup_id:1, points:101.5, custom_points:99, players_points:{ '1':24.3 } }, { roster_id:2, matchup_id:1, points:88 }],
  })
  expect(league.roster.map(row => row.slot)).toEqual(['QB','IR','TAXI'])
  expect(league.roster[0].scoredPoints).toBe(24.3)
  expect(league.teams[0]).toMatchObject({ pointsFor:1000.25, providerOwnerIds:['owner','co-owner'] })
  expect(league.matchups?.[0].homeScore).toBe(99)
})

async function emptyAccount(page: import('@playwright/test').Page) {
  await page.route('**/api/auth/session', route => route.fulfill({ json:{ user:{ id:'manager', email:'manager@example.test' } } }))
  await page.route('**/api/leagues*', route => route.fulfill({ json:{ leagues:[] } }))
  await page.route('**/api/feedback*', route => route.fulfill({ json:{ isOwner:false, unread:0 } }))
  await page.goto('/settings')
  return page.getByRole('dialog', { name:'Shiva account' })
}

test('unconfigured Yahoo cannot imply a working connection or submit a league', async ({ page }) => {
  await page.route('**/api/providers/yahoo/status', route => route.fulfill({ json:{ configured:false, connected:false, accounts:[] } }))
  const dialog = await emptyAccount(page)
  await dialog.getByLabel('League provider').selectOption('yahoo')
  await expect(dialog.getByText('Yahoo connection is not available yet.', { exact:false })).toBeVisible()
  await expect(dialog.getByRole('link', { name:'Connect Yahoo securely' })).toHaveCount(0)
  await expect(dialog.getByRole('button', { name:'Find League', exact:true })).toHaveCount(0)
})

test('Sleeper username finds multiple leagues and identifies the selected team', async ({ page }) => {
  await page.route('**/api/league-discovery*', route => route.fulfill({ json:{ userId:'owner', leagues:[
    { id:'123', name:'First Sleeper League', season:2026 }, { id:'456', name:'Second Sleeper League', season:2026 },
  ] } }))
  await page.route('**/api/league-import', route => route.fulfill({ json:{
    league:{ id:'456', provider:'sleeper', name:'Second Sleeper League', season:2026, rosterSlots:[], scoringSettings:{} },
    teams:[{ id:'1', name:'Another Team', owners:[] }, { id:'2', name:'Your Team', owners:['Manager'], providerOwnerIds:['owner'] }],
    roster:[], freeAgents:[],
  } }))
  const dialog = await emptyAccount(page)
  await dialog.getByLabel('League provider').selectOption('sleeper')
  await dialog.getByText('Find all my Sleeper leagues', { exact:true }).click()
  await dialog.getByLabel('Sleeper username').fill('manager')
  await dialog.getByRole('button', { name:'Find my Sleeper leagues', exact:true }).click()
  await dialog.getByLabel('Choose a league').selectOption('456')
  await expect(dialog.getByLabel('League ID', { exact:true })).toHaveValue('456')
  await dialog.getByRole('button', { name:'Find League', exact:true }).click()
  await expect(dialog.getByLabel('Choose your team')).toHaveValue('2')
  await expect(dialog.getByRole('button', { name:'Save Team' })).toBeEnabled()
})

test('provider discovery and OAuth require an authenticated Shiva account', async ({ request }) => {
  for (const path of ['/api/league-discovery?provider=sleeper&username=test&season=2026', '/api/providers/yahoo/status', '/api/providers/yahoo/connect']) {
    const response = await request.get(path, { maxRedirects:0 })
    expect(response.status()).toBe(401)
  }
})
