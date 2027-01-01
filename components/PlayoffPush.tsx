'use client'

import { useEffect, useState } from 'react'
import { readWeatherSlate, nflAbbreviation, weatherLabels, weatherOutlook, type GameWeather, type WeatherSlate } from '../lib/game-weather'
import FootballPortrait from './FootballPortrait'
import StartSit from './StartSit'
import WeatherSymbols from './WeatherSymbols'
import { espnTeam } from '../lib/espnPlayers'
import { analyzeLineup, eligible } from '../lib/lineup-assist'
import type { LeagueRosterRow, LeagueState } from '../lib/types'

const previewTabs=['Injuries','Weather','Start/Sit'] as const
function timeAt(time: string, timeZone?: string) {
  if (!Number.isFinite(Date.parse(time))) return 'Time pending'
  return new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone, timeZoneName: 'short' })
    .format(new Date(time))
}

function kickoffAt(game: GameWeather) {
  if (!Number.isFinite(Date.parse(game.kickoff))) return 'Kickoff pending'
  return new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
    timeZone: game.timeZone, timeZoneName: 'short' }).format(new Date(game.kickoff))
}

function kickoffConditions(game: GameWeather) {
  const kickoff = Date.parse(game.kickoff)
  const hour = game.hours.filter(item => {
    const start = Date.parse(item.time)
    return start <= kickoff && kickoff < start + 3_600_000
  }).sort((a, b) => Date.parse(b.time) - Date.parse(a.time))[0]
  if (!hour) return ''
  return [hour.rainChance != null && game.alerts.includes('rain') ? hour.rainChance+'% rain' : '',
    hour.wind != null && game.alerts.includes('wind') ? Math.round(hour.wind)+' mph wind' : '',
    hour.gust != null && hour.gust >= 25 ? Math.round(hour.gust)+' mph gusts' : '',
    hour.temperature != null ? Math.round(hour.temperature)+'°F' : ''].filter(Boolean).join(' · ')
}

function ForecastRow({ player, game, provider, onSelect, detail = false }: {
  player: LeagueRosterRow
  game: GameWeather
  provider?: LeagueState['league']['provider']
  onSelect: () => void
  detail?: boolean
}) {
  const team = proTeam(player)
  const slot = /^(BE|BN|BENCH)$/i.test(player.slot) ? 'Bench' : player.slot
  const role = [player.position || slot, team, player.position && slot !== player.position && slot].filter(Boolean).join(' · ')
  const conditions = kickoffConditions(game)
  const flags = game.alerts.map(k => weatherLabels[k]).join(', ')
  return <button type="button" className="iq-weather-player si-forecast-row"
    aria-label={`Forecast for ${player.player}: ${flags}. ${role}. ${game.name} at ${game.venue}. Kickoff ${kickoffAt(game)}. ${conditions || 'Kickoff conditions pending'}. ${weatherOutlook(game)}`}
    aria-controls={detail ? `forecast-${game.id}` : undefined} onClick={onSelect}>
    <FootballPortrait name={player.player} id={player.playerId} team={team} pos={player.position || slot} provider={provider}/>
    <span className="si-forecast-name">
      <b>{player.player}</b>
      <small>{role}{game.state === 'in' ? ' · In progress' : ''}</small>
    </span>
    <WeatherSymbols kinds={game.alerts}/>
    <span className="si-forecast-context">
      <small className="si-game-context">{game.name} · {game.venue}</small>
      <small>{game.state === 'in' ? 'Started' : 'Kickoff'} {kickoffAt(game)}</small>
      {conditions ? <small className="conditions">Kickoff forecast: {conditions}</small> : <small>Kickoff conditions pending</small>}
      <small className="si-weather-outlook">{weatherOutlook(game)}</small>
    </span>
  </button>
}

