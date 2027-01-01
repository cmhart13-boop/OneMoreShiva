// Run: node --test tests/backend/home-overview.test.cjs
const fs = require('node:fs')
const ts = require('typescript')
const assert = require('node:assert/strict')
const { test } = require('node:test')
const loadTypeScript = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
}).outputText, filename)
require.extensions['.ts'] = loadTypeScript
require.extensions['.tsx'] = loadTypeScript
const { homeDataState, homeMatchupContext, homeProjectionEstimate, starterInjuryIssues } = require('../../lib/home-overview.ts')

const period = { season: 2026, week: 17, recap: false }
const row = (teamId, playerId, slot, proTeam, injuryStatus = '') => ({
  teamId, team: `Team ${teamId}`, playerId, player: `Player ${playerId}`, slotId: slot, slot,
  proTeamId: null, proTeam, injuryStatus, percentOwned: null, percentStarted: null,
})
function savedLeague() {
  return {
    id: 'saved-1', provider: 'espn', league_id: 'league-1', season: 2026, team_id: 1,
    league_data: {
      syncedAt: new Date().toISOString(),
      league: { id: 'league-1', provider: 'espn', season: 2026, name: 'First league', scoringPeriod: 17,
        matchupPeriod: 16, matchupPeriods: { 16: [16, 17] }, rosterSlots: ['QB', 'RB', 'BE', 'IR'], scoringSettings: {} },
      teams: [1, 2].map(id => ({ id, name: `Team ${id}`, owners: [], wins: 9, losses: 5 })),
      roster: [row(1, 'you-qb', 'QB', 'BUF'), row(1, 'you-rb', 'RB', 'CIN'),
        row(2, 'opp-qb', 'QB', 'BAL'), row(2, 'opp-rb', 'RB', 'DET')],
      freeAgents: [],
      matchups: [{ period: 16, homeTeamId: 1, awayTeamId: 2, homeScore: 80, awayScore: 90, homeProjected: 200, awayProjected: 210 }],
    },
  }
}
function board(state = 'pre', week = 17) {
  return { season: 2026, week, games: [['BUF', 'NE'], ['CIN', 'CLE'], ['BAL', 'PIT'], ['DET', 'MIN']]
    .map((teams, index) => ({ id: String(index), date: '2026-12-27T18:00:00Z', state, completed: state === 'post', teams: teams.map(abbreviation => ({ abbreviation })) })) }
}

test('unassigned and invalid saved team IDs never adopt the first team or its issues', () => {
  for (const teamId of [undefined, null, '', 'missing']) {
    const saved = savedLeague()
    saved.team_id = teamId
    saved.league_data.roster[0].injuryStatus = 'OUT'
    const context = homeMatchupContext(saved, period, board('post'))
    assert.equal(context.needsTeamSelection, true)
    assert.equal(context.team, undefined)
    assert.equal(context.sides, null)
    assert.equal(context.estimate, null)
    assert.equal(context.status, 'unknown')
    assert.deepEqual(starterInjuryIssues([saved], period), [])
  }
})

test('uses the saved selected team even when it is the away team, with matching injury scope', () => {
  const saved = savedLeague()
  saved.team_id = '2'
  saved.league_data.roster[0].injuryStatus = 'OUT'
  saved.league_data.roster[2].injuryStatus = 'Q'
  const context = homeMatchupContext(saved, period, board())
  assert.equal(context.team.id, 2)
  assert.equal(context.sides[0].id, 2)
  assert.equal(context.sides[0].score, 90)
  assert.deepEqual(starterInjuryIssues([saved], period).map(issue => issue.playerId), ['opp-qb'])
})

test('shows the actual multiweek range and never finalizes at the end of its first week', () => {
  const saved = savedLeague()
  saved.league_data.league.scoringPeriod = 16
  const first = homeMatchupContext(saved, { ...period, week: 16 }, board('post', 16))
  assert.equal(first.periodLabel, 'Weeks 16–17 · Week 1 of 2')
  assert.equal(first.matchupPeriod, 16)
  assert.equal(first.status, 'live')
  assert.equal(first.statusLabel, 'In progress')
  assert.deepEqual(first.remaining, { you: 0, opponent: 0 })
  assert.equal(first.remainingLabel, 'Players left this week')
  saved.league_data.league.scoringPeriod = 17
  const final = homeMatchupContext(saved, period, board('post'))
  assert.equal(final.periodLabel, 'Weeks 16–17 · Week 2 of 2')
  assert.equal(final.status, 'final')
  assert.equal(final.estimate, null)
  assert.ok(!/championship/i.test(final.periodLabel))
})

