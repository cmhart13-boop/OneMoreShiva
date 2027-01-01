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

const { buildSignals } = require('../../lib/live-signals.ts')
const pro = (id, name, team, pos, projectedPoints, percentOwned, injuryStatus = 'ACTIVE', percentStarted = 50) => ({ id, name, team, pos, projectedPoints, percentOwned, percentStarted, injuryStatus, rosterChange: 0 })
const log = (...pairs) => pairs.map(([scored, projected], index) => ({ week: 12 + index, scored, projected }))

test('a hot player beats a bigger name with a higher projection, and the opponent bench counts', () => {
  const data = saved({ mine: 0, theirs: 0 })
  data.league_data.roster = data.league_data.roster.filter(item => item.player !== 'Shaky Receiver')
  data.league_data.roster.push(row(2, 'Big Name', 'WR', 'WR', 'ATL', 13))
  data.league_data.freeAgents = [free('Breakout Kid', 'WR', 11, 18)]
  const form = { bigname: log([6, 12], [8, 11], [12, 11], [2, 10]), breakoutkid: log([31, 7], [18, 10], [21, 12], [27, 13]) }
  const facts = matchupFacts(data, [], board(sunday), buildSignals(16, [], form))
  assert.match(facts.text, /Breakout Kid .* would start for the opponent over Big Name/)
  assert.deepEqual(facts.freeMoves().map(move => move.player), ['Breakout Kid'])
  assert.deepEqual(matchupFacts(data, [], board(sunday)).freeMoves(), [], 'projection alone would miss it')
  data.league_data.roster.push(row(2, 'Bench Stud', 'BE', 'WR', 'ATL', 24))
  assert.deepEqual(matchupFacts(data, [], board(sunday), buildSignals(16, [], form)).freeMoves(), [], 'he would never have played him')
})

test('a flex spot counts, so a stacked team still cares about a receiver it can flex', () => {
  const { lineupGain } = require('../../lib/best-lineup.ts')
  const team = [{ name: 'RB1', pos: 'RB', value: 20 }, { name: 'RB2', pos: 'RB', value: 9 }, { name: 'WR1', pos: 'WR', value: 15 }]
  const result = lineupGain(['FLEX', 'RB', 'WR'], team, { name: 'New', pos: 'WR', value: 14 })
  assert.equal(result.gain, 5)
  assert.equal(result.replaced.name, 'RB2')
  assert.equal(lineupGain(['RB', 'WR'], team, { name: 'New', pos: 'WR', value: 14 }), null)
})

test('the backup is flagged the moment the starter goes down, but not for an old injury', () => {
  const players = [pro('1', 'Star Back', 'NO', 'RB', 0, 99, 'DOUBTFUL'), pro('2', 'Next Man', 'NO', 'RB', 16, 50)]
  const data = saved({ mine: 0, theirs: 0, period: 10 })
  data.league_data.freeAgents = [free('Next Man', 'RB', 16, 18)]
  const recent = buildSignals(16, players, { starback: log([20, 18], [18, 18], [22, 19], [15, 19]), nextman: log([3, 5], [2, 5]) })
  assert.equal(recent.outlook('Next Man', 16), 16, 'old backup box scores do not drag him down')
  const move = matchupFacts(data, [], board(sunday, 10), recent).freeMoves()[0]
  assert.equal(move.title, 'Grab Next Man now')
  assert.match(move.why, /Star Back is doubtful/)
  const old = buildSignals(16, players, { starback: [{ week: 4, scored: 20, projected: 18 }, { week: 5, scored: 20, projected: 18 }] })
  assert.equal(old.opening('Next Man'), null)
})
