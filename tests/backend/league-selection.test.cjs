// Run: node --test tests/backend/league-selection.test.cjs
const fs = require('node:fs')
const ts = require('typescript')
const assert = require('node:assert/strict')
const { test } = require('node:test')
const loadTypeScript = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
}).outputText, filename)
require.extensions['.ts'] = loadTypeScript
require.extensions['.tsx'] = loadTypeScript
const { selectedLeagueTeamId, activateLeague, readActiveLeague, saveLeague, importSaveActivate,
  ACTIVE_LEAGUE_KEY, ACTIVE_TEAM_KEY, ACTIVE_SAVED_LEAGUE_KEY } = require('../../lib/league-client.ts')
const { createElement } = require('react')
const { renderToStaticMarkup } = require('react-dom/server')
const CoachView = require('../../components/CoachView.tsx').default
const LineupAssist = require('../../components/LineupAssist.tsx').default
const TradeNavigator = require('../../components/TradeNavigator.tsx').default
const HomeLeaders = require('../../components/HomeLeaders.tsx').default
const { normalizeClub, teamLogoAsset, teamLogoUrl } = require('../../lib/team-logos.ts')

function league() {
  return {
    league: { id: 'league-a', provider: 'espn', season: 2026, name: 'League A', scoringPeriod: 17,
      matchupPeriod: 17, matchupPeriods: { 17: [17] }, rosterSlots: ['QB'], scoringSettings: {} },
    teams: [1, 2, 3].map(id => ({ id, name: `Team ${id}`, owners: [], wins: 9, losses: 5 })),
    roster: [1, 2, 3].map(id => ({ teamId: id, team: `Team ${id}`, playerId: `player-${id}`, player: `Unique Roster Player ${id}`,
      slot: 'QB', slotId: 0, proTeamId: 2, proTeam: 'BUF', position: 'QB', injuryStatus: '', percentOwned: null, percentStarted: null })),
    freeAgents: [], matchups: [{ period: 17, homeTeamId: 1, awayTeamId: 2, homeScore: 11, awayScore: 22, homeProjected: 20, awayProjected: 25 }],
  }
}
function saved(teamId = 2) { return { id: 'saved-a', provider: 'espn', league_id: 'league-a', season: 2026, team_id: teamId, league_data: league() } }
function storage() {
  const values = new Map()
  return { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, String(value)), removeItem: key => values.delete(key) }
}
async function withBrowser(task) {
  const original = { window: global.window, localStorage: global.localStorage, sessionStorage: global.sessionStorage, fetch: global.fetch }
  const events = []
  global.localStorage = storage()
  global.sessionStorage = storage()
  global.window = { localStorage: global.localStorage, sessionStorage: global.sessionStorage, dispatchEvent: event => { events.push(event); return true } }
  try { return await task(events) } finally {
    for (const [name, value] of Object.entries(original)) {
      if (value === undefined) delete global[name]
      else global[name] = value
    }
  }
}
const json = body => new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } })
function renderCoach(record, tab = 'Lineup', extra = {}) {
  return renderToStaticMarkup(createElement(CoachView, {
    showTabs: false, activeTab: tab, currentPlayers: [], openingTeamLeague: record.id,
    account: { leagues: [record], activeId: record.id, ready: true, error: '' }, ...extra,
  }))
}

test('team resolution accepts only an actual requested team, including valid zero IDs', () => {
  const data = league()
  for (const choice of [undefined, null, '', 'missing', 99]) assert.equal(selectedLeagueTeamId(data, choice), null)
  assert.equal(selectedLeagueTeamId(data, '2'), 2)
  assert.equal(selectedLeagueTeamId(data, 3), 3)
  data.teams.push({ id: 0, name: 'Zero ID', owners: [], wins: null, losses: null })
  assert.equal(selectedLeagueTeamId(data, 0), 0)
  assert.equal(selectedLeagueTeamId(data, '0'), 0)
  assert.equal(selectedLeagueTeamId(null, 1), null)
})