test('upcoming requires complete scheduled starters and does not reset a later multiweek leg', () => {
  const saved = savedLeague()
  assert.equal(homeMatchupContext(saved, period, board()).status, 'unknown')
  saved.league_data.league.matchupPeriods[16] = [17]
  const upcoming = homeMatchupContext(saved, period, board())
  assert.equal(upcoming.status, 'upcoming')
  assert.equal(upcoming.periodLabel, 'Week 17')
  assert.deepEqual(upcoming.remaining, { you: 2, opponent: 2 })
})

test('wrong-season, wrong-week, loading, and failed scoreboards cannot establish matchup status', () => {
  for (const changed of [{ season: 2025 }, { week: 16 }, { loading: true }, { error: 'Unavailable' }]) {
    const context = homeMatchupContext(savedLeague(), period, { ...board('post'), ...changed })
    assert.equal(context.status, 'unknown')
    assert.deepEqual(context.remaining, { you: null, opponent: null })
  }
})

test('historical scores do not use a different scoring week\'s current roster for status or injury advice', () => {
  const saved = savedLeague()
  saved.league_data.roster[0].injuryStatus = 'OUT'
  const historical = { ...period, week: 16 }
  const context = homeMatchupContext(saved, historical, board('post', 16))
  assert.equal(context.rosterMatchesWeek, false)
  assert.equal(context.status, 'unknown')
  assert.deepEqual(context.remaining, { you: null, opponent: null })
  assert.deepEqual(starterInjuryIssues([saved], historical), [])
})

test('missing games are unknown, and only an explicit matching-week bye can be excluded', () => {
  const scoreboard = board()
  scoreboard.games.shift()
  const unknown = homeMatchupContext(savedLeague(), period, scoreboard)
  assert.equal(unknown.status, 'unknown')
  assert.equal(unknown.remaining.you, null)
  assert.equal(unknown.remaining.opponent, 2)
  const knownBye = homeMatchupContext(savedLeague(), period, { ...scoreboard, byeTeams: ['BUF'] })
  assert.equal(knownBye.remaining.you, 1)
  const wrongWeek = homeMatchupContext(savedLeague(), period, { ...scoreboard, byeTeams: ['BUF'], week: 16 })
  assert.equal(wrongWeek.remaining.you, null)
})

test('requires valid starters for both sides before reporting live or final', () => {
  const saved = savedLeague()
  saved.league_data.roster = saved.league_data.roster.filter(row => row.playerId !== 'opp-rb')
  const liveBoard = board()
  liveBoard.games[0].state = 'in'
  const context = homeMatchupContext(saved, period, liveBoard)
  assert.equal(context.status, 'unknown')
  assert.equal(context.remaining.you, 2)
  assert.equal(context.remaining.opponent, null)
  assert.equal(homeMatchupContext(saved, period, board('post')).status, 'unknown')
})

test('duplicate starters, conflicting games, and postponed games are not counted as complete coverage', () => {
  const duplicate = savedLeague()
  duplicate.league_data.roster[1].playerId = duplicate.league_data.roster[0].playerId
  assert.equal(homeMatchupContext(duplicate, period, board()).remaining.you, null)
  const duplicateGame = board()
  duplicateGame.games.push({ ...duplicateGame.games[0], id: 'duplicate' })
  assert.equal(homeMatchupContext(savedLeague(), period, duplicateGame).remaining.you, null)
  const postponed = board('post')
  postponed.games[0].status = 'Postponed'
  const context = homeMatchupContext(savedLeague(), period, postponed)
  assert.equal(context.status, 'unknown')
  assert.equal(context.remaining.you, null)
})

test('normalizes NFL aliases for game coverage and uses ESPN IDs when abbreviation is absent', () => {
  const saved = savedLeague()
  saved.league_data.roster[0].proTeam = 'JAC'
  saved.league_data.roster[1].proTeam = ''
  saved.league_data.roster[1].proTeamId = 14
  const scoreboard = board('post')
  scoreboard.games[0].teams[0].abbreviation = 'JAX'
  scoreboard.games[1].teams[0].abbreviation = 'LA'
  assert.equal(homeMatchupContext(saved, period, scoreboard).status, 'final')
})

