import { expect, test } from '@playwright/test'
import { normalizeEspnLeague, espnOpponentRanks } from '../../lib/league-adapters/espn'
import type { LeagueState } from '../../lib/types'

test('normalizes current ESPN scoring without using season totals', () => {
  const entry = (id: number) => ({
    lineupSlotId: 0, playerPoolEntry: { player: { id, fullName: 'Quarterback', defaultPositionId: 1, stats: [
      { statSourceId: 0, scoringPeriodId: 0, appliedTotal: 258 },
      { statSourceId: 0, scoringPeriodId: 13, seasonId: 2025, appliedTotal: 99 },
      { statSourceId: 1, scoringPeriodId: 13, seasonId: 2026, appliedTotal: 20 },
    ] } },
  })
  const match = { id: 20, matchupPeriodId: 13, home: { teamId: 1, totalPoints: 0 }, away: { teamId: 2, totalPoints: 0 } }
  const raw = { seasonId: 2026, scoringPeriodId: 13, status: { currentMatchupPeriod: 13 }, schedule: [match],
    teams: [1, 2].map(id => ({ id, roster: { entries: [entry(id)] } })) }
  const live = [{ ...match, home: { ...match.home, totalPoints: 22.16, totalProjectedPointsLive: 108.14,
    rosterForCurrentScoringPeriod: { entries: [{ playerPoolEntry: { player: { id: 1 }, appliedStatTotal: 22.16 } }] } } }]
  const league = normalizeEspnLeague(raw, '123', 2026, [], live)
  expect(league.matchups?.[0]).toMatchObject({ homeScore: 22.16, homeProjected: 108.14 })
  expect(league.roster[0]).toMatchObject({ scoredPoints: 22.16, projectedPoints: 20 })
  expect(league.roster[1].scoredPoints).toBeNull()
})

test('uses the current ESPN scoring-period lineup when the team roster shows different starters', () => {
  const rosterEntry = (id: number, fullName: string, lineupSlotId: number, appliedStatTotal?: number) => ({
    lineupSlotId, playerPoolEntry: { appliedStatTotal, player: { id, fullName, defaultPositionId: 1 } },
  })
  const currentTeamEntries = [rosterEntry(1, 'Next Week QB', 0), rosterEntry(2, 'This Week QB', 20)]
  const currentScoringEntries = [rosterEntry(1, 'Next Week QB', 20), rosterEntry(2, 'This Week QB', 0, 22.16)]
  const raw = { seasonId: 2026, scoringPeriodId: 13, status: { currentMatchupPeriod: 13 },
    teams: [{ id: 1, roster: { entries: currentTeamEntries } }] }
  const schedule = [{ matchupPeriodId: 13, home: { teamId: 1, totalPointsLive: 22.16,
    rosterForCurrentScoringPeriod: { entries: currentScoringEntries } } }]
  const league = normalizeEspnLeague(raw, '123', 2026, [], schedule)
  expect(league.roster.find(row => row.slot === 'QB')).toMatchObject({ player: 'This Week QB', scoredPoints: 22.16 })
})