test('activating an unassigned league clears the previous team from both stores and event detail', async () => {
  await withBrowser(events => {
    for (const choice of [undefined, null, '', 'missing']) {
      activateLeague(league(), 2, 'old-saved')
      activateLeague({ ...league(), league: { ...league().league, id: 'new-league' } }, choice, 'new-saved')
      assert.equal(sessionStorage.getItem('shiva-team-id'), null)
      assert.equal(localStorage.getItem(ACTIVE_TEAM_KEY), null)
      assert.equal(localStorage.getItem(ACTIVE_SAVED_LEAGUE_KEY), 'new-saved')
      assert.equal(readActiveLeague().teamId, null)
      assert.equal(readActiveLeague().league.league.id, 'new-league')
      assert.equal(events.at(-1).detail.teamId, null)
    }
  })
})

test('activating an explicit non-first team preserves it consistently', async () => {
  await withBrowser(events => {
    const data = league()
    activateLeague(data, '3', 'saved-a')
    assert.equal(sessionStorage.getItem('shiva-team-id'), '3')
    assert.equal(localStorage.getItem(ACTIVE_TEAM_KEY), '3')
    assert.equal(readActiveLeague().teamId, '3')
    assert.equal(events.at(-1).detail.teamId, 3)
    assert.deepEqual(JSON.parse(localStorage.getItem(ACTIVE_LEAGUE_KEY)), data)
  })
})

test('reading legacy storage rejects invalid team IDs rather than propagating them', async () => {
  await withBrowser(() => {
    localStorage.setItem(ACTIVE_LEAGUE_KEY, JSON.stringify(league()))
    localStorage.setItem(ACTIVE_TEAM_KEY, 'missing')
    assert.equal(readActiveLeague().teamId, null)
    sessionStorage.setItem('shiva-team-id', '2')
    assert.equal(readActiveLeague().teamId, '2')
  })
})

test('saving an unassigned league writes null selection; valid choices are preserved', async () => {
  await withBrowser(async () => {
    const submitted = []
    global.fetch = async (url, init) => {
      const body = JSON.parse(init.body)
      submitted.push(body)
      return json({ league: { id: 'saved-a', team_id: body.teamId } })
    }
    for (const choice of [undefined, null, 'missing', '2']) await saveLeague({ provider: 'espn', leagueId: 'league-a', season: 2026 }, league(), choice)
    assert.deepEqual(submitted.map(body => body.teamId), [null, null, null, 2])
    assert.deepEqual(submitted.map(body => body.teamName), [null, null, null, 'Team 2'])
  })
})

test('importing a new league never assigns its first team automatically', async () => {
  await withBrowser(async () => {
    let submitted
    global.fetch = async (url, init = {}) => {
      if (url === '/api/league-import') return json(league())
      if (init.method !== 'POST') return json({ leagues: [] })
      submitted = JSON.parse(init.body)
      return json({ league: { id: 'saved-a', team_id: submitted.teamId } })
    }
    await importSaveActivate({ provider: 'espn', leagueId: 'league-a', season: 2026 })
    assert.equal(submitted.teamId, null)
    assert.equal(readActiveLeague().teamId, null)
  })
})

test('reconnecting preserves an existing explicit team choice', async () => {
  await withBrowser(async () => {
    let submitted
    global.fetch = async (url, init = {}) => {
      if (url === '/api/league-import') return json(league())
      if (init.method !== 'POST') return json({ leagues: [saved(3)] })
      submitted = JSON.parse(init.body)
      return json({ league: { id: 'saved-a', team_id: submitted.teamId } })
    }
    await importSaveActivate({ provider: 'espn', leagueId: 'league-a', season: 2026 })
    assert.equal(submitted.teamId, 3)
    assert.equal(readActiveLeague().teamId, '3')
  })
})

test('personal views show a team choice instead of another roster, matchup, or draft grade', () => {
  for (const choice of [null, 'missing']) for (const tab of ['Lineup', 'Matchup', 'Start / Sit', 'Draft Grade']) {
    const html = renderCoach(saved(choice), tab)
    assert.match(html, /Choose your team to see its roster, matchup, and advice/, `${tab}: ${choice}`)
    assert.match(html, /aria-label="Choose your team"/)
    assert.ok(!html.includes('Unique Roster Player'), `${tab} leaked another roster`)
    assert.ok(!html.includes('shiva-matchup-detail'), `${tab} selected another matchup`)
    assert.ok(!html.includes('draft-grade-card'), `${tab} selected another draft grade`)
  }
})