test('definite inactive starters do not inflate players-left counts; questionable and doubtful still count', () => {
  for (const status of ['OUT', 'O', 'IR', 'SUSPENDED', 'INACTIVE', 'PUP']) {
    const saved = savedLeague()
    saved.league_data.roster[0].injuryStatus = status
    assert.equal(homeMatchupContext(saved, period, board()).remaining.you, 1, status)
  }
  for (const status of ['QUESTIONABLE', 'Q', 'DOUBTFUL', 'D']) {
    const saved = savedLeague()
    saved.league_data.roster[0].injuryStatus = status
    assert.equal(homeMatchupContext(saved, period, board()).remaining.you, 2, status)
  }
})

test('injury issues exclude all reserves and other teams, retain starter IR, and sort by severity', () => {
  const saved = savedLeague()
  saved.league_data.league.rosterSlots = ['QB', 'RB', 'WR', 'TE', 'BE', 'IR']
  saved.league_data.roster[0].injuryStatus = 'Q'
  saved.league_data.roster[1].injuryStatus = 'D'
  saved.league_data.roster[2].injuryStatus = 'OUT'
  saved.league_data.roster.push(row(1, 'starter-ir', 'WR', 'SEA', 'IR'), row(1, 'starter-out', 'TE', 'KC', 'OUT'))
  for (const slot of ['BE', 'BN', 'BENCH', 'IR', 'IR+', 'RES', 'RESERVE', 'TAXI', 'NA']) {
    saved.league_data.roster.push(row(1, `reserve-${slot}`, slot, 'SF', 'OUT'))
  }
  const issues = starterInjuryIssues([saved], period)
  assert.deepEqual(issues.map(issue => issue.priority), [0, 0, 1, 2])
  assert.equal(issues.length, 4)
  assert.ok(issues.every(issue => !issue.playerId.startsWith('reserve') && issue.teamId === 1))
  assert.equal(issues.find(issue => issue.playerId === 'starter-ir').status, 'IR')
  assert.equal(issues.find(issue => issue.playerId === 'you-qb').status, 'Q')
})

test('the same starter on two saved leagues produces two correctly scoped issues', () => {
  const first = savedLeague()
  first.league_data.roster[0].injuryStatus = 'OUT'
  const second = structuredClone(first)
  second.id = 'saved-2'
  second.league_data.league.name = 'Second league'
  const issues = starterInjuryIssues([first, second], period)
  assert.deepEqual(issues.map(issue => issue.savedId), ['saved-1', 'saved-2'])
  assert.equal(new Set(issues.map(issue => issue.id)).size, 2)
})

test('ESPN periods without a confirmed range cannot be declared final from one week of games', () => {
  const saved = savedLeague()
  delete saved.league_data.league.matchupPeriods
  const context = homeMatchupContext(saved, period, board('post'))
  assert.equal(context.periodLabel, 'Week 17')
  assert.equal(context.status, 'unknown')
})

test('projection estimates are labeled and absent for missing, invalid, or empty projections', () => {
  for (const values of [[null, 100], [100, undefined], [NaN, 100], [100, Infinity], [0, 0], [-1, 100]]) {
    assert.equal(homeProjectionEstimate(...values), null)
  }
  assert.deepEqual(homeProjectionEstimate(100, 100), { percent: 50, label: 'Projection-based estimate' })
  const saved = savedLeague()
  saved.syncError = 'Refresh failed'
  assert.equal(homeMatchupContext(saved, period, board()).estimate, null)
})

test('freshness distinguishes saved, stale, unavailable, loading, and unverified timestamps', () => {
  const now = Date.parse('2027-01-01T12:00:00Z')
  const saved = savedLeague()
  saved.league_data.syncedAt = '2027-01-01T11:59:30Z'
  assert.deepEqual(homeDataState(saved, { now }), {
    state: 'fresh', label: 'Updated just now', updatedAt: '2027-01-01T11:59:30.000Z', ageMs: 30_000,
  })
  assert.equal(homeDataState(saved, { now, loading: true }).state, 'loading')
  saved.league_data.syncedAt = '2027-01-01T11:50:00Z'
  assert.equal(homeDataState(saved, { now }).state, 'stale')
  saved.syncError = 'Refresh failed'
  saved.league_data.syncedAt = '2027-01-01T11:59:59Z'
  assert.equal(homeDataState(saved, { now }).state, 'stale')
  delete saved.syncError
  for (const timestamp of [undefined, 'bad-date', '2027-01-02T12:00:00Z']) {
    saved.league_data.syncedAt = timestamp
    const state = homeDataState(saved, { now })
    assert.equal(state.state, 'unknown')
    assert.equal(state.updatedAt, null)
    assert.equal(state.ageMs, null)
  }
  assert.equal(homeDataState(undefined, { now }).state, 'unavailable')
  assert.equal(homeDataState(undefined, { now, loading: true }).state, 'loading')
})
