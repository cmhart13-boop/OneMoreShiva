import { NextRequest, NextResponse } from 'next/server'
import { espnSeasonAndWeek, espnPosition, espnTeam, espnWeeklyStat, espnProjection } from '../../../lib/espnPlayers'
import { fetchNflScoreboard } from '../../../lib/nfl-scoreboard'
import type { LivePlayerDetail } from '../../../lib/player-detail-types'

export const dynamic = 'force-dynamic'
const root = 'https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons'
const number = (value: unknown): number | null => value == null || value === '' || !Number.isFinite(Number(value)) ? null : Number(value)
const normalizeTeam = (value: unknown) => ({ WSH:'WAS', JAC:'JAX', LA:'LAR' } as Record<string,string>)[String(value || '').toUpperCase()] || String(value || '').toUpperCase()
function statLine(row: any, pos: string) {
  const stats = row?.stats || {}
  const value = (id:number) => number(stats[id])
  const bits: string[] = []
  const add = (id:number,label:string) => { const n=value(id); if(n != null) bits.push(n + ' ' + label) }
  if(pos==='QB'){ add(3,'pass yds'); add(4,'pass TD'); if(value(24)) add(24,'rush yds') }
  else if(pos==='RB'){ add(24,'rush yds'); add(53,'rec'); add(42,'rec yds'); if(value(25)) add(25,'rush TD'); if(value(43)) add(43,'rec TD') }
  else if(pos==='WR'||pos==='TE'){ add(53,'rec'); add(42,'rec yds'); add(43,'rec TD'); if(value(24)) add(24,'rush yds') }
  return bits.join(' · ')
}
function quantile(values:number[],q:number) { if(!values.length) return null; const x=(values.length-1)*q; const lo=Math.floor(x),hi=Math.ceil(x);return values[lo]+(values[hi]-values[lo])*(x-lo) }
function match(board:any,team:string) {
  for(const event of board?.events || []) {
    const competition=event.competitions?.[0]
    const sides=competition?.competitors || []
    const own=sides.find((side:any)=>normalizeTeam(side.team?.abbreviation)===team)
    if(!own)continue
    const other=sides.find((side:any)=>side!==own)
    const status=competition?.status?.type || event.status?.type || {}
    return {opponent:(own.homeAway==='away'?'@':'vs ')+normalizeTeam(other?.team?.abbreviation), completed:status.completed===true||status.state==='post', live:status.state==='in'}
  }
  return null
}

export async function GET(request:NextRequest) {
  const id=request.nextUrl.searchParams.get('id') || ''
  if(!/^\d{1,12}$/.test(id))return NextResponse.json({error:'A valid ESPN player ID is required.'},{status:400})
  try {
    const current=await espnSeasonAndWeek()
    const season=number(request.nextUrl.searchParams.get('season')) ?? current.season
    const requestedWeek=number(request.nextUrl.searchParams.get('week'))
    const week=season===current.season ? current.week : requestedWeek ?? 18
    if(!Number.isInteger(season)||season<2000||season>current.season||!Number.isInteger(week)||week<1||week>18) return NextResponse.json({error:'NFL regular-season data is unavailable for this period.'},{status:400})
    const periods=Array.from({length:week},(_,i)=>i+1)
    async function fetchWeek(w:number) {
      const filter={players:{limit:1200,sortPercOwned:{sortPriority:1,sortAsc:false},filterStatsForCurrentSeasonScoringPeriodId:{value:[0,w]}}}
      const response=await fetch(root+'/'+season+'/segments/0/leaguedefaults/3?view=kona_player_info&scoringPeriodId='+w,{
        headers:{Accept:'application/json','x-fantasy-filter':JSON.stringify(filter)},
        next:{revalidate:w<week?3600:60},signal:AbortSignal.timeout(10000)
      })
      if(!response.ok)throw Error('ESPN fantasy Week '+w+' returned '+response.status)
      const raw=await response.json()
      const row=(raw.players||[]).find((r:any)=>String((r.playerPoolEntry?.player||r.player||r).id)===id)
      if(!row)return null
      const pool=row.playerPoolEntry || row
      return {pool,player:pool.player || row}
    }
    const [weekly,boards]=await Promise.all([
      Promise.all(periods.map(w=>fetchWeek(w))),
      Promise.all(periods.map(w=>fetchNflScoreboard(w,season,w<week?3600:120).catch(()=>null)))
    ])
    const currentPlayer=weekly[week-1] || [...weekly].reverse().find(Boolean)
    if(!currentPlayer)throw Error('ESPN did not return this player.')
    const {pool,player}=currentPlayer
    const team=normalizeTeam(espnTeam(player.proTeamId))
    const pos=espnPosition(player.defaultPositionId)
    const rows:LivePlayerDetail['gameLog']=[]
    let livePoints:number|null=null
    let currentOpponent=''
    for(const w of periods){
      const weekPlayer=weekly[w-1]?.player
      const stat=espnWeeklyStat(weekPlayer,season,w,0)
      const weeklyTeam=normalizeTeam(espnTeam(stat?.proTeamId)||espnTeam(weekPlayer?.proTeamId)||team)
      const board=boards[w-1]
      const game=match(board,weeklyTeam)
      const points=number(stat?.appliedTotal)
      if(w===week){
        currentOpponent=game?.opponent || ''
        if(game?.live){livePoints=points;continue}
        if(!game?.completed)continue
      }
      if(game && !game.completed)continue
      const status=points!=null?'Final':game?'No stats reported':board?'No team game reported':'Schedule unavailable'
      rows.push({week:w,opponent:game?.opponent || '',points,statLine:statLine(stat,pos),status})
    }
    const played=rows.filter(r=>r.points!=null)
    const chronological=played.map(r=>r.points!)
    const values=[...chronological].sort((a,b)=>a-b)
    const sum=values.reduce((a,b)=>a+b,0)
    const aggregate=(player.stats||[]).find((s:any)=>Number(s.statSourceId)===0&&Number(s.scoringPeriodId)===0&&Number(s.statSplitTypeId)===0&&(s.seasonId==null||Number(s.seasonId)===season))
    const total=number(aggregate?.appliedTotal) ?? (values.length || livePoints!=null ? sum+(livePoints??0) : null)
    const pct=(predicate:(v:number)=>boolean)=>values.length?100*values.filter(predicate).length/values.length:null
    const recent=chronological.slice(-3)
    const detail:LivePlayerDetail={season,week,team,pos,injuryStatus:String(player.injuryStatus||''),percentOwned:number(pool.percentOwned??player.ownership?.percentOwned),projectedPoints:espnProjection(player,season,week).projectedPoints,currentOpponent,seasonPoints:total,livePoints,ppg:values.length?sum/values.length:null,games:values.length,floor:quantile(values,.2),ceiling:quantile(values,.8),rate15:pct(v=>v>=15),boom25:pct(v=>v>=25),bust10:pct(v=>v<10),recent:recent.length?recent.reduce((a,b)=>a+b,0)/recent.length:null,gameLog:rows.reverse()}
    return NextResponse.json(detail,{headers:{'Cache-Control':'no-store'}})
  }catch(error){return NextResponse.json({error:error instanceof Error?error.message:'Current ESPN data unavailable.'},{status:502})}
}
