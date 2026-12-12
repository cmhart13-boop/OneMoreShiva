'use client'

import { useEffect, useMemo, useState } from 'react'
import { nflAbbreviation, weatherLabels, type GameWeather } from '../lib/game-weather'
import FootballPortrait from './FootballPortrait'
import StartSit from './StartSit'
import WeatherSymbols from './WeatherSymbols'
import { useShivaHistory } from '../lib/use-shiva-history'
import { dynastyRuns } from '../lib/history-records'
import { espnTeam } from '../lib/espnPlayers'
import { analyzeLineup, eligible } from '../lib/lineup-assist'
import type { LeagueRosterRow, LeagueState } from '../lib/types'

type Slate = { games: GameWeather[]; byeTeams: string[]; week: number; season: number; checkedAt: string }
const previewTabs=['Weather Impact','Start/Sit','Dynasties'] as const
function timeAt(time: string, timeZone?: string) {
  return new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone, timeZoneName: 'short' })
    .format(new Date(time))
}

function kickoffConditions(game: GameWeather) {
  const gap = (hour: GameWeather['hours'][number]) => Math.abs(Date.parse(hour.time) - Date.parse(game.kickoff))
  const hour = game.hours.filter(h => gap(h) <= 3600000).sort((a,b) => gap(a) - gap(b))[0]
  if (!hour) return game.venue || 'Hourly details pending'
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
    aria-label={`Forecast for ${player.player}: ${flags}. ${role}. ${game.name}. ${conditions}`}
    aria-controls={detail ? `forecast-${game.id}` : undefined} onClick={onSelect}>
    <FootballPortrait name={player.player} id={player.playerId} team={team} pos={player.position || slot} provider={provider}/>
    <span className="si-forecast-name">
      <b>{player.player}</b>
      <small>{role}{game.state === 'in' ? ' · In progress' : ''}</small>
      {detail && <small>{game.name} · {game.venue}</small>}
      {conditions && (!detail || conditions !== game.venue) && <small className="conditions">
        {conditions.split(' · ').map(value => <span key={value}>{value}</span>)}
      </small>}
      {game.roof === 'retractable' && <small>Roof unconfirmed</small>}
    </span>
    <WeatherSymbols kinds={game.alerts}/>
  </button>
}

