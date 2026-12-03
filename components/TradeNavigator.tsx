'use client'

import { useState } from 'react'
import { PlayerAvatar, PlayerDetailOverlay } from './PlayerMedia'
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
  open: (target: string) => void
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
  const [metric, setMetric] = useState<'remainingPoints' | 'projectedPoints'>('remainingPoints')
  const [give, setGive] = useState<string[]>([])
  const [get, setGet] = useState<string[]>([])
  const [analysis, setAnalysis] = useState(false)
  const [want, setWant] = useState('')
  const [offerPosition, setOfferPosition] = useState('')
  const [offer, setOffer] = useState('')
  const [limit, setLimit] = useState(35)
  const [detail, setDetail] = useState<TradePlayer | null>(null)

  const teams = league?.teams || []
  const mine = teams.find(team => String(team.id) === String(teamId))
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
      id: row.playerId, name: row.player, team: row.proTeam || '', pos: row.position || row.slot,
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
    resetFilters()
  }

  function resetFilters() {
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

  const visible = pool.filter(player => {
    if (view === 'Analyzer' && mode === 'team' && mine) {
      const id = side === 'give' ? mine?.id : partner?.id
      if (id == null || player.ownerId !== String(id)) return false
    }
    if (query.trim() && !nameKey(player.name).includes(nameKey(query))) return false
    return (!position || player.pos === position) && (!nfl || player.team === nfl)
      && (!manager || player.managers?.includes(manager)) && (!owner || player.ownerId === owner)
  }).sort((a, b) => (b[metric] ?? -Infinity) - (a[metric] ?? -Infinity) || a.name.localeCompare(b.name))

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
        <PlayerAvatar playerId={player.espnId || player.id} name={player.name} />
        <span><strong>{player.name}</strong><small>{[player.pos, player.team, player.owner].filter(Boolean).join(' · ')}</small></span>
      </button>
      <strong className="trade-points">{show(player[metric])}</strong>
      {pick && <button type="button" className="shiva-pick" aria-pressed={chosen}
        aria-label={`${chosen ? 'Remove' : 'Add'} ${player.name} ${pick === 'give' ? 'to send' : 'to receive'}`}
        onClick={() => togglePlayer(player, pick)}>{chosen ? '✓' : '+'}</button>}
    </div>
  }

  return <div className="trade-navigator">
    <h1>Trade Navigator</h1>
    <nav className="shiva-segments" aria-label="Trade views">
      {views.map(item => <button key={item} aria-pressed={item === view} onClick={() => chooseView(item)}>{item}</button>)}
    </nav>
    {!showLeaguePicker && <p className="shiva-note">Connect a league to use its rosters and find trade partners. <button className="shiva-link" onClick={() => open('League')}>My Leagues</button></p>}
    {playerError && <p className="shiva-note" role="status">{playerError}</p>}
    <label className="trade-metric">Compare by
      <select value={metric} onChange={event => { setMetric(event.target.value as typeof metric); setAnalysis(false) }}>
        <option value="remainingPoints">Rest of season</option><option value="projectedPoints">{week ? `Week ${week}` : 'Current week'}</option>
      </select>
    </label>
    {view === 'Analyzer' && <>
      <div className="trade-offer shiva-surface">
        <div className="trade-offer-head"><h2>Build an offer</h2>
          <button className="shiva-link" onClick={() => { setGive([]); setGet([]); setAnalysis(false) }}>Clear</button>
        </div>
        <div className="trade-mode" aria-label="Trade mode">
          <button aria-pressed={mode === 'team'} disabled={!mine} onClick={() => { setMode('team'); setGive([]); setGet([]); setAnalysis(false); resetFilters() }}>Team view</button>
          <button aria-pressed={mode === 'player' || !mine} onClick={() => { setMode('player'); resetFilters() }}>Player view</button>
        </div>
        {mine && mode === 'team' && <label className="trade-partner">Trade partner
          <select value={partner?.id ?? ''} onChange={event => { setPartnerId(event.target.value); setGet([]); setAnalysis(false) }}>
            {others.map(team => <option key={team.id} value={team.id}>{team.name}</option>)}
          </select>
        </label>}
        <div className="trade-sides">
          {([['give', 'You send', selectedGive, giveTotal], ['get', 'You receive', selectedGet, getTotal]] as const).map(([direction, title, list, points]) =>
            <section key={direction} className={side === direction ? 'selected' : ''}>
              <button type="button" aria-pressed={side === direction} onClick={() => { setSide(direction); resetFilters() }}><b>{title}</b><strong>{show(points)}</strong></button>
              {list.length ? list.map(player => <button type="button" className="trade-remove" key={player.id} onClick={() => togglePlayer(player, direction)} aria-label={`Remove ${player.name}`}>{player.name} <span aria-hidden="true">×</span></button>)
                : <small>Choose players below</small>}
            </section>)}
        </div>
        <button className="shiva-primary" disabled={!selectedGive.length || !selectedGet.length} onClick={() => setAnalysis(true)}>View Analysis</button>
        {analysis && <p role="status" className="trade-result">{delta == null ? 'Some players are missing projections for this period.' :
          `${delta >= 0 ? '+' : '−'}${Math.abs(delta).toFixed(1)} projected points to your side based on the players selected.`}</p>}
      </div>
    </>}
    {view !== 'Partner Finder' && <section className="shiva-surface trade-browser">
      <h2>{view === 'Value Charts' ? 'Player tiers' : side === 'give' ? 'Add players to send' : 'Add players to receive'}</h2>
      {view === 'Value Charts' && <p className="shiva-note">Tiers rank players within their position by projected points.</p>}
      <label className="shiva-search"><span aria-hidden="true">⌕</span><input type="search" aria-label="Search trade players" placeholder="Search players" value={query} onChange={event => { setQuery(event.target.value); setLimit(35) }} /></label>
      <div className="trade-filters">
        <select aria-label="Position" value={position} onChange={event => setPosition(event.target.value)}>
          <option value="">All positions</option>{positions.map(item => <option key={item}>{item}</option>)}
        </select>
        <select aria-label="NFL team" value={nfl} onChange={event => setNfl(event.target.value)}>
          <option value="">All NFL teams</option>{[...new Set(pool.map(player => player.team).filter(Boolean))].sort().map(item => <option key={item}>{item}</option>)}
        </select>
        {teams.length > 0 && <select aria-label="Fantasy team" value={owner} onChange={event => setOwner(event.target.value)}>
          <option value="">All fantasy teams</option>{teams.map(team => <option key={team.id} value={team.id}>{team.name}</option>)}
        </select>}
        {teams.some(team => team.owners.length) && <select aria-label="Manager" value={manager} onChange={event => setManager(event.target.value)}>
          <option value="">All managers</option>{[...new Set(teams.flatMap(team => team.owners))].sort().map(item => <option key={item}>{item}</option>)}
        </select>}
      </div>
      {visible.length === 0 && <p className="shiva-note">{pool.length ? 'No players match these filters.' : 'Waiting for ESPN players.'}</p>}
      {view === 'Value Charts'
        ? [...chartTiers].sort(([a], [b]) => a - b).map(([tier, list]) => <div key={tier}><h3 className="trade-tier">{tier === 6 ? 'Projection unavailable' : `Tier ${tier}`}</h3>{list.map(player => playerRow(player))}</div>)
        : visible.slice(0, limit).map(player => playerRow(player, side))}
      {visible.length > limit && <button className="shiva-link trade-more" onClick={() => setLimit(count => count + 35)}>Show more players</button>}
    </section>}
    {view === 'Partner Finder' && <section className="shiva-surface trade-browser">
      <h2>Find a trade partner</h2>
      <div className="trade-filters">
        <label>Position you want<select value={want} onChange={event => setWant(event.target.value)}><option value="">Choose position</option>{positions.map(item => <option key={item}>{item}</option>)}</select></label>
        <label>Position you can offer<select value={offerPosition} onChange={event => { setOfferPosition(event.target.value); setOffer('') }}><option value="">Any position</option>{positions.map(item => <option key={item}>{item}</option>)}</select></label>
        <label>Player you can offer<select value={offer} onChange={event => setOffer(event.target.value)}><option value="">Optional</option>{offers.map(player => <option key={player.id} value={player.id}>{player.name}</option>)}</select></label>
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
    {detail && <PlayerDetailOverlay player={detail} onClose={() => setDetail(null)} />}
  </div>
}