test('valid selected rosters still render the requested team only', () => {
  const html = renderCoach(saved('2'))
  assert.match(html, /Unique Roster Player 2/)
  assert.ok(!html.includes('Unique Roster Player 1'))
  assert.ok(!html.includes('Unique Roster Player 3'))
})

test('an unavailable explicitly requested league never falls back to another connected roster', () => {
  const unavailable = { ...saved(), id: 'unavailable', league_data: null }
  const available = saved(1)
  const html = renderCoach(unavailable, 'Lineup', {
    account: { leagues: [unavailable, available], activeId: unavailable.id, ready: true, error: '' },
  })
  assert.ok(!html.includes('Unique Roster Player'))
  assert.ok(!html.includes('team-roster-player'))
})

test('a selected team with a bye does not silently open the first other matchup', () => {
  const html = renderCoach(saved(3), 'Matchup')
  assert.match(html, /No matchup is scheduled for your team in this period/)
  assert.ok(!html.includes('shiva-matchup-detail'))
  assert.ok(!html.includes('Unique Roster Player 1'))
})

test('lineup and trade advice require a valid team, while valid and unconnected comparison flows remain available', () => {
  const open = () => {}
  for (const teamId of [null, '', 'missing']) {
    const assist = renderToStaticMarkup(createElement(LineupAssist, { league: league(), teamId, players: [], week: 17, open }))
    const trade = renderToStaticMarkup(createElement(TradeNavigator, { league: league(), teamId, players: [], playerError: '', open, showLeaguePicker: true }))
    for (const html of [assist, trade]) {
      assert.match(html, /Choose your team/)
      assert.ok(!html.includes('Unique Roster Player'))
      assert.ok(!html.includes('Open my lineup in ESPN'))
      assert.ok(!html.includes('trade-browser'))
    }
  }
  const selectedAssist = renderToStaticMarkup(createElement(LineupAssist, { league: league(), teamId: 2, players: [], week: 17, open }))
  assert.match(selectedAssist, /Checking kickoff times/)
  const selectedTrade = renderToStaticMarkup(createElement(TradeNavigator, { league: league(), teamId: 2, players: [], playerError: '', open, showLeaguePicker: true }))
  assert.match(selectedTrade, /Unique Roster Player 2/)
  assert.ok(!selectedTrade.includes('Unique Roster Player 1'))
  const comparison = renderToStaticMarkup(createElement(TradeNavigator, { league: null, teamId: null, players: [], playerError: '', open, showLeaguePicker: false }))
  assert.match(comparison, /trade-offer/)
  assert.ok(!comparison.includes('Choose your team'))
})

test('missing team abbreviations use neutral fallbacks without crashing the leaderboard', () => {
  for (const missing of [undefined, null, '']) {
    assert.equal(normalizeClub(missing), '')
    assert.equal(teamLogoAsset(missing), null)
    assert.equal(teamLogoUrl(missing), '')
  }
  for (const [input, expected] of [[' det ', 'DET'], ['WSH', 'WAS'], ['JAC', 'JAX'], ['LA', 'LAR'], ['STL', 'LAR'], ['OAK', 'LV'], ['SD', 'LAC']]) {
    assert.equal(normalizeClub(input), expected)
    assert.equal(teamLogoUrl(input), teamLogoUrl(expected))
    assert.ok(teamLogoAsset(input))
  }
  const html = renderToStaticMarkup(createElement(HomeLeaders, {
    tab: 'Top Performers', select: () => {}, open: () => {}, week: 13, error: '',
    players: [
      { id: 'no-team', name: 'Missing Team Leader', pos: 'WR', scoredPoints: 32.5 },
      { id: 'null-team', name: 'Null Team Runner Up', team: null, pos: 'QB', scoredPoints: 16 },
    ],
  }))
  assert.match(html, /Missing Team Leader/)
  assert.match(html, /Null Team Runner Up/)
  assert.equal((html.match(/<li /g) || []).length, 2)
})