function GameForecast({ game, expanded }: { game: GameWeather; expanded: boolean }) {
  return <details className="push-forecast" id={`forecast-${game.id}`} open={expanded || undefined}>
    <summary>{game.name} · {game.venue}<WeatherSymbols kinds={game.alerts} /></summary>
    <p className="shiva-note">Kickoff {timeAt(game.kickoff, game.timeZone)}{game.source ? ` · ${game.source}` : ''}
      {game.issuedAt ? ` · Issued ${timeAt(game.issuedAt, game.timeZone)}` : ''}</p>
    <p className="shiva-note">{weatherOutlook(game)}</p>
    <div className="push-hourly"><table>
      <thead><tr><th>Local time</th><th>Temp</th><th>Rain</th><th>Snow</th><th>Wind / gust</th></tr></thead>
      <tbody>{game.hours.map(item => <tr key={item.time}>
        <td>{timeAt(item.time, game.timeZone)}</td>
        <td>{item.temperature == null ? '—' : `${Math.round(item.temperature)}°F`}</td>
        <td>{item.rainChance == null ? '—' : `${item.rainChance}%${item.rainChance >= 35 && item.rainChance < 40 ? ' possible' : ''}`}</td>
        <td>{item.snow ? 'Yes' : '—'}</td>
        <td>{item.wind == null ? '—' : `${Math.round(item.wind)} mph`}{item.gust == null ? '' : ` / ${Math.round(item.gust)}`}</td>
      </tr>)}</tbody>
    </table></div>
  </details>
}

function proTeam(player: LeagueRosterRow) {
  return nflAbbreviation(player.proTeam || espnTeam(player.proTeamId))
}

const invalidStatus = /^(OUT|INACTIVE|IR|SUSPENSION|SUSPENDED|DOUBTFUL|PUP)$/i

type InjuryDesignation = { label: string; severity: number; tone: 'out' | 'doubtful' | 'questionable' | 'other' }
function injuryDesignation(value: string): InjuryDesignation | null {
  const status = value.trim().toUpperCase().replace(/[\s_-]+/g, '')
  if (!status || ['ACTIVE', 'HEALTHY', 'NORMAL'].includes(status)) return null
  if (['QUESTIONABLE', 'Q'].includes(status)) return { label: 'Questionable', severity: 2, tone: 'questionable' }
  if (['DOUBTFUL', 'D'].includes(status)) return { label: 'Doubtful', severity: 1, tone: 'doubtful' }
  if (['OUT', 'O'].includes(status)) return { label: 'Out', severity: 0, tone: 'out' }
  if (['IR', 'INJUREDRESERVE', 'INJURYRESERVE'].includes(status)) return { label: 'IR', severity: 0, tone: 'out' }
  if (['PUP', 'PHYSICALLYUNABLETOPERFORM'].includes(status)) return { label: 'PUP', severity: 0, tone: 'out' }
  if (['NFI', 'NONFOOTBALLINJURY'].includes(status)) return { label: 'NFI', severity: 0, tone: 'out' }
  if (status === 'INACTIVE') return { label: 'Inactive', severity: 0, tone: 'out' }
  if (['SUSPENSION', 'SUSPENDED'].includes(status)) return { label: 'Suspended', severity: 0, tone: 'out' }
  // Keep unfamiliar provider designations visible without guessing their severity.
  return { label: value.trim().replace(/[_-]+/g, ' '), severity: 3, tone: 'other' }
}

function InjuryRow({ player, designation, provider }: {
  player: LeagueRosterRow
  designation: InjuryDesignation
  provider?: LeagueState['league']['provider']
}) {
  const team = proTeam(player)
  const slot = /^(BE|BN|BENCH)$/i.test(player.slot) ? 'Bench' : player.slot
  const role = [player.position || slot, team, player.position && slot !== player.position && slot].filter(Boolean).join(' · ')
  return <div className="si-injury-row">
    <FootballPortrait name={player.player} id={player.playerId} team={team} pos={player.position || slot} provider={provider}/>
    <span className="si-injury-name"><b>{player.player}</b><small>{role}</small></span>
    <span className={`si-injury-status si-injury-${designation.tone}`}>{designation.label}</span>
  </div>
}

