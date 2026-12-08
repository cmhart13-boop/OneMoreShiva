import { expect, test } from '@playwright/test'
import { normalizeEspnLeague } from '../../lib/league-adapters/espn'
import { analyzeLineup } from '../../lib/lineup-assist'
import type { LeagueRosterRow, LeagueState } from '../../lib/types'

function player(id: string, name: string, slot: string, position: string, points: number, teamId = 1): LeagueRosterRow {
  return { teamId, playerId: id, player: name, team: 'Team', slotId: slot, slot, position, proTeamId: null,
    injuryStatus:'', percentOwned:null, percentStarted:null, projectedPoints:points }
}

const starters = [
  player('a', 'Starting Back', 'RB', 'RB', 10),
  player('b', 'Starting Receiver', 'WR', 'WR', 9),
  player('c', 'Flex Receiver', 'FLEX', 'WR', 7),
]
const reserves = [
  player('d', 'Bench Back', 'BE', 'RB', 15),
  player('e', 'Bench Receiver', 'BE', 'WR', 14),
  player('f', 'Reserve Back', 'IR', 'RB', 40),
]
const roster = [...starters, ...reserves]
const slots = ['RB', 'WR', 'FLEX']

test('optimizer assigns unique eligible players across FLEX and excludes reserve slots', () => {
  const result = analyzeLineup(slots, roster, row => row.projectedPoints)!
  expect(result.currentTotal).toBe(26)
  expect(result.suggestedTotal).toBe(39)
  expect(result.rows.map(row => row.to?.playerId).sort()).toEqual(['a', 'd', 'e'])
  expect(result.singleSwaps.find(swap => swap.gain > 5)?.gain).toBe(7)
})

test('ESPN scoring period exposes league weekly projections to Assist', () => {
  const raw = {
    id: 12345, seasonId: 2026, scoringPeriodId: 13,
    status: { currentMatchupPeriod: 12, latestScoringPeriod: 14 },
    teams: [{id: 1,roster:{entries:[{lineupSlotId:2,playerPoolEntry:{player:{
      id: 1, fullName: 'Projected Runner', defaultPositionId: 2,
      stats: [{seasonId:2026,scoringPeriodId:13,statSourceId:1,statSplitTypeId:1,appliedTotal:18.8}],
    }}}]}}],
  }
  const result = normalizeEspnLeague(raw, '12345', 2026)
  expect(result.league.scoringPeriod).toBe(13)
  expect(result.league.matchupPeriod).toBe(12)
  expect(result.roster[0].projectedPoints).toBe(18.8)
})

test('Shiva Assist finds a single change that flips the matchup and History opens a prior season', async ({page}) => {
  const user = {id:'owner',email:'owner@example.test'}
  const team = (id:number, name:string) => ({id,name,owners:['Fixture owner'],wins:7,losses:5,pointsFor:1200})
  const myTeam = team(1, 'My Team')
  const rival = team(2, 'Division Rival')
  const league: LeagueState = {
    league:{id:'12345',provider:'espn',season:2026,name:'Test ESPN League',scoringPeriod:13,matchupPeriod:13,rosterSlots:slots,scoringSettings:{}},
    roster, teams:[rival,myTeam],freeAgents:[],
    matchups:[{period:13,homeTeamId:1,awayTeamId:2,homeScore:null,awayScore:null,homeProjected:26,awayProjected:31}],
  }
  await page.route('**/api/auth/session', route => route.fulfill({json:{user}}))
  await page.route('**/api/leagues*', route => {
    const year = new URL(route.request().url()).searchParams.get('history')
    if (year) return route.fulfill({json:{archive:{name:'Test ESPN League',season:Number(year),
      champion:{...rival,standingRank:1},standings:[{...rival,standingRank:1},{...myTeam,standingRank:2}]}}})
    return route.fulfill({json:{leagues:[{id:'saved-league',provider:'espn',league_id:'12345',season:2026,team_id:'1',league_data:league}]}})
  })
  await page.route('**/api/rankings*', route => route.fulfill({json:{players:[],week:13}}))
  await page.route('**/api/scoreboard*', route => route.fulfill({json:{games:[]}}))
  await page.route('**/api/defense-matchups*', route => route.fulfill({json:{defenses:{}}}))
  await page.route('**/api/news*', route => route.fulfill({json:{articles:[]}}))
  await page.goto('/')
  await page.getByRole('navigation',{name:'Shiva features'}).getByRole('button',{name:'Shiva Assist',exact:true}).click()
  await expect(page.getByRole('heading',{name:'Projected matchup flip'})).toBeVisible()
  await expect(page.getByText('One move to take the projected lead')).toBeVisible()
  await expect(page.getByText('+7.0 pts · 33.0 projected')).toBeVisible()
  const espnLineup = 'https://fantasy.espn.com/football/team?leagueId=12345&teamId=1&seasonId=2026'
  const recommendedMove = page.locator('section').filter({has:page.getByRole('heading',{name:'One move to take the projected lead'})}).last()
  const openEspn = recommendedMove.getByRole('link',{name:'Open my lineup in ESPN'})
  await expect(openEspn).toHaveAttribute('href',espnLineup)
  await page.route(espnLineup, route => route.fulfill({body:'ESPN roster'}))
  await openEspn.click()
  await expect(page).toHaveURL(espnLineup)
  await page.goBack()
  await page.getByRole('button',{name:'Home',exact:true}).click()
  await page.getByRole('button',{name:'League History',exact:true}).click()
  await expect(page.getByRole('heading',{name:'Test ESPN League · 2025'})).toBeVisible()
  await expect(page.locator('.shiva-history-champion')).toContainText('Division Rival')
  await page.getByRole('combobox',{name:'Season',exact:true}).selectOption('2024')
  await expect(page.getByRole('heading',{name:'Test ESPN League · 2024'})).toBeVisible()
})
