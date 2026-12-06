'use client'

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { PlayerAvatar } from './PlayerMedia'
import { activateLeague, openAddLeague } from '../lib/league-client'
import { formatPoints, currentMatchup } from './MatchupScore'
import WeeklyRankings from './WeeklyRankings'
import PlayoffPush from './PlayoffPush'
import type { LeagueRosterRow, Player, SavedLeague } from '../lib/types'

type IconName = 'users'
type AppIconProps = { name: IconName }
type DefensePosition = 'QB'|'RB'|'WR'|'TE'
type DefenseMatchup = { rank:number; pointsAllowed:number; leagueAverage:number; factor:number }
type DefenseData = { baselineSeason:number; methodology:string; source:string; defenses:Record<string,Partial<Record<DefensePosition,DefenseMatchup>>> }
type Game = { id:string; name:string; date:string; status:string; teams:Array<{ abbreviation:string; homeAway:string }> }
type KeyPlayer = { row:LeagueRosterRow; ranked?:Player; projection:number; expected:number; state:'start'|'sit'; opponent:string; opponentPrefix:string; defenseRank:number|null; defenseFactor:number; defenseLabel:string; importance:number }

const key = (name:string) => name.toLowerCase().replace(/[^a-z0-9]/g, '')
const BENCH = new Set(['BE','BN','IR'])
const SLOT_ORDER = ['QB','RB','RB','WR','WR','TE','FLEX','OP','SUPERFLEX','DST','K']