function GameForecast({ game, expanded }: { game: GameWeather; expanded: boolean }) {
  return <details className="push-forecast" id={`forecast-${game.id}`} open={expanded || undefined}>
    <summary>{game.name} · {game.venue}<WeatherSymbols kinds={game.alerts} /></summary>
    {game.roof === 'retractable' && <p className="shiva-note">Outdoor forecast. Roof status is unconfirmed.</p>}
    <p className="shiva-note">Kickoff {timeAt(game.kickoff, game.timeZone)} · {game.source}
      {game.issuedAt ? ` · Issued ${timeAt(game.issuedAt, game.timeZone)}` : ''}</p>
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

export default function PlayoffPush({ league, teamId, showAll = false, initialGame, open }: {
  league?: LeagueState | null
  teamId?: string | number | null
  initialGame?: string
  showAll?: boolean
  open: (target: string) => void
}) {
  const history=useShivaHistory()
  const previewRuns=useMemo(()=>dynastyRuns('both',history).slice(0,3),[history])
  const season = league?.league.season
  const week = league?.league.scoringPeriod
  const [slate, setSlate] = useState<Slate | null>(null)
  const [failed, setFailed] = useState(false)
  const [lockTick, updateLocks] = useState(0)
  const [selectedGame, setSelectedGame] = useState<string | null>(initialGame??null)
  const [comparison, compare] = useState('')
  const [tab,setTab]=useState<typeof previewTabs[number]>('Weather Impact')
  useEffect(() => {
    if (!week || !season || week < 13 || week > 17) return
    const controller = new AbortController()
    async function refresh() {
      try {
        const response = await fetch(`/api/game-weather?season=${season}&week=${week}`, { signal: controller.signal })
        if (!response.ok) throw new Error('Weather request failed')
        const data: Slate = await response.json()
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
    return !current?.byeTeams.includes(proTeam(player)) && (!game || game.status === 'pending' || game.status === 'unavailable')
  })

  const inSeason=Boolean(league && week && week>=13 && week<=17)
  useEffect(()=>{
    if (!showAll || !initialGame || !current) return
    const frame=requestAnimationFrame(()=>document.getElementById(`forecast-${initialGame}`)?.scrollIntoView({block:'center'}))
    return ()=>cancelAnimationFrame(frame)
  },[initialGame,showAll,Boolean(current)])
  const weatherStatus=!league || teamId == null ? 'Connect a team to check your lineup.'
    : !inSeason ? 'Roster weather is available for connected teams in Weeks 13–17.'
    : !current ? (failed?'Weather is temporarily unavailable.':'Checking stadium forecasts…')
    : !roster.length ? 'Roster unavailable.' : unresolved || !games.length ? 'Some stadium forecasts are pending.' : 'No weather alerts for this roster.'
  const now = Date.now()
  const canMove = (row: LeagueRosterRow) => {
    const team = proTeam(row)
    if (current?.byeTeams.includes(team)) return true
    const game = teamGames.get(team)
    return Boolean(game && game.state === 'pre' && Date.parse(game.kickoff) > now)
  }
  const canStart = (row: LeagueRosterRow) => canMove(row) && !invalidStatus.test(row.injuryStatus)
    && !current?.byeTeams.includes(proTeam(row))
  const leaguePoints = (row: LeagueRosterRow) => (
    invalidStatus.test(row.injuryStatus) || current?.byeTeams.includes(proTeam(row)) ? 0 : row.projectedPoints
  )
  // The optimizer keeps locked starters in place. A zero-point bye or inactive starter
  // remains movable, but cannot displace a candidate with a higher projection.
  const analysis = league && current && !failed && games.length > 0 && analyzeLineup(league.league.rosterSlots, roster, leaguePoints, canMove)
  const moves = analysis ? analysis.rows.filter(row => row.to && canStart(row.to)
    && row.from?.playerId !== row.to.playerId && row.toPoints != null && row.toPoints > (row.fromPoints ?? 0))
    .sort((a, b) => ((b.toPoints ?? 0) - (b.fromPoints ?? 0)) - ((a.toPoints ?? 0) - (a.fromPoints ?? 0))) : []
  if (!showAll) {
    const best = moves[0]
    const target = tab === 'Weather Impact' ? 'Weather Impact' : tab === 'Dynasties' ? 'Shiva Dynasties' : 'Shiva Assist'
    const link = tab === 'Weather Impact' ? 'All forecasts & lineup options' : tab === 'Dynasties' ? 'All dynasties' : 'Review lineup in Shiva Assist'
    return <section className="shiva-surface push-card push-preview si-playoffs" aria-label="Playoff Push">
      <header>
        <h2 className="push-wordmark">
          <svg viewBox="0 0 32 32" aria-hidden="true"><path fill="currentColor" d="M8 3h16v5h6v4c0 5-4 8-9 8l-3 4v3h7v3H7v-3h7v-3l-3-4C6 20 2 17 2 12V8h6zm0 8H5v1c0 3 2 5 5 5zm16 0-2 6c3 0 5-2 5-5v-1z"/></svg>
          <span>PLAYOFF PUSH</span>
        </h2>
        {week && <small>Week {week}</small>}
      </header>
      <nav className="push-tabs" aria-label="Playoff Push previews">{previewTabs.map(t =>
        <button type="button" key={t} aria-pressed={tab===t} onClick={()=>setTab(t)}>{t}</button>)}</nav>
      {tab === 'Weather Impact' && <>
        {ordered.slice(0,3).map(({game,player}) =>
          <ForecastRow key={player.playerId} game={game} player={player} provider={league?.league.provider}
            onSelect={()=>open(`Weather Impact/${game.id}`)}/>)}
        {!ordered.length && <p className="shiva-note" role="status">{weatherStatus}</p>}
        {failed && current && <p className="shiva-note">Refresh failed. Last forecast shown.</p>}
      </>}
      {tab === 'Dynasties' && <ol className="si-runs">{previewRuns.map((r,i) =>
        <li key={r.manager+r.start}><span>{i+1}</span><div><b>{r.manager}</b><small>{r.start}–{r.end}</small></div>
          <strong>{r.trophies.length} {r.trophies.length===1?'title':'titles'}</strong></li>)}</ol>}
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
  if (!league || !inSeason) return <p className="shiva-note">{weatherStatus}</p>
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

  return <section className="shiva-surface push-card si-weather" aria-label="Playoff Push">

    <section aria-labelledby="push-weather-heading">
      <h3 id="push-weather-heading">Players affected</h3>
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
      {current && <p className="shiva-note">Checked {new Date(current.checkedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</p>}
      <details className="weather-games" open={!!selectedGame}><summary>Game forecasts</summary>
      {games.map(game => game.hours.length
        ? <GameForecast game={game} expanded={selectedGame === game.id} key={game.id} />
        : <p className="shiva-note" id={`forecast-${game.id}`} key={game.id}>{game.name} · {game.venue} · {{
          forecast: 'Hourly details pending', indoor: 'Indoors', pending: 'Forecast pending', final: 'Final', unavailable: 'Forecast unavailable',
        }[game.status ]}</p>)}
      </details>
    </section>
    <section aria-labelledby="push-lineup-heading">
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
    </section>
  </section>
}
