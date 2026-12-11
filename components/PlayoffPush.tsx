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
  if (!hour) return null
  return [hour.rainChance != null && game.alerts.includes('rain') ? hour.rainChance+'% rain' : '',
    hour.wind != null && game.alerts.includes('wind') ? Math.round(hour.wind)+' mph wind' : '',
    hour.temperature != null && game.alerts.includes('cold') ? Math.round(hour.temperature)+'°F' : ''].filter(Boolean).join(' · ')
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
  const teamGames = new Map(games.flatMap(game => game.teams.map(team => [team, game] as const)))
  const roster = league?.roster.filter(row => String(row.teamId) === String(teamId)) ?? []
  const affected = roster.flatMap(player => {
    const game = teamGames.get(proTeam(player))
    return game?.alerts.length ? [{ game, player }] : []
  })
  const ordered=affected.filter(({game})=>game.state!=='post').sort((a,b)=>{
    const starter=(row:LeagueRosterRow)=>!['BE','IR','BN','Bench'].includes(row.slot) && !invalidStatus.test(row.injuryStatus)
    return Number(starter(b.player))-Number(starter(a.player)) || b.game.alerts.length-a.game.alerts.length
      || (b.player.projectedPoints??0)-(a.player.projectedPoints??0) || a.player.player.localeCompare(b.player.player)
  })
  const unresolved = roster.some(player => {
    const game = teamGames.get(proTeam(player))
    return game?.status === 'pending' || game?.status === 'unavailable'
  })

  const inSeason=Boolean(league && week && week>=13 && week<=17)
  useEffect(()=>{
    if (!showAll || !initialGame || !current) return
    const frame=requestAnimationFrame(()=>document.getElementById(`forecast-${initialGame}`)?.scrollIntoView({block:'center'}))
    return ()=>cancelAnimationFrame(frame)
  },[initialGame,showAll,current])
  const weatherStatus=!inSeason ? 'Roster weather is available for connected teams in Weeks 13–17.'
    : !current ? (failed?'Weather is temporarily unavailable.':'Checking stadium forecasts…')
    : unresolved || !games.length ? 'Some stadium forecasts are pending.' : 'No weather alerts for this roster.'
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
  const analysis = league && current && !failed && analyzeLineup(league.league.rosterSlots, roster, leaguePoints, canMove)
  const moves = analysis ? analysis.rows.filter(row => row.to && canStart(row.to)
    && row.from?.playerId !== row.to.playerId && row.toPoints != null && row.toPoints > (row.fromPoints ?? 0)) : []
  if (!showAll) return <section className="shiva-surface push-card push-preview" aria-label="Playoff Push">
    <header><h2 className="push-wordmark"><svg viewBox="0 0 32 32" aria-hidden="true"><path fill="currentColor" d="M8 3h16v5h6v4c0 5-4 8-9 8l-3 4v3h7v3H7v-3h7v-3l-3-4C6 20 2 17 2 12V8h6zm0 8H5v1c0 3 2 5 5 5zm16 0-2 6c3 0 5-2 5-5v-1z"/></svg><span>PLAYOFF PUSH</span><svg viewBox="0 0 36 36" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true"><path d="M3 4h9v10H3m0 8h9v10H3m9-23h9v18h-9m9-9h12"/></svg></h2>{week&&<small>Week {week}</small>}</header>
    <nav className="push-tabs" aria-label="Playoff Push previews">{previewTabs.map(t=><button key={t} aria-pressed={tab===t} onClick={()=>setTab(t)}><svg viewBox="0 0 24 24" width={22} height={22} fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{t==='Weather Impact'?<path d="M4 14a4 4 0 013-7 5 5 0 019 1 3.5 3.5 0 010 7H5m3 3-1 2m6-2-1 2m6-2-1 2"/>:t==='Start/Sit'?<><circle cx="5" cy="18" r="2"/><path d="M5 16v-4a3 3 0 013-3h8m-3-3 4 3-4 3m4 3 4 4m0-4-4 4"/></>:<path d="M8 4h8v4c0 4-2 6-4 6s-4-2-4-6Zm0 2H4v2c0 3 2 4 5 4m7-6h4v2c0 3-2 4-5 4m-3 2v4m-4 2h8"/>}</svg>{t}</button>)}</nav>
    {tab==='Weather Impact'&&<>{ordered.length?<div className="push-weather-grid">{ordered.slice(0,3).map(({game,player},index)=>
      <button key={player.playerId} aria-label={`Forecast for ${player.player}: ${game.alerts.map(k=>weatherLabels[k]).join(', ')}`}
        onClick={()=>open(`Weather Impact/${game.id}`)}><small>{player.position} · {proTeam(player)}</small><b>{player.player}</b>
        <WeatherSymbols kinds={game.alerts}/>{index===0&&!game.alerts.includes('snow')&&<span aria-label="Snow animation demo, not a forecast"><WeatherSymbols kinds={['snow']}/><small>Snow preview</small></span>}</button>)}</div>:<p className="shiva-note" role="status">{weatherStatus}</p>}
      <button className="push-more" onClick={()=>open('Weather Impact')}>See more <span aria-hidden="true">›</span></button></>}
    {tab==='Dynasties'&&<><ol className="push-dynasties">{previewRuns.map((r,i)=><li key={r.manager+r.start}><span>{i+1}</span><b>{r.manager}</b><small>{r.start}–{r.end}</small></li>)}</ol><button className="push-more" onClick={()=>open('Shiva Dynasties')}>See more <span aria-hidden="true">›</span></button></>}
    {tab==='Start/Sit'&&<><button className="push-assist" onClick={()=>open('Shiva Assist')}><b>{roster[0]?.team || 'Your lineup'}</b>{moves[0]?.to ? <><span className="push-swap"><strong>START {moves[0].to.player}</strong><span>↔</span><strong>SIT {moves[0].from?.player || 'Open slot'}</strong></span><span>Projected gain: +{((moves[0].toPoints ?? 0)-(moves[0].fromPoints ?? 0)).toFixed(1)} points at {moves[0].slot}.</span></> : <span>{!current || failed ? 'Checking kickoff times and projections…' : 'No higher-projected eligible lineup change found.'}</span>}</button><button className="push-more" onClick={()=>open('Shiva Assist')}>See more <span aria-hidden="true">›</span></button></>}
  </section>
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
        slots={[slot]} roster={[{...from, proTeam:proTeam(from), slot}, {...to, proTeam:proTeam(to), eligibleSlots:[slot]}]} players={[]}
        initialPair={[from.playerId, to.playerId]}
        scope={[league.league.name, from.team, pickup ? to.player+' · Free agent' : 'My roster'].filter(Boolean).join(' · ')} />}
    </div>
  }

  return <section className="shiva-surface push-card" aria-label="Playoff Push">

    <section aria-labelledby="push-weather-heading">
      <h3 id="push-weather-heading">Players affected</h3>
      {affected.length > 0 && <ul className="push-players">{affected.map(({ game, player }) =>
        <li key={player.playerId} className="iq-weather-player"><FootballPortrait name={player.player} id={player.playerId} team={proTeam(player)} pos={player.position||player.slot} provider={league.league.provider}/><div className="weather-name"><b>{player.player}</b><small>{[player.position || player.slot, proTeam(player), player.slot !== player.position && player.position ? player.slot : null].filter(Boolean).join(' · ')}</small><small>{game.name}</small><small className="conditions">{kickoffConditions(game)}</small></div>
          <button className="shiva-link push-weather-link" aria-label={`Forecast for ${player.player}: ${game.alerts.map(kind => weatherLabels[kind]).join(", ")}`}
            aria-controls={`forecast-${game.id}`} onClick={() => {
              setSelectedGame(game.id)
              const details = document.getElementById(`forecast-${game.id}`)
              if (details instanceof HTMLDetailsElement) {
                const group = details.closest('details.weather-games')
                if (group instanceof HTMLDetailsElement) group.open = true
                details.open = true
              }
              details?.scrollIntoView({ block: 'nearest' })
            }}><WeatherSymbols kinds={game.alerts} /></button></li>)}</ul>}
      {!current && <p className="shiva-note" role="status">{failed ? 'Weather is temporarily unavailable.' : 'Checking stadium forecasts…'}</p>}
      {current && !affected.length && <p className="shiva-note">
        {unresolved || !games.length ? 'Some stadium forecasts are pending.' : 'No weather alerts for this roster.'}
      </p>}
      {failed && current && <p className="shiva-note">Refresh failed. Showing the last weather check.</p>}
      {current && <p className="shiva-note">Checked {new Date(current.checkedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</p>}
      <details className="weather-games" open={!!selectedGame}><summary>Game forecasts</summary>
      {games.map(game => game.hours.length
        ? <GameForecast game={game} expanded={selectedGame === game.id} key={game.id} />
        : <p className="shiva-note" key={game.id}>{game.name} · {game.venue} · {{
          indoor: 'Indoors', pending: 'Forecast pending', final: 'Final', unavailable: 'Forecast unavailable',
        }[game.status as 'indoor' | 'pending' | 'final' | 'unavailable']}</p>)}
      </details>
    </section>
    <section aria-labelledby="push-lineup-heading">
      <h3 id="push-lineup-heading">Lineup options</h3>
      {analysis && !moves.length && !pickups.length && <p className="shiva-note">
        {league.playerPoolAvailable ? 'No projected upgrade found among eligible players.' : 'No projected bench upgrade found. Free agent availability is unverified.'}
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