function AppIcon({ name }: AppIconProps) { if(name!=='users')return null; return <svg className="og-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="9" cy="8" r="3"/><path d="M3.5 19c.4-3.5 2.3-5 5.5-5s5.1 1.5 5.5 5M15 5.5a3 3 0 0 1 0 5.8M16.5 14c2.5.3 3.8 1.8 4 4.5"/></svg> }
function injuryFactor(status:string){ if(/out|ir|suspend/i.test(status))return 0;if(/doubtful/i.test(status))return .45;if(/questionable/i.test(status))return .88;return 1 }
function eligibleForSlot(row:LeagueRosterRow,slot:string){ const pos=(row.position||row.slot||'').toUpperCase();const eligible=(row.eligibleSlots||[]).map(v=>v.toUpperCase());if(eligible.includes(slot))return true;if(slot==='FLEX')return['RB','WR','TE'].includes(pos);if(slot==='SUPERFLEX'||slot==='OP')return['QB','RB','WR','TE'].includes(pos);return pos===slot||row.slot.toUpperCase()===slot }
function projectionFor(row:LeagueRosterRow,ranked:Player|undefined){ if(row.projectedPoints!=null){const n=Number(row.projectedPoints);if(Number.isFinite(n)&&n>=0)return n}if(ranked?.projectedPoints!=null){const n=Number(ranked.projectedPoints);if(Number.isFinite(n)&&n>=0)return n}return 0 }
function matchupFor(team:string,games:Game[]){ if(!team)return{opponent:'',opponentPrefix:''};const game=games.find(item=>item.teams?.some(side=>side.abbreviation===team));if(!game)return{opponent:'',opponentPrefix:''};const mine=game.teams.find(side=>side.abbreviation===team);const opponent=game.teams.find(side=>side.abbreviation!==team)?.abbreviation||'';return{opponent,opponentPrefix:mine?.homeAway==='away'?'@':'vs'} }
function fantasyPosition(row:LeagueRosterRow,ranked?:Player):DefensePosition|null { const pos=(row.position||ranked?.pos||row.slot||'').toUpperCase();return ['QB','RB','WR','TE'].includes(pos)?pos as DefensePosition:null }
function defenseAdjustment(opponent:string,pos:DefensePosition|null,data:DefenseData|null){ const matchup=pos&&opponent?data?.defenses?.[opponent]?.[pos]:undefined;if(!matchup)return{defenseRank:null,defenseFactor:1,defenseLabel:''};return{defenseRank:matchup.rank,defenseFactor:matchup.factor,defenseLabel:matchup.rank<=10?'Tough D':matchup.rank>=23?'Favorable D':'Neutral D'} }
function startingLineup(rows:LeagueRosterRow[]){
  const starters=rows.filter(row=>!BENCH.has(String(row.slot).toUpperCase()))
  return starters.sort((a,b)=>{
    const ai=SLOT_ORDER.indexOf(String(a.slot).toUpperCase());const bi=SLOT_ORDER.indexOf(String(b.slot).toUpperCase())
    return (ai<0?99:ai)-(bi<0?99:bi)||String(a.player).localeCompare(String(b.player))
  })
}

function buildKeyPlayers(roster:LeagueRosterRow[],playerMap:Map<string,Player>,games:Game[],defenseData:DefenseData|null):KeyPlayer[]{
  if(!roster.length)return[]
  const candidates=roster.filter(row=>row.slot!=='IR' && (row.projectedPoints != null || playerMap.get(key(row.player))?.projectedPoints != null)).map(row=>{const ranked=playerMap.get(key(row.player));const projection=projectionFor(row,ranked);const startPct=ranked?.percentStarted??row.percentStarted??50;const roleFactor=.97+Math.max(0,Math.min(100,startPct))/1666;const team=row.proTeam||ranked?.team||'';const schedule=matchupFor(team,games);const defense=defenseAdjustment(schedule.opponent,fantasyPosition(row,ranked),defenseData);const expected=projection*injuryFactor(row.injuryStatus||'')*roleFactor*defense.defenseFactor;return{row,ranked,projection,expected,...schedule,...defense}})
  const starters=candidates.filter(item=>!BENCH.has(item.row.slot));const bench=candidates.filter(item=>BENCH.has(item.row.slot))
  const evaluated=candidates.map(item=>{const currentSlot=item.row.slot.toUpperCase();const unavailable=injuryFactor(item.row.injuryStatus||'')===0||item.projection<=0;let state:'start'|'sit'=unavailable?'sit':BENCH.has(currentSlot)?'sit':'start';if(!unavailable&&!BENCH.has(currentSlot)){const replacement=bench.filter(other=>other.row.playerId!==item.row.playerId&&eligibleForSlot(other.row,currentSlot)).sort((a,b)=>b.expected-a.expected)[0];if(replacement&&replacement.expected>item.expected+Math.max(1.5,item.projection*.08))state='sit';else if(item.expected<item.projection*.9)state='sit'}if(!unavailable&&BENCH.has(currentSlot)){const replaceable=starters.filter(other=>eligibleForSlot(item.row,other.row.slot.toUpperCase())).sort((a,b)=>a.expected-b.expected)[0];if(replaceable&&item.expected>replaceable.expected+Math.max(1.5,replaceable.projection*.08))state='start'}const starterWeight=BENCH.has(currentSlot)?0:3;const swingWeight=state==='sit'&&!BENCH.has(currentSlot)?4:state==='start'&&BENCH.has(currentSlot)?4:0;return{...item,state,importance:Math.max(item.expected,item.projection)+starterWeight+swingWeight}})
  return evaluated.sort((a,b)=>b.importance-a.importance||b.projection-a.projection).slice(0,5)
}

export default function HomeDashboard({ open, leagues, activeId, players, playerWeek, playerError, leaguePicker, children }: {
  open: (target: string) => void
  leagues: SavedLeague[]
  activeId: string
  players: Player[]
  playerWeek?: number | null
  playerError?: string
  leaguePicker: ReactNode
  children?: ReactNode
}) {
  const [games, setGames] = useState<Game[]>([])
  const [defenseData, setDefenseData] = useState<DefenseData | null>(null)
  const swipeOrigin = useRef<{ x: number; y: number } | null>(null)
  const selected = leagues.find(item => item.id === activeId) ?? leagues[0]
  const selectedIndex = leagues.findIndex(item => item.id === selected?.id)
  const league = selected?.league_data
  const week = league?.league.scoringPeriod
  const season = league?.league.season
  const team = league?.teams.find(team => String(team.id) === String(selected.team_id)) ?? league?.teams[0]
  const sides = league && team ? currentMatchup(league, team.id) : null
  const projected = sides?.map(side => side.projection)
  const probability = projected?.length === 2 && projected.every(v => typeof v === "number" && Number.isFinite(v)) ? Math.round(100 / (1 + Math.exp(-((projected[0] as number) - (projected[1] as number)) / 18))) : null
  const roster = league?.roster.filter(row => String(row.teamId) === String(team?.id)) || []
  const playerMap = useMemo(() => new Map(players.map(player => [key(player.name), player])), [players])
  const keyPlayers = buildKeyPlayers(roster, playerMap, games, defenseData)

  useEffect(() => {
    if (!week) return
    const controller = new AbortController()
    fetch(`/api/scoreboard?week=${week}&season=${season}`, { signal: controller.signal })
      .then(response => response.ok ? response.json() : null).then(data => setGames(data?.games || [])).catch(() => {})
    return () => controller.abort()
  }, [week, season])

  useEffect(() => {
    if (!league?.league.id) return
    const controller = new AbortController()
    fetch('/api/defense-matchups', { signal: controller.signal }).then(response => response.ok ? response.json() : null)
      .then(data => setDefenseData(data?.defenses ? data : null)).catch(() => {})
    return () => controller.abort()
  }, [league?.league.id])

  function select(index: number) {
    const row = leagues[index]
    if (row?.league_data && row.id !== selected?.id) activateLeague(row.league_data, row.team_id, row.id)
  }

  return <section className="shiva-dashboard og-snapshots" aria-label="League dashboard">
    <div className="shiva-dashboard-grid og-snapshot-page">
      <article className="shiva-surface og-snapshot-card og-my-matchup shiva-team-carousel" aria-label="My Teams"
        onTouchStart={event => {
          const touch = event.touches[0]
          swipeOrigin.current = event.touches.length === 1 ? { x: touch.clientX, y: touch.clientY } : null
        }}
        onTouchCancel={() => { swipeOrigin.current = null }}
        onTouchEnd={event => {
          const start = swipeOrigin.current
          swipeOrigin.current = null
          const touch = event.changedTouches[0]
          if (!start || !touch) return
          const x = touch.clientX - start.x
          const y = touch.clientY - start.y
          if (Math.abs(x) > 44 && Math.abs(x) > Math.abs(y) * 1.35) select(selectedIndex + (x < 0 ? 1 : -1))
        }}>
        {league ? <>
          <header className="shiva-home-league-heading"><span className="shiva-home-league-emblem" aria-hidden="true">🏈</span><h2>{league.league.name}</h2><small>Week {week ?? '—'}</small></header>
          {sides ? <div className="shiva-home-matchup">
            <div className="shiva-home-score-grid">{sides.map((side,index)=><div className="shiva-home-score" key={side.id}><span className="shiva-home-team-emblem" aria-hidden="true">{side.name.split(/\s+/).slice(0,2).map(word=>word[0]).join('')}</span><div><strong>{formatPoints(side.score)}</strong><small>{formatPoints(side.projection)}</small></div></div>)}</div>
            <div className="shiva-home-prob-grid" aria-label="Estimated win probability">{sides.map((side,index)=>{const pct=probability===null?null:index===0?probability:100-probability;return <div key={side.id} className="shiva-home-prob"><span>{pct===null?'—':pct+'%'}</span><div className="shiva-home-prob-track"><i style={{width:pct===null?'0%':pct+'%',background:pct!==null&&pct>=50?'#42e72d':'#f05b60'}}/></div></div>})}</div>
            <div className="shiva-home-team-grid">{sides.map(side=>{const info=league.teams.find(t=>String(t.id)===String(side.id));return <div key={side.id}><b>{side.name}</b><small>{[info?.owners?.join(', '),info?.wins!=null&&info?.losses!=null?info.wins+'-'+info.losses:null].filter(Boolean).join(' · ')}</small></div>})}</div>
          </div>:<p className="shiva-note">No scheduled matchup for this period.</p>}
          <div className="shiva-match-actions"><button onClick={()=>open('Lineup')}>My Team</button><button onClick={()=>open('Matchup')}>Matchup</button></div>
          <small className="shiva-home-prob-note">{probability===null?'Win probability unavailable':'Estimated win probability · synced projections'}{selected?.syncError?' · Last saved data':''}</small>
        </>:<><p className="shiva-note">Connect your league to see your matchup.</p><button className="shiva-primary" onClick={openAddLeague}>Connect League</button></>}
      </article>
      {leagues.length>1&&<nav className="shiva-league-pagination shiva-home-dots" aria-label="Team cards"><div className="shiva-league-dots">{leagues.map((row,index)=><button type="button" key={row.id} aria-label={'Select league '+(index+1)} aria-current={index===selectedIndex?'true':undefined} onClick={()=>select(index)}/>)}</div></nav>}
      <PlayoffPush key={selected?.id} league={league} teamId={team?.id} open={open} />
      {children}
      <details className="shiva-home-insights">
        <summary>Player insights</summary>
        <div className="shiva-insights-grid">
          <WeeklyRankings players={players} week={playerWeek ?? week} league={league} error={playerError} onAll={() => open('Players')} />
          <article className="shiva-surface og-snapshot-card og-key-players">
            <header><h2>Key Players</h2><button className="shiva-link" onClick={() => open(league ? 'Start / Sit' : 'Players')}>{league ? 'Start / Sit ›' : 'Players ›'}</button></header>
            {keyPlayers.length > 0 ? <div className="og-key-list">{keyPlayers.map(player => {
              const context = [player.row.position || player.ranked?.pos || player.row.slot, player.row.proTeam || player.ranked?.team,
                player.opponent && `${player.opponentPrefix} ${player.opponent}`,
                player.defenseRank && `${player.defenseLabel} #${player.defenseRank}`,
                player.projection > 0 && `${player.projection.toFixed(1)} proj`].filter(Boolean).join(' · ')
              return <div className={player.state} data-recommendation={player.state} data-defense-rank={player.defenseRank || ''} key={player.row.playerId}>
                <PlayerAvatar playerId={player.ranked?.espnId || player.row.playerId} name={player.row.player} />
                <span><b>{player.row.player}</b><small>{context}</small></span>
                <em className={player.state}>{player.state.toUpperCase()}</em>
              </div>
            })}</div> : <div className="shiva-note"><AppIcon name="users" /> {league
              ? 'Recommendations appear as ESPN projections become available.' : 'Connect a league for recommendations from your roster.'}</div>}
          </article>
        </div>
      </details>
    </div>
  </section>
}
