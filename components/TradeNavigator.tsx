'use client'

import { useState } from 'react'
import FootballPortrait from './FootballPortrait'
import { espnTeam } from '../lib/espnPlayers'
import { selectedLeagueTeamId } from '../lib/league-client'
import { PlayerDetailOverlay } from './PlayerMedia'
import type { LeagueState, Player } from '../lib/types'

const views = ['Analyzer', 'Value Charts', 'Partner Finder'] as const
const positions = ['QB', 'RB', 'WR', 'TE', 'K', 'DST']
const show = (points: number | null | undefined) => points == null ? '—' : points.toFixed(1)
const nameKey = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, '')
type TradePlayer = Player & { ownerId?: string; owner?: string; managers?: string[] }
type Side = 'give' | 'get'

export default function TradeNavigator({ league, teamId, players, playerError, open, showLeaguePicker }: {
  league: LeagueState | null
  teamId: string | number | null
  players: Player[]
  playerError: string
  open: (target: string, prompt?: string) => void
  showLeaguePicker: boolean
}) {
  const [view, setView] = useState<typeof views[number]>('Analyzer')
  const [mode, setMode] = useState<'player' | 'team'>('team')
  const [side, setSide] = useState<Side>('give')
  const [partnerId, setPartnerId] = useState('')
  const [query, setQuery] = useState('')
  const [position, setPosition] = useState('')
  const [nfl, setNfl] = useState('')
  const [manager, setManager] = useState('')
  const [owner, setOwner] = useState('')
  const [period, setMetric] = useState<'remainingPoints' | 'projectedPoints' | null>(null)
  const metric = period ?? (players.some(player => player.remainingPoints != null) ? 'remainingPoints' : 'projectedPoints')
  const [sort, setSort] = useState('points')
  const [give, setGive] = useState<string[]>([])
  const [get, setGet] = useState<string[]>([])
  const [analysis, setAnalysis] = useState(false)
  const [want, setWant] = useState('')
  const [offerPosition, setOfferPosition] = useState('')
  const [offer, setOffer] = useState('')
  const [limit, setLimit] = useState(35)
  const [detail, setDetail] = useState<TradePlayer | null>(null)

  const teams = league?.teams || []
  const selectedTeamId = selectedLeagueTeamId(league, teamId)
  const mine = selectedTeamId == null ? undefined : teams.find(team => String(team.id) === String(selectedTeamId))
  if (league && !mine) return <section className="shiva-surface">
    <h2>Choose your team</h2>
    <p className="shiva-note">Choose your team in Leagues to analyze trades with your roster and find trade partners.</p>
    <button type="button" className="shiva-primary" onClick={() => open('League')}>Choose your team</button>
  </section>
  const others = teams.filter(team => String(team.id) !== String(teamId))
  const partner = others.find(team => String(team.id) === partnerId) ?? others[0]
  const week = league?.league.scoringPeriod
  const roster = league?.roster || []
  const liveByName = new Map(players.map(player => [nameKey(player.name), player]))
  const liveById = new Map(players.map(player => [player.espnId || player.id, player]))
  const toTradePlayer = (player: Player, row?: typeof roster[number]): TradePlayer => {
    const ownerTeam = row && teams.find(team => String(team.id) === String(row.teamId))
    return {
      ...player,
      pos: ['D/ST', 'DEF'].includes(player.pos) ? 'DST' : player.pos,
      ownerId: row ? String(row.teamId) : undefined,
      owner: ownerTeam?.name,
      managers: ownerTeam?.owners,
      projectedPoints: league?.league.provider === 'espn' && row?.projectedPoints != null
        ? row.projectedPoints : player.projectedPoints,
    }
  }
  const rosterPlayers = roster.map(row => {
    const live = league?.league.provider === 'espn' ? liveById.get(row.playerId) : liveByName.get(nameKey(row.player))
    return toTradePlayer({
      id: row.playerId, name: row.player, team: row.proTeam || espnTeam(row.proTeamId), pos: row.position || row.slot,
      bye: null, posRank: null, adp: null, consensusAdp: null, rank: 0, injuryStatus: row.injuryStatus,
      ...(live ?? {}), projectedPoints: row.projectedPoints ?? live?.projectedPoints,
    }, row)
  })
  const rosterKeys = new Set(roster.map(row => league?.league.provider === 'espn' ? row.playerId : nameKey(row.player)))
  const pool = [...rosterPlayers, ...players.filter(player => !rosterKeys.has(
    league?.league.provider === 'espn' ? player.espnId || player.id : nameKey(player.name),
  )).map(player => toTradePlayer(player))]
  const byId = new Map(pool.map(player => [player.id, player]))
  const selectedGive = give.map(id => byId.get(id)).filter((player): player is TradePlayer => Boolean(player))
  const selectedGet = get.map(id => byId.get(id)).filter((player): player is TradePlayer => Boolean(player))
  const total = (selected: TradePlayer[]) => selected.length && selected.every(player => player[metric] != null)
    ? selected.reduce((sum, player) => sum + (player[metric] ?? 0), 0) : null
  const giveTotal = total(selectedGive)
  const getTotal = total(selectedGet)
  const delta = giveTotal == null || getTotal == null ? null : getTotal - giveTotal

  function chooseView(next: typeof views[number]) {
    setView(next)
    window.scrollTo(0, 0)
    resetFilters()
  }

  function resetFilters() {
    setSort('points')
    setQuery('')
    setPosition('')
    setNfl('')
    setManager('')
    setOwner('')
    setLimit(35)
  }

  function togglePlayer(player: TradePlayer, direction: Side) {
    const update = direction === 'give' ? setGive : setGet
    const opposite = direction === 'give' ? setGet : setGive
    update(ids => ids.includes(player.id) ? ids.filter(id => id !== player.id) : [...ids, player.id])
    opposite(ids => ids.filter(id => id !== player.id))
    setAnalysis(false)
  }

  const browsingRoster = view === 'Analyzer' && mode === 'team' && !!mine
  const search = nameKey(query)
  const sortName = (player: TradePlayer) => {
    if (sort === 'manager') return player.managers?.join(', ') || '\uffff'
    if (sort === 'owner') return player.owner || '\uffff'
    if (sort === 'pos') return player.pos
    if (sort === 'name') return player.name
    return ''
  }
  const visible = pool.filter(player => {
    if (browsingRoster) {
      const id = side === 'give' ? mine?.id : partner?.id
      if (id == null || player.ownerId !== String(id)) return false
    }
    if (search && ![player.name, player.team, player.owner, ...(player.managers ?? [])]
      .some(field => field && nameKey(field).includes(search))) return false
    return (!position || player.pos === position) && (!nfl || player.team === nfl)
      && (!manager || player.managers?.includes(manager)) && (!owner || player.ownerId === owner)
  }).sort((a, b) => sortName(a).localeCompare(sortName(b)) || (b[metric] ?? -Infinity) - (a[metric] ?? -Infinity) || a.name.localeCompare(b.name))

  const chartTiers = new Map<number, TradePlayer[]>()
  const chartOrder = [...pool].filter(player => player[metric] != null)
    .sort((a, b) => (b[metric] ?? 0) - (a[metric] ?? 0) || a.name.localeCompare(b.name))
  const ranks = new Map<string, number>()
  const tierByPlayer = new Map(chartOrder.map((player) => {
    const rank = (ranks.get(player.pos) ?? 0) + 1
    ranks.set(player.pos, rank)
    const size = Math.max(3, Math.ceil((teams.length || 12) / 2))
    return [player.id, Math.min(5, Math.ceil(rank / size))]
  }))
  for (const player of visible.slice(0, limit)) {
    const tier = tierByPlayer.get(player.id) ?? 6
    chartTiers.set(tier, [...(chartTiers.get(tier) || []), player])
  }

  const outgoing = offer ? byId.get(offer) : undefined
  const offers = rosterPlayers.filter(player => player.ownerId === String(mine?.id)
    && (!offerPosition || player.pos === offerPosition))
  const sendPos = offerPosition || outgoing?.pos
  const partners = others.map(team => {
    const squad = rosterPlayers.filter(player => player.ownerId === String(team.id))
    const targets = squad.filter(player => player.pos === want && player[metric] != null)
      .sort((a, b) => (b[metric] ?? 0) - (a[metric] ?? 0))
    const starters = Math.max(1, league?.league.rosterSlots.filter(slot => slot === want).length ?? 1)
    const depth = Math.max(0, targets.length - starters)
    const returnPlayer = targets[depth ? starters : 0]
    const theirOptions = squad.filter(player => player.pos === sendPos && player[metric] != null)
      .sort((a, b) => (b[metric] ?? 0) - (a[metric] ?? 0))
    const upgrade = outgoing?.[metric] != null
      ? outgoing[metric] - (theirOptions[Math.max(0, (league?.league.rosterSlots.filter(slot => slot === sendPos).length || 1) - 1)]?.[metric] ?? 0)
      : null
    return { team, depth, returnPlayer, upgrade }
  }).filter(item => item.returnPlayer).sort((a, b) => b.depth - a.depth
    || (b.upgrade ?? 0) - (a.upgrade ?? 0)
    || (b.returnPlayer?.[metric] ?? 0) - (a.returnPlayer?.[metric] ?? 0))

  const playerRow = (player: TradePlayer, pick?: Side) => {
    const chosen = (pick === 'give' ? give : get).includes(player.id)
    return <div className="trade-player-row" key={player.id}>
      <button type="button" className="trade-player-info" onClick={() => setDetail(player)}>
        <FootballPortrait id={player.espnId || player.id} name={player.name} team={player.team} pos={player.pos}
          provider={league?.league.provider === 'sleeper' && !player.espnId && !liveByName.has(nameKey(player.name)) ? 'sleeper' : 'espn'} />
        <span><strong>{player.name}</strong><small>{[player.pos, player.team, !browsingRoster && player.owner, !browsingRoster && (sort === 'manager' || manager) && player.managers?.join(', ')].filter(Boolean).join(' · ')}</small></span>
      </button>
      <strong className="trade-points">{show(player[metric])}</strong>
      {pick && <button type="button" className="shiva-pick" aria-pressed={chosen}
        aria-label={`${chosen ? 'Remove' : 'Add'} ${player.name} ${pick === 'give' ? 'to send' : 'to receive'}`}
        onClick={() => togglePlayer(player, pick)}>{chosen ? '✓' : '+'}</button>}
    </div>
  }

  return <div className="trade-navigator">
    <nav className="shiva-segments" aria-label="Trade views">
      {views.map(item => <button key={item} aria-pressed={item === view} onClick={() => chooseView(item)}>{item}</button>)}
    </nav>
    {!showLeaguePicker && <p className="shiva-note">Connect a league to use its rosters and find trade partners. <button className="shiva-link" onClick={() => open('League')}>My Leagues</button></p>}
    {playerError && <p className="shiva-note" role="status">{playerError}</p>}
    <div className="trade-controls">
      {view === 'Analyzer' && mine && <label>Player pool
        <select value={mode} onChange={event => {
          if (event.target.value === 'team') { setGive([]); setGet([]); setAnalysis(false) }
          setMode(event.target.value as typeof mode)
          resetFilters()
        }}>
          <option value="team">Team view</option>
          <option value="player">Player view</option>
        </select>
      </label>}
    <label className="trade-metric">Projection
      <select value={metric} onChange={event => { setMetric(event.target.value as typeof metric); setAnalysis(false) }}>
        <option value="remainingPoints">Rest of season</option><option value="projectedPoints">{week ? `Week ${week}` : 'Current week'}</option>
      </select>
    </label>
    </div>
    {view === 'Analyzer' && <>
      <div className="trade-offer shiva-surface">
        {mine && mode === 'team' && <label className="trade-partner">Trade partner
          <select value={partner?.id ?? ''} onChange={event => { setPartnerId(event.target.value); setGet([]); setAnalysis(false); resetFilters() }}>
            {others.map(team => <option key={team.id} value={team.id}>{[team.name, team.owners.join(', ')].filter(Boolean).join(' · ')}</option>)}
          </select>
        </label>}
        <div className="trade-sides">
          {([['give', 'You send', selectedGive, giveTotal], ['get', 'You receive', selectedGet, getTotal]] as const).map(([direction, title, list, points]) =>
            <section key={direction} className={side === direction ? 'selected' : ''}>
              <button type="button" aria-pressed={side === direction} onClick={() => { setSide(direction); resetFilters() }}><b>{title}</b><strong>{show(points)}</strong></button>
              {list.length ? list.map(player => <button type="button" className="trade-remove" key={player.id} onClick={() => togglePlayer(player, direction)} aria-label={`Remove ${player.name}`}>{player.name} <span aria-hidden="true">×</span></button>)
                : null}
            </section>)}
        </div>
        {(selectedGive.length > 0 || selectedGet.length > 0) && <div className="trade-offer-head">
          <button className="shiva-link" onClick={() => { setGive([]); setGet([]); setAnalysis(false) }}>Clear</button>
          <button className="shiva-primary" disabled={!selectedGive.length || !selectedGet.length} onClick={() => setAnalysis(true)}>View Analysis</button>
        </div>}
        {analysis && <p role="status" className="trade-result">{delta == null ? 'Some players are missing projections for this period.' :
          `${delta >= 0 ? '+' : '−'}${Math.abs(delta).toFixed(1)} projected points for your team.`}</p>}
        {analysis && <button className="shiva-link" onClick={() => open('Ask Shiva',
          `Should I trade ${selectedGive.map(player => player.name).join(', ')} for ${selectedGet.map(player => player.name).join(', ')}${mine ? ' on ' + mine.name : ''}? Compare roster fit and ${metric === 'remainingPoints' ? 'rest-of-season' : week ? 'Week ' + week : 'weekly'} value.`
        )}>Ask Shiva about this trade →</button>}
      </div>
    </>}
    {view !== 'Partner Finder' && <section className="shiva-surface trade-browser">
      <div className="trade-offer-head">
        <h2>{view === 'Value Charts' ? 'Player tiers' : browsingRoster
          ? side === 'give' ? mine?.name : partner?.name
          : side === 'give' ? 'Players to send' : 'Players to receive'}</h2>
        {(query || position || nfl || manager || owner || sort !== 'points') && <button className="shiva-link" onClick={resetFilters}>Reset</button>}
      </div>
      {view === 'Value Charts' && <p className="shiva-note">Tiers rank players within their position by projected points.</p>}
      <label className="shiva-search"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="10" cy="10" r="7" /><path d="m15 15 6 6" /></svg><input type="search" aria-label="Search trade players" placeholder={browsingRoster ? 'Search this roster' : 'Player, team or manager'} value={query} onChange={event => { setQuery(event.target.value); setLimit(35) }} /></label>
      <div className="trade-filters">
        <select aria-label="Position" value={position} onChange={event => setPosition(event.target.value)}>
          <option value="">All positions</option>{positions.map(item => <option key={item}>{item}</option>)}
        </select>
        <select aria-label="NFL team" value={nfl} onChange={event => setNfl(event.target.value)}>
          <option value="">All NFL teams</option>{[...new Set(pool.map(player => player.team).filter(Boolean))].sort().map(item => <option key={item}>{item}</option>)}
        </select>
        {!browsingRoster && teams.length > 0 && <select aria-label="Fantasy team" value={owner} onChange={event => setOwner(event.target.value)}>
          <option value="">All fantasy teams</option>{teams.map(team => <option key={team.id} value={team.id}>{team.name}</option>)}
        </select>}
        {!browsingRoster && teams.some(team => team.owners.length) && <select aria-label="Manager" value={manager} onChange={event => setManager(event.target.value)}>
          <option value="">All managers</option>{[...new Set(teams.flatMap(team => team.owners))].sort().map(item => <option key={item}>{item}</option>)}
        </select>}
      </div>
      <div className="trade-order">
        <span>{visible.length} {visible.length === 1 ? 'player' : 'players'}</span>
        <label>Sort by <select value={sort} onChange={event => { setSort(event.target.value); setLimit(35) }}>
          <option value="points">Projection</option><option value="name">Player</option><option value="pos">Position</option>
          {!browsingRoster && teams.length > 0 && <option value="owner">Fantasy team</option>}
          {!browsingRoster && teams.some(team => team.owners.length) && <option value="manager">Manager</option>}
        </select></label>
      </div>
      {visible.length === 0 && <p className="shiva-note">{pool.length ? 'No players match these filters.' : 'Waiting for ESPN players.'}</p>}
      {view === 'Value Charts'
        ? [...chartTiers].sort(([a], [b]) => a - b).map(([tier, list]) => <div key={tier}><h3 className="trade-tier">{tier === 6 ? 'Projection unavailable' : `Tier ${tier}`}</h3>{list.map(player => playerRow(player))}</div>)
        : visible.slice(0, limit).map(player => playerRow(player, side))}
      {visible.length > limit && <button className="shiva-link trade-more" onClick={() => setLimit(count => count + 35)}>Show more players</button>}
    </section>}
    {view === 'Partner Finder' && <section className="shiva-surface trade-browser">
      <div className="trade-filters">
        <label>Need<select aria-label="Position you want" value={want} onChange={event => setWant(event.target.value)}><option value="">Position</option>{positions.map(item => <option key={item}>{item}</option>)}</select></label>
        <label>Offer<select aria-label="Position you can offer" value={offerPosition} onChange={event => { setOfferPosition(event.target.value); setOffer('') }}><option value="">Any position</option>{positions.map(item => <option key={item}>{item}</option>)}</select></label>
        <label>Your player<select aria-label="Player you can offer" value={offer} onChange={event => setOffer(event.target.value)}><option value="">Optional</option>{offers.map(player => <option key={player.id} value={player.id}>{player.name}</option>)}</select></label>
      </div>
      {!mine || !want || !partners.length ? <p className="shiva-note">{!mine ? 'Connect a league and choose your team to see trade partners.' : !want ? 'Choose the position you need to see which teams have depth.' : 'No opponents have an available projection for that position.'}</p> :
        partners.slice(0, 8).map(({ team, depth, returnPlayer, upgrade }) => <div className="trade-fit" key={team.id}>
          <div><strong>{team.name}</strong><small>{team.owners.join(', ') || 'League team'} · {depth} beyond starting {want} spots</small>
            <small>Target {returnPlayer?.name} · {show(returnPlayer?.[metric])} pts{upgrade != null ? ` · ${upgrade > 0 ? '+' : ''}${show(upgrade)} for their ${sendPos}` : ''}</small></div>
          <button className="shiva-link" onClick={() => { if (!returnPlayer) return; setPartnerId(String(team.id)); setMode('team'); setGive(outgoing ? [outgoing.id] : []); setGet([returnPlayer.id]); setAnalysis(false); setSide('get'); chooseView('Analyzer') }}>Build offer</button>
        </div>)}
    </section>}
    <details className="shiva-surface trade-advice">
      <summary>Fantasy advice</summary>
      <button className="shiva-link" onClick={() => open('Waivers')}>Waiver Wire Pickups</button>
      <button className="shiva-link" onClick={() => chooseView('Partner Finder')}>Trade Targets</button>
      <button className="shiva-link" onClick={() => open('Scores')}>Shiva Bits · Fantasy News</button>
      <button className="shiva-link" onClick={() => open('Ask Shiva')}>Ask Shiva</button>
    </details>
    {detail && <PlayerDetailOverlay player={detail} season={league?.league.season} week={week} opponentRanks={league?.opponentRanks} onClose={() => setDetail(null)} />}
  </div>
}