test('updates actual points and possession while the matchup stays open', async ({ page }) => {
  await page.clock.install()
  const league: LeagueState = {
    opponentRanks: espnOpponentRanks({1:{ratingsByOpponent:{1:{rank:7}}},3:{ratingsByOpponent:{8:{rank:20}}}}),
    league: { id: '123', season: 2026, name: 'Sunday League', provider: 'espn', scoringPeriod: 13,
      matchupPeriod: 13, rosterSlots: ['QB', 'WR'], scoringSettings: {} },
    teams: [1, 2, 3, 4].map(id => ({ id, name: `Team ${id}`, owners: [], wins: 7, losses: 5 })),
    roster: [
      [1, 'Live QB', 'QB', 'DET', 21, 13.24],
      [2, 'Final QB', 'QB', 'KC', 16, 15.46],
      [1, 'Waiting WR', 'WR', 'DAL', 13, 0],
      [2, 'Live WR', 'WR', 'ATL', 11, 4.5],
      [3, 'Third Team QB', 'QB', 'DET', 18, 7],
      [4, 'Fourth Team QB', 'QB', 'DET', 21, 9],
    ].map(([teamId, player, slot, proTeam, projectedPoints, scoredPoints], index) => ({
      teamId: Number(teamId), team: `Team ${teamId}`, player: String(player), playerId: String(index + 1),
      slot: String(slot), slotId: String(slot), proTeam: String(proTeam), proTeamId: null,
      injuryStatus: '', percentStarted: null, percentOwned: null, projectedPoints: Number(projectedPoints), scoredPoints: Number(scoredPoints),
    })),
    matchups: [{ period: 13, homeTeamId: 1, awayTeamId: 2, homeScore: 13.24, awayScore: 19.96, homeProjected: 100, awayProjected: 110 },
      { period: 13, homeTeamId: 3, awayTeamId: 4, homeScore: 7, awayScore: 9, homeProjected: 90, awayProjected: 92 }],
    freeAgents: [],
  }
  let updated = false
  await page.route('**/api/auth/session', route => route.fulfill({ json: { user: { id: 'user', email: 'test@example.com' } } }))
  await page.route('**/api/leagues*', route => route.fulfill({ json: { leagues: [{
    id: 'saved', league_id: '123', provider: 'espn', season: 2026, team_id: 1, league_data: league,
  }] } }))
  await page.route('**/api/scoreboard*', route => route.fulfill({ json: { games: [
    { state: 'in', status: updated ? '1:00 4th' : '5:02 3rd', period: updated ? 4 : 3, clockSeconds: updated ? 60 : 302, possession: updated ? 'ATL' : 'DET', redZone: !updated,
      teams: [{ abbreviation: 'DET', homeAway: 'away', score: '21' }, { abbreviation: 'ATL', homeAway: 'home', score: '10' }] },
    { state: 'post', status: 'Final', completed: true, teams: [{ abbreviation: 'KC', homeAway: 'away' }] },
    { state: 'pre', status: 'Monday', teams: [{ abbreviation: 'DAL', homeAway: 'away' }] },
  ] } }))
  await page.route('**/api/rankings*', route => route.fulfill({ json: { week: 13, players: [
    { id: 'leader', name: 'Actual Leader', team: 'DET', pos: 'WR', scoredPoints: 32.5, projectedPoints: 3 },
    { id: 'runner-up', name: 'Actual Runner Up', team: 'KC', pos: 'QB', scoredPoints: 16, projectedPoints: 30 },
    { id: 'projection', name: 'Future Player', team: 'DAL', pos: 'RB', projectedPoints: 70 },
  ] } }))
  for (const path of ['news', 'game-weather', 'defense-matchups']) {
    await page.route(`**/api/${path}*`, route => route.fulfill({ json: { games: [], players: [], articles: [] } }))
  }
  await page.goto('/')
  await page.clock.fastForward(3000)
  const performers = page.getByRole('region', { name: 'Top Performers' })
  await expect(performers.getByRole('listitem')).toHaveCount(2)
  await expect(performers.getByRole('listitem').first()).toContainText('Actual Leader')
  await expect(performers.getByRole('listitem').first()).toContainText('32.5')
  await page.getByRole('article', { name: 'Sunday League matchup', exact: true }).getByRole('button', { name: 'Matchup', exact: true }).click()
  const rows = page.getByRole('region', { name: 'Starting lineups' })
  const score = page.getByRole('region', { name: 'Matchup score' })
  await expect(rows.getByRole('button', { name: /Live QB/ })).toHaveAttribute('data-drive', 'red-zone')
  await expect(rows.getByRole('button', { name: /Live QB/ })).toContainText('13.24')
  await expect(rows.getByRole('button', { name: /Final QB/ })).toContainText('15.46')
  const waiting = rows.getByRole('button', { name: /Waiting WR/ })
  await expect(waiting.locator('[aria-label="Game not started"]')).toHaveText('—')
  await expect(waiting.locator('[aria-label="Projected fantasy points"]')).toHaveText('13.0 PRJ')
  await expect(rows.getByRole('button', { name: /Live QB/ })
    .locator('[aria-label="Estimated live fantasy projection"]')).toHaveText('20.25 PRJ')
  await expect(score).toContainText('19.96')
  await expect(score).toContainText('Projection-based estimate')
  await expect(score.getByText('Live',{exact:true})).toHaveCount(0)
  await expect(score).toHaveCSS('background-image','none')
  const headerBounds = (await page.locator('.shiva-matchup-screen .shiva-header-inner').boundingBox())!
  expect(headerBounds.height).toBeGreaterThanOrEqual(44)
  expect(headerBounds.height).toBeLessThanOrEqual(56)
  const tabsBounds = (await page.getByRole('navigation', {name:'League views'}).boundingBox())!
  const scoreBounds = (await score.boundingBox())!
  expect(scoreBounds.y).toBeGreaterThanOrEqual(tabsBounds.y + tabsBounds.height)
  expect(scoreBounds.y - tabsBounds.y - tabsBounds.height).toBeLessThanOrEqual(16)
  const winColors=await score.locator('.matchup-win-track i').evaluateAll(parts=>parts.map(part=>getComputedStyle(part).backgroundColor))
  expect(winColors).toEqual(['rgb(128, 183, 255)','rgb(89, 98, 115)'])
  await expect(rows.locator('.matchup-position').first()).toHaveCSS('background-color','rgba(0, 0, 0, 0)')
  await expect(rows.locator('[data-drive="red-zone"]')).not.toHaveCSS('background-image','none')
  await expect(rows.locator('[data-difficulty=favorable]')).toContainText('(20)')
  await expect(rows.locator('[data-difficulty=tough]')).toHaveCSS('color','rgb(255, 136, 141)')
  await expect(rows.locator('[data-difficulty=favorable]')).toHaveCSS('color','rgb(111, 232, 161)')
  const stripe = (drive:string) => rows.locator('[data-drive="'+drive+'"]').evaluate(el=>getComputedStyle(el,'::before').backgroundColor)
  expect(await stripe('red-zone')).toBe('rgb(255, 98, 104)')

  updated = true
  league.roster[0].scoredPoints = 19.24
  league.matchups![0].homeScore = 19.24
  await page.clock.fastForward(31_000)
  await expect(rows.getByRole('button', { name: /Live WR/ })).toHaveAttribute('data-drive', 'possession')
  expect(await stripe('possession')).toBe('rgb(255, 191, 84)')
  await expect(rows.getByRole('button', { name: /Live QB/ })).not.toHaveAttribute('data-drive', 'red-zone')
  await expect(rows.getByRole('button', { name: /Live QB/ })).toContainText('19.24')
  await expect(score).toContainText('19.24')
  await expect(rows.getByRole('button', { name: /Live QB/ })
    .locator('[aria-label="Estimated live fantasy projection"]')).toHaveText('19.59 PRJ')

  const matchup = page.locator('.matchup-live')
  const swipe = async (from: number, to: number) => {
    await matchup.evaluate((target, [startX, endX]) => {
      const start = new Event('touchstart', { bubbles: true })
      Object.defineProperty(start, 'touches', { value: [{ clientX: startX, clientY: 200 }] })
      target.dispatchEvent(start)
      const end = new Event('touchend', { bubbles: true })
      Object.defineProperty(end, 'changedTouches', { value: [{ clientX: endX, clientY: 200 }] })
      target.dispatchEvent(end)
    }, [from, to])
  }
  const dots = page.getByRole('navigation', { name: 'Matchups this week' })
  await expect(dots.getByRole('button')).toHaveCount(2)
  await swipe(250, 100)
  await expect(dots.getByRole('button', { name: 'Team 3 vs Team 4' })).toHaveAttribute('aria-current', 'true')
  await expect(rows.getByRole('button', { name: /Third Team QB/ })).toBeVisible()
  await expect(score).toContainText('9.0')
  await expect(page.getByRole('combobox', { name: 'Active team' })).toHaveValue('1')
  await swipe(100, 250)
  await expect(rows.getByRole('button', { name: /Live QB/ })).toBeVisible()

  const primaryNav = page.getByRole('navigation', { name: 'Primary navigation' })
  await primaryNav.getByRole('button', { name: 'My Team' }).click()
  await page.getByRole('combobox', { name: 'Active team' }).selectOption('4')
  await expect(page.getByRole('region', { name: 'Starting roster' })).toContainText('Fourth Team QB')
  await primaryNav.getByRole('button', { name: 'My Team' }).click()
  await expect(page.getByRole('combobox', { name: 'Active team' })).toHaveValue('1')
  const roster = page.getByRole('region', { name: 'Starting roster' })
  await expect(page.getByLabel('Team score')).toHaveText('19.24')
  await expect(roster.locator('header span')).toHaveText('Points scored')
  await expect(roster.getByRole('button', { name: 'View Live QB' }).locator('.team-roster-points strong')).toHaveText('19.24')
  await expect(roster.getByRole('button', { name: 'View Live QB' }).locator('.team-roster-points small')).toHaveText('19.59 PRJ')
  await expect(roster.getByRole('button', { name: 'View Waiting WR' }).locator('.team-roster-points strong')).toHaveText('—')
})