export default function PlayoffPush({ league, teamId, showAll = false, initialGame, view = 'weather', syncError, scopeLabel, open }: {
  league?: LeagueState | null
  teamId?: string | number | null
  initialGame?: string
  showAll?: boolean
  view?: 'weather' | 'injuries'
  syncError?: string
  scopeLabel?: string
  open: (target: string) => void
}) {
  const season = league?.league.season
  const week = league?.league.scoringPeriod
  const title = week && week >= 13 && week <= 18 ? 'Playoff Push' : 'Weekly outlook'
  const teamName = league?.teams.find(team => String(team.id) === String(teamId))?.name
  const scope = scopeLabel || [league?.league.name, teamName].filter(Boolean).join(' · ')
  const [slate, setSlate] = useState<WeatherSlate | null>(null)
  const [failed, setFailed] = useState(false)
  const [lockTick, updateLocks] = useState(0)
  const [selectedGame, setSelectedGame] = useState<string | null>(initialGame??null)
  const [comparison, compare] = useState('')
  const [tab,setTab]=useState<typeof previewTabs[number]>('Injuries')
  useEffect(() => {
    if (!week || !season || week < 1 || week > 18) return
    const controller = new AbortController()
    setFailed(false)
    async function refresh() {
      try {
        const response = await fetch(`/api/game-weather?season=${season}&week=${week}`, { signal: controller.signal })
        if (!response.ok) throw new Error('Weather request failed')
        const data = readWeatherSlate(await response.json(), season!, week!)
        if (!controller.signal.aborted) {
          setSlate(data)
          setFailed(false)
        }
      } catch {
        if (!controller.signal.aborted) setFailed(true)
      }
    }
    const onFocus = () => { if (!document.hidden) void refresh() }
    void refresh()
    const timer = window.setInterval(onFocus, 5 * 60_000)
    document.addEventListener('visibilitychange', onFocus)
    return () => {
      controller.abort()
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onFocus)
    }
  }, [week, season])

  const current = slate && slate.season === season && slate.week === week ? slate : null
  const games = current?.games ?? []
  const byeTeams = current?.byeTeams ?? []
  // Lock suggestions at kickoff even if the next forecast refresh is minutes away.
  useEffect(() => {
    const now = Date.now()
    const next = Math.min(...(current?.games ?? []).map(g => Date.parse(g.kickoff)).filter(t => t > now))
    if (!Number.isFinite(next)) return
    const timer = window.setTimeout(() => updateLocks(n => n + 1), Math.min(next - now + 1, 2_147_483_647))
    return () => window.clearTimeout(timer)
  }, [current, lockTick])
  const teamGames = new Map(games.flatMap(game => game.teams.map(team => [team, game] as const)))
  const roster = league?.roster.filter(row => String(row.teamId) === String(teamId)) ?? []
  const injuries = roster.flatMap(player => {
    const designation = injuryDesignation(player.injuryStatus || '')
    return designation ? [{ player, designation }] : []
  }).sort((a, b) => {
    const starter = (row: LeagueRosterRow) => !/^(BE|BN|BENCH|IR|TAXI|RES)$/i.test(row.slot)
    return Number(starter(b.player)) - Number(starter(a.player))
      || a.designation.severity - b.designation.severity
      || (b.player.projectedPoints ?? 0) - (a.player.projectedPoints ?? 0)
      || a.player.player.localeCompare(b.player.player)
  })
  const injuryStatus = !league || teamId == null ? 'Connect a team to check injuries.'
    : !roster.length ? 'Roster unavailable.'
    : syncError ? 'Current injury updates unavailable.' : 'No injury designations for this roster.'
  const injuryRows = (preview: boolean) => <>
    {(preview ? injuries.slice(0, 3) : injuries).map(({ player, designation }) =>
      <InjuryRow key={player.playerId} player={player} designation={designation} provider={league?.league.provider}/>)}
    {!injuries.length && <p className="shiva-note" role="status">{injuryStatus}</p>}
    {syncError && roster.length > 0 && <p className="shiva-note" role="status">Refresh unavailable. Showing saved injury updates.</p>}
  </>
  const affected = roster.flatMap(player => {
    const game = teamGames.get(proTeam(player))
    return game?.status === 'forecast' && game.alerts.length ? [{ game, player }] : []
  })
  const ordered=affected.filter(({game})=>game.state!=='post').sort((a,b)=>{
    const starter=(row:LeagueRosterRow)=>!/^(BE|BN|BENCH|IR|TAXI|RES)$/i.test(row.slot) && !invalidStatus.test(row.injuryStatus)
    return Number(starter(b.player))-Number(starter(a.player)) || b.game.alerts.length-a.game.alerts.length
      || (b.player.projectedPoints??0)-(a.player.projectedPoints??0) || a.player.player.localeCompare(b.player.player)
  })
  const unresolved = roster.some(player => {
    const game = teamGames.get(proTeam(player))
    return !byeTeams.includes(proTeam(player)) && (!game || game.status === 'pending' || game.status === 'unavailable')
  })

  const inSeason=Boolean(league && week && week>=1 && week<=18)
  useEffect(()=>{
    if (!showAll || !initialGame || !current) return
    const frame=requestAnimationFrame(()=>document.getElementById(`forecast-${initialGame}`)?.scrollIntoView({block:'center'}))
    return ()=>cancelAnimationFrame(frame)
  },[initialGame,showAll,Boolean(current)])
  const weatherStatus=!league || teamId == null ? 'Connect a team to check your lineup.'
    : !inSeason ? 'Roster weather returns when a regular-season week is available.'
    : !current ? (failed?'Weather is temporarily unavailable.':'Checking stadium forecasts…')
    : !roster.length ? 'Roster unavailable.' : unresolved || !games.length ? 'Some stadium forecasts are pending.' : 'No weather alerts for this roster.'
  const now = Date.now()
  const canMove = (row: LeagueRosterRow) => {
    const team = proTeam(row)
    if (byeTeams.includes(team)) return true
    const game = teamGames.get(team)
    return Boolean(game && game.state === 'pre' && Date.parse(game.kickoff) > now)
  }
  const canStart = (row: LeagueRosterRow) => canMove(row) && !invalidStatus.test(row.injuryStatus)
    && !byeTeams.includes(proTeam(row))
  const leaguePoints = (row: LeagueRosterRow) => (
    invalidStatus.test(row.injuryStatus) || byeTeams.includes(proTeam(row)) ? 0 : row.projectedPoints
  )
  const scheduleKnown = roster.every(row => {
    const team = proTeam(row)
    const game = teamGames.get(team)
    return byeTeams.includes(team) || Boolean(game && ['pre', 'in', 'post'].includes(game.state) && Number.isFinite(Date.parse(game.kickoff)))
  })
  // The optimizer keeps locked starters in place. A zero-point bye or inactive starter
  // remains movable, but cannot displace a candidate with a higher projection.
  const analysis = league && current && !failed && scheduleKnown && games.length > 0 && analyzeLineup(league.league.rosterSlots, roster, leaguePoints, canMove)
  const moves = analysis ? analysis.rows.filter(row => row.to && canStart(row.to)
    && row.from?.playerId !== row.to.playerId && row.toPoints != null && row.toPoints > (row.fromPoints ?? 0))
    .sort((a, b) => ((b.toPoints ?? 0) - (b.fromPoints ?? 0)) - ((a.toPoints ?? 0) - (a.fromPoints ?? 0))) : []
  if (!showAll) {
    const best = moves[0]
    const target = tab === 'Weather' ? 'Weather Impact' : tab === 'Injuries' ? 'Injury Updates' : 'Shiva Assist'
    const link = tab === 'Weather' ? 'All forecasts & lineup options' : tab === 'Injuries' ? 'All injury updates' : 'Review lineup in Shiva Assist'
    return <section className="shiva-surface push-card push-preview si-playoffs" aria-label={title}>
      <header>
        <h2 className="push-wordmark">
          <svg viewBox="0 0 32 32" aria-hidden="true"><path fill="currentColor" d="M8 3h16v5h6v4c0 5-4 8-9 8l-3 4v3h7v3H7v-3h7v-3l-3-4C6 20 2 17 2 12V8h6zm0 8H5v1c0 3 2 5 5 5zm16 0-2 6c3 0 5-2 5-5v-1z"/></svg>
          <span>{title}</span>
        </h2>
        {week && <small>Week {week}</small>}
        <p className="si-insight-context">{scope || 'Connect a team for personalized weekly guidance'}</p>
      </header>
      <nav className="push-tabs" aria-label="Weekly guidance">{previewTabs.map(t =>
        <button type="button" key={t} aria-pressed={tab===t} onClick={()=>setTab(t)}>{t}</button>)}</nav>
      {tab === 'Injuries' && <section className="si-impact-panel" aria-label="Injury update">
        {injuryRows(true)}
        {league?.syncedAt && Number.isFinite(Date.parse(league.syncedAt)) && <p className="si-insight-updated">Roster updated {timeAt(league.syncedAt)}</p>}
      </section>}
      {tab === 'Weather' && <section className="si-impact-panel" aria-label="Weather update">
          {ordered.slice(0,3).map(({game,player}) =>
            <ForecastRow key={player.playerId} game={game} player={player} provider={league?.league.provider}
              onSelect={()=>open(`Weather Impact/${game.id}`)}/>)}
          {!ordered.length && <p className="shiva-note" role="status">{weatherStatus}</p>}
          {failed && current && <p className="shiva-note">Refresh failed. Last forecast shown.</p>}
          {current?.checkedAt && Number.isFinite(Date.parse(current.checkedAt)) && <p className="si-insight-updated">Forecasts checked {timeAt(current.checkedAt)}</p>}
      </section>}
      {tab === 'Start/Sit' && <>
        {best?.to ? <div className="si-move">
          <b>{best.slot} · +{((best.toPoints ?? 0) - (best.fromPoints ?? 0)).toFixed(1)} projected points</b>
          {[best.to, best.from].map((p,i) => p && <div key={p.playerId} className="si-swap">
            <FootballPortrait name={p.player} id={p.playerId} team={proTeam(p)} pos={p.position || p.slot} provider={league?.league.provider}/>
            <span><small>{i ? 'Sit' : 'Start'} · {proTeam(p)}</small><b>{p.player}</b></span>
            <strong>{(i ? best.fromPoints : best.toPoints)?.toFixed(1)}</strong>
          </div>)}
          {compareMove(best.slot, best.from, best.to)}
        </div> : <p className="shiva-note" role="status">
          {!current || !roster.length ? weatherStatus : failed || !analysis ? 'Lineup projections unavailable.' :
            analysis.missing ? 'Some projections are missing. Review your lineup before kickoff.' : 'No higher-projected bench swap found.'}
        </p>}
        {!best?.from && <button className="si-compare" onClick={() => open('Start / Sit')}>Compare two players</button>}
      </>}
      <button className="push-more" onClick={()=>open(target)}>{link} <span aria-hidden="true">›</span></button>
    </section>
  }
  if (!league) return <p className="shiva-note">{view === 'injuries' ? injuryStatus : weatherStatus}</p>
  const used = new Set(moves.map(row => row.to?.playerId))
  const rostered = new Set(league.roster.map(row => row.playerId))
  const freeAgents = league.playerPoolAvailable === true ? league.freeAgents.filter(agent =>
    /^(FREEAGENT|FREE_AGENT)$/i.test(agent.status) && agent.playerId && !rostered.has(agent.playerId)
    && agent.projectedPoints != null && Number.isFinite(agent.projectedPoints))
    .sort((a, b) => b.projectedPoints! - a.projectedPoints!) : []
  const pickups = analysis ? analysis.rows.flatMap(row => {
    if (row.from && (!canMove(row.from) || row.fromPoints == null)) return []
    const agent = freeAgents.find(candidate => {
      if (used.has(candidate.playerId) || candidate.projectedPoints! <= Math.max(row.fromPoints ?? 0, row.toPoints ?? 0)) return false
      const candidateRow: LeagueRosterRow = { ...candidate, teamId: '', team: '', slotId: '', slot: 'BE' }
      return canStart(candidateRow) && eligible(candidateRow, row.slot)
    })
    if (!agent) return []
    used.add(agent.playerId)
    return [{ row, agent }]
  }) : []
  const espn = league.league.provider === 'espn' && /^\d+$/.test(league.league.id)
  const params = new URLSearchParams({ leagueId: league.league.id, seasonId: String(season) })
  const poolUrl = espn ? `https://fantasy.espn.com/football/players/add?${params}` : null
  if (teamId != null) params.set('teamId', String(teamId))
  const lineupUrl = espn && /^\d+$/.test(String(teamId)) ? `https://fantasy.espn.com/football/team?${params}` : null

  function compareMove(slot: string, from: LeagueRosterRow | undefined | null, to: LeagueRosterRow, pickup = false) {
    if (!from || !league || !week || !season) return null
    const id = JSON.stringify([league.league.id, teamId, season, week, slot, from.playerId, to.playerId])
    const expanded = comparison === id
    return <div className="compare-move">
      <button type="button" aria-expanded={expanded} onClick={() => compare(expanded ? '' : id)}>
        {expanded ? 'Close comparison' : 'Compare & ask Shiva'}
      </button>
      {expanded && <StartSit key={id} provider={league.league.provider} week={week} season={season}
        slots={[slot]} roster={[...roster.filter(r=>r.playerId!==from.playerId && r.playerId!==to.playerId), {...from, proTeam:proTeam(from), slot}, {...to, proTeam:proTeam(to), eligibleSlots:[slot]}]} players={[]}
        initialPair={[from.playerId, to.playerId]}
        scope={[league.league.name, from.team, pickup ? to.player+' · Free agent' : 'My roster'].filter(Boolean).join(' · ')} />}
    </div>
  }

  if (view === 'injuries') return <section className="shiva-surface push-card si-weather si-injuries" aria-label={title}>
    <section className="si-impact-panel" aria-label="Injury update">
      <h3 className="si-impact-heading">Injury update</h3>
      {injuryRows(false)}
      {league.syncedAt && Number.isFinite(Date.parse(league.syncedAt)) && <p className="shiva-note">Roster updated {new Date(league.syncedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</p>}
    </section>
  </section>

  return <section className="shiva-surface push-card si-weather" aria-label={title}>
    <section className="si-impact-panel" aria-label="Weather update">
      <h3 className="si-impact-heading">Weather update</h3>
      {ordered.map(({ game, player }) =>
        <ForecastRow key={player.playerId} detail game={game} player={player} provider={league.league.provider}
          onSelect={() => {
            setSelectedGame(game.id)
            const details = document.getElementById(`forecast-${game.id}`)
            const group = details?.closest('details.weather-games')
            if (group instanceof HTMLDetailsElement) group.open = true
            if (details instanceof HTMLDetailsElement) details.open = true
            details?.scrollIntoView({ block: 'center' })
          }}/>)}
      {!ordered.length && <p className="shiva-note" role="status">{weatherStatus}</p>}
      {failed && current && <p className="shiva-note">Refresh failed. Showing the last weather check.</p>}
      {current?.checkedAt && <p className="shiva-note">Checked {timeAt(current.checkedAt)}</p>}
    </section>
    {inSeason && <section aria-label="Game forecasts">
      <details className="weather-games" open={!!selectedGame}><summary>Game forecasts</summary>
      {games.map(game => game.hours.length
        ? <GameForecast game={game} expanded={selectedGame === game.id} key={game.id} />
        : <p className="shiva-note" id={`forecast-${game.id}`} key={game.id}>{game.name} · {game.venue} · {game.roof === 'retractable' && game.status === 'pending' ? 'Roof status unconfirmed; outdoor impact withheld' : {
          forecast: 'Hourly details pending', indoor: game.roof === 'retractable' ? 'Roof confirmed closed' : 'Indoors',
          pending: 'Forecast pending', final: 'Final', unavailable: 'Forecast unavailable',
        }[game.status ]}</p>)}
      </details>
    </section>}
    {inSeason && <section aria-labelledby="push-lineup-heading">
      <h3 id="push-lineup-heading">Lineup options</h3>
      {current && !analysis && <p className="shiva-note">Lineup recommendations unavailable.</p>}
      {analysis && !moves.length && !pickups.length && <p className="shiva-note">
        {analysis.missing ? 'Some projections are missing. Review your lineup before kickoff.' : league.playerPoolAvailable ? 'No projected upgrade found among eligible players.' : 'No projected bench upgrade found. Free agent availability is unverified.'}
      </p>}
      {!current && <p className="shiva-note">{failed ? 'Kickoff times unavailable. Check back before making changes.' : 'Checking kickoff times…'}</p>}
      {moves.length > 0 && <ul className="push-moves">{moves.map((row, index) =>
        <li key={`${row.slot}-${index}`}><b>Start {row.to!.player} at {row.slot}</b>
          <small>{row.from ? `Move ${row.from.player} out of ${row.slot} · ${row.fromPoints?.toFixed(1)} → ${row.toPoints?.toFixed(1)} projected`
            : `Fill open slot · ${row.toPoints?.toFixed(1)} projected`}</small>
          {row.from && Boolean(teamGames.get(proTeam(row.from))?.alerts.length) &&
            <small>Also review {row.from.player}’s weather alert above.</small>}{compareMove(row.slot, row.from, row.to!)}</li>)}</ul>}
      {moves.length > 0 && lineupUrl && <a className="shiva-link" href={lineupUrl}>Open lineup in ESPN ↗</a>}
      {pickups.length > 0 && <ul className="push-moves">{pickups.map(({ row, agent }) =>
        <li key={agent.playerId}><b>Consider adding {agent.player} at {row.slot}</b>
          <small>Free agent · {(row.toPoints ?? row.fromPoints ?? 0).toFixed(1)} → {agent.projectedPoints?.toFixed(1)} projected</small>
          {compareMove(row.slot, row.to ?? row.from, {...agent, teamId:'', team:'', slotId:'', slot:'BE'}, true)}</li>)}</ul>}
      {poolUrl && <a className="shiva-link" href={poolUrl}>ESPN player pool ↗</a>}
    </section>}
  </section>
}
