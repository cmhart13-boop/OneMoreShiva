// Run: node --test tests/backend/matchup-facts.test.cjs
const fs = require('node:fs')
const ts = require('typescript')
const assert = require('node:assert/strict')
const { test } = require('node:test')
const load = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
}).outputText, filename)
require.extensions['.ts'] = load
require.extensions['.tsx'] = load
const { matchupFacts, matchupStage } = require('../../lib/matchup-facts.ts')
const { lineupContext } = require('../../lib/lineup-context.ts')

const row = (teamId, player, slot, position, proTeam, projectedPoints, injuryStatus = '') => ({ teamId, team: 'T' + teamId, playerId: player, player, slotId: slot, slot, position, proTeam, proTeamId: null, projectedPoints, injuryStatus, percentOwned: null, percentStarted: null, eligibleSlots: [] })
const free = (player, position, projectedPoints, proTeamId, status = 'FREEAGENT') => ({ player, playerId: player, position, projectedPoints, proTeamId, status, injuryStatus: '', percentOwned: 20, percentStarted: 1 })
// ESPN pro team ids: 1 ATL, 8 DET, 18 NO
function saved({ mine = 92, theirs = 90, tier = 'WINNERS_BRACKET', period = 16 } = {}) {
  return { id: 's', provider: 'espn', league_id: '1', season: 2026, team_id: 1, league_data: {
    league: { id: '1', provider: 'espn', season: 2026, name: 'Shiva', scoringPeriod: period, matchupPeriod: period, playoffStart: 15, rosterSlots: ['QB', 'WR', 'DST', 'BE', 'BE'], scoringSettings: {} },
    teams: [{ id: 1, name: 'Mine' }, { id: 2, name: 'Theirs' }],
    roster: [row(1, 'Josh Allen', 'QB', 'QB', 'BUF', 24), row(1, 'Star Receiver', 'WR', 'WR', 'BUF', 19), row(1, 'Lions D/ST', 'DST', 'DST', 'DET', 6),
      row(2, 'Kirk Cousins', 'QB', 'QB', 'ATL', 13), row(2, 'Shaky Receiver', 'WR', 'WR', 'ATL', 8, 'QUESTIONABLE'), row(2, 'Ravens D/ST', 'DST', 'DST', 'BAL', 7)],
    freeAgents: [free('Spencer Rattler', 'QB', 21, 18), free('Antonio Williams', 'WR', 14, 18), free('Locked Guy', 'WR', 30, 12)],
    matchups: [{ period, homeTeamId: 1, awayTeamId: 2, homeScore: mine, awayScore: theirs, homeProjected: null, awayProjected: null, tier }],
  } }
}
const board = (states, week = 16) => ({ season: { year: 2026 }, week: { number: week }, events: Object.entries(states).map(([team, state]) => ({ status: { type: { state, completed: state === 'post' } }, competitions: [{ competitors: [{ team: { abbreviation: team } }] }] })) })
const monday = { BUF: 'post', ATL: 'post', BAL: 'post', DET: 'pre', NO: 'post' }
const sunday = { BUF: 'pre', ATL: 'pre', BAL: 'pre', DET: 'pre', NO: 'pre', KC: 'post' }
const empty = { type: 'leave_empty', player: 'Lions D/ST', title: '', why: '' }

test('Lions defense: the empty spot is allowed only when negative points are the last way to lose', () => {
  const facts = matchupFacts(saved(), [], board(monday))
  assert.match(facts.text, /I lead by 2\.0/)
  assert.match(facts.text, /Only winning this matchup matters/)
  assert.match(facts.text, /Opponent none/)
  assert.match(facts.text, /negative points: Lions D\/ST/)
  assert.equal(facts.allowed(empty), true)
  assert.equal(matchupFacts(saved({ mine: 88 }), [], board(monday)).allowed(empty), false, 'trailing')
  assert.equal(matchupFacts(saved({ mine: 90 }), [], board(monday)).allowed(empty), false, 'tied')
  assert.equal(matchupFacts(saved({ period: 10 }), [], board(monday, 10)).allowed(empty), false, 'regular season')
  assert.equal(matchupFacts(saved({ tier: 'LOSERS_CONSOLATION_LADDER' }), [], board(monday)).allowed(empty), false, 'consolation')
  assert.equal(matchupFacts(saved({ tier: null }), [], board(monday)).allowed(empty), false, 'bracket unknown')
  assert.equal(matchupFacts(saved(), [], board({ ...monday, ATL: 'in' })).allowed(empty), false, 'opponent still playing')
  assert.equal(matchupFacts(saved(), [], board({ ...monday, DET: 'in' })).actionable, false, 'already locked')
  assert.equal(matchupFacts(saved(), [], board(monday, 15)).actionable, false, 'wrong week scoreboard')
})

test('real defense: finds pickups that matter to the opponent and rejects ones that are gone or locked', () => {
  const facts = matchupFacts(saved({ mine: 0, theirs: 0 }), [], board(sunday))
  assert.match(facts.text, /Spencer Rattler \(QB, 21\.0\) would start for the opponent over Kirk Cousins/)
  assert.match(facts.text, /Antonio Williams \(WR, 14\.0\) would start for the opponent over Shaky Receiver/)
  const add = player => ({ type: 'add', player, title: '', why: '' })
  assert.equal(facts.allowed(add('Antonio Williams')), true)
  assert.equal(facts.allowed(add('Locked Guy')), false)
  assert.equal(facts.allowed(add('Made Up Player')), false)
  const gone = saved({ mine: 0, theirs: 0 })
  gone.league_data.freeAgents = gone.league_data.freeAgents.filter(item => item.player !== 'Antonio Williams')
  const after = matchupFacts(gone, [], board(sunday))
  assert.equal(after.allowed(add('Antonio Williams')), false)
  assert.notEqual(after.signature, facts.signature, 'a waiver change makes Shiva think again')
})

test('live scores alone do not trigger another AI call', () => {
  const live = { ...sunday, BUF: 'in' }
  assert.equal(matchupFacts(saved({ mine: 10 }), [], board(live)).signature, matchupFacts(saved({ mine: 31 }), [], board(live)).signature)
})

test('nothing is claimed without a team, a matchup or confirmed playoff settings', () => {
  assert.equal(matchupFacts({ ...saved(), team_id: null }, [], board(sunday)), null)
  const noMatchup = saved(); noMatchup.league_data.matchups = []
  assert.equal(matchupFacts(noMatchup, [], board(sunday)), null)
  const unknown = saved(); delete unknown.league_data.league.playoffStart
  assert.equal(matchupStage(unknown.league_data, 16, 'WINNERS_BRACKET').elimination, false)
})

test('Ask Shiva now sees the opponent and the stage', () => {
  const context = lineupContext([saved()], [], 16)
  assert.match(context, /Opponent: Theirs/)
  assert.match(context, /Kirk Cousins/)
  assert.match(context, /WINNERS BRACKET/)
  assert.match(context, /Antonio Williams/)
})

test('the free checks find both plays without any AI, and stay quiet otherwise', () => {
  const lead = matchupFacts(saved(), [], board(monday)).freeMoves()
  assert.deepEqual(lead.map(move => move.type), ['leave_empty'])
  assert.match(lead[0].why, /up 2\.0/)
  const block = matchupFacts(saved({ mine: 0, theirs: 0 }), [], board(sunday)).freeMoves()
  assert.deepEqual(block.map(move => move.player), ['Spencer Rattler', 'Antonio Williams'])
  assert.match(block[1].why, /Shaky Receiver is questionable/)
  assert.deepEqual(matchupFacts(saved({ mine: 0, theirs: 0, period: 10 }), [], board(sunday, 10)).freeMoves(), [], 'regular season')
  const deep = saved({ mine: 0, theirs: 0 })
  deep.league_data.roster.push(row(2, 'Good Backup', 'BE', 'WR', 'ATL', 13))
  assert.deepEqual(matchupFacts(deep, [], board(sunday)).freeMoves().map(move => move.player), ['Spencer Rattler'], 'they already have a good backup')
  const more = saved()
  more.league_data.roster.find(item => item.player === 'Star Receiver').proTeam = 'DET'
  assert.deepEqual(matchupFacts(more, [], board(monday)).freeMoves(), [], 'another starter still to play')
})
