'use client'
import {useEffect,useState} from 'react'
import {applyVenueRoof,nflAbbreviation,type GameWeather} from '../lib/game-weather'
import {eligible} from '../lib/lineup-assist'
import {espnTeam} from '../lib/espnPlayers'
import {decision,unavailableStatus} from '../lib/start-sit'
import type {Player,LeagueRosterRow} from '../lib/types'
import FootballPortrait from './FootballPortrait'
type Weather={games:GameWeather[];byeTeams:string[]}
type Window={groups:Record<string,{total:number;weeks:number[]}>}
type Props={initialPair?:[string,string];provider:'espn'|'sleeper'|'yahoo';roster:LeagueRosterRow[];players:Player[];week:number;season:number;slots:string[];scope:string}
const get=async<T,>(url:string,signal:AbortSignal):Promise<T|null>=>{try{const r=await fetch(url,{signal});return r.ok?await r.json():null}catch{return null}}
export default function StartSit({initialPair,provider,roster,players,week,season,slots,scope}:Props){
 const [chosenSlot,S]=useState(''),[a,A]=useState(initialPair?.[0] ?? ''),[b,B]=useState(initialPair?.[1] ?? '')
 const [wx,W]=useState<Weather|null|undefined>(undefined),[def,D]=useState<Window|null>(null),[tick,T]=useState(0)
 useEffect(()=>{const c=new AbortController();const q='?week='+week+'&season='+season
 const refresh=()=>{
   if(document.hidden)return
   T(Date.now())
   void get<Weather>('/api/game-weather'+q,c.signal).then(v=>{
     if(!c.signal.aborted)W(v?.games ? {...v,games:v.games.map(applyVenueRoof)} : null)
   })
   void get<Window>('/api/start-sit-trends'+q,c.signal).then(v=>{if(!c.signal.aborted)D(v)})
 }
 refresh();const timer=setInterval(refresh,60000);document.addEventListener('visibilitychange',refresh);return()=>{c.abort();clearInterval(timer);document.removeEventListener('visibilitychange',refresh)}},[week,season])
 useEffect(()=>{
   const next=Math.min(...(wx?.games || []).map(g=>Date.parse(g.kickoff)).filter(t=>t>Date.now()))
   if(Number.isFinite(next)){const timer=setTimeout(()=>T(Date.now()),Math.min(2147483647,Math.max(1,next-Date.now()+1)));return ()=>clearTimeout(timer)}
 },[wx,tick])
 function facts(r:LeagueRosterRow){
 const p=(provider==='espn' ? players.find(p=>(p.espnId||p.id)===r.playerId) : undefined)||players.find(p=>p.name===r.player),team=nflAbbreviation(r.proTeam||p?.team||espnTeam(r.proTeamId)||''),pos=r.position||p?.pos||''
 const game=wx?.games.find(g=>g.teams.includes(team)),opp=game?.teams.find(t=>t!==team),trend=opp?def?.groups?.[opp+'/'+pos]:undefined
 const kickoff=Date.parse(game?.kickoff||''),hour=game?.hours.filter(h=>Math.abs(Date.parse(h.time)-kickoff)<=3600000).sort((a,b)=>Math.abs(Date.parse(a.time)-kickoff)-Math.abs(Date.parse(b.time)-kickoff))[0]
 const wind=game?.status==='forecast'&&game.roof==='outdoor'?hour?.wind:null
 const projection=r.projectedPoints??p?.projectedPoints??null,injury=[r.injuryStatus,p?.injuryStatus].find(v=>v&&unavailableStatus.test(v)) || [r.injuryStatus,p?.injuryStatus].find(v=>v && !/^(active|healthy)$/i.test(v)) || r.injuryStatus || p?.injuryStatus || ''
 const candidate={name:r.player,projection,injury,bye:!!wx?.byeTeams?.includes(team),locked:!!game&&(game.state==='in'||game.state==='post'||kickoff<=tick)}
 const weather=game?.status==='indoor' ? (game.roof==='retractable'?'Retractable roof.':'Indoor game.')
   : hour ? [hour.wind!=null?hour.wind+' mph wind':'',hour.rainChance!=null?hour.rainChance+'% rain chance':'',game?.source||''].filter(Boolean).join(' · ')
   : 'Kickoff forecast unavailable.'
 const defense=trend?opp+' allowed '+trend.total.toFixed(1)+' full-PPR points to '+pos+'s in reported weeks '+trend.weeks.join(', ')+'.':'Recent positional totals unavailable.'
 return {...candidate,row:r,scheduled:game?.state==='pre' && kickoff>Math.max(tick,Date.now()),photo:provider==='espn'?r.playerId:p?.espnId || r.playerId,provider:p?.espnId?'espn' as const:provider,team,pos,wind,opp,weather,defense,when:game?.issuedAt||'',id:r.playerId}
 }
 const rosterFacts=roster.map(facts)
 const isBench=(position:string)=>/^(BE|BN|BENCH)$/i.test(position)
 const playable=rosterFacts.filter(p=>p.scheduled&&!p.bye&&!p.locked&&!unavailableStatus.test(p.injury)
   && !/^(IR|RES|TAXI|PUP)$/i.test(p.row.slot)&&Number.isFinite(p.projection))
 const ranked=[...playable].sort((x,y)=>y.projection!-x.projection! || x.name.localeCompare(y.name))
 function options(position:string){
   const starters=ranked.filter(p=>p.row.slot===position).reverse()
   const bench=ranked.filter(p=>isBench(p.row.slot)&&eligible(p.row,position))
   const assigned=rosterFacts.filter(p=>p.row.slot===position)
   // A locked starter cannot be displaced, even by two healthy bench players.
   if(!starters.length && assigned.length && assigned.every(p=>p.locked || (!p.bye && !p.scheduled)))return []
   return [...starters,...bench]
 }
 const choices=slots.map(position=>{
   const available=options(position)
   const starter=available.find(p=>p.row.slot===position)
   const reserves=available.filter(p=>isBench(p.row.slot))
   const first=starter || reserves[0],second=starter ? reserves[0] : reserves[1]
   return {position,available,first,second,gain:first&&second ? second.projection!-first.projection! : -Infinity}
 })
 const featured=[...choices].filter(c=>c.first&&c.second).sort((x,y)=>y.gain-x.gain)[0]
 const slot=initialPair ? slots[0] : chosenSlot || featured?.position || slots[0] || 'FLEX'
 const choice=choices.find(c=>c.position===slot)
 const pool=initialPair ? ranked.filter(p=>initialPair.includes(p.id)) : choice?.available || []
 const left=pool.find(p=>p.id===a) || (!initialPair ? choice?.first : pool[0])
 const right=pool.find(p=>p.id===b&&p!==left) || (!initialPair && choice?.second!==left ? choice?.second : undefined)
   || (a || initialPair ? pool.find(p=>p!==left) : undefined)
 const pair=left&&right?[left,right]:[],x=pair[0],y=pair[1]
 let call=x&&y?decision(x,y):null
 if(call&&x&&y&&x.pos===y.pos&&['QB','K'].includes(x.pos)&&x.projection!=null&&y.projection!=null&&Math.abs(x.projection-y.projection)<2&&!x.locked&&!y.locked&&!x.bye&&!y.bye&&[x,y].every(p=>!p.injury||p.injury==='ACTIVE'||p.injury==='HEALTHY')&&x.wind!=null&&y.wind!=null&&Math.max(x.wind,y.wind)>=20&&Math.min(x.wind,y.wind)<12){
 const safer=x.wind<y.wind?x:y;call={title:'Lean '+safer.name,why:'The projections are within two points. The outdoor kickoff winds are '+x.wind+' and '+y.wind+' mph. Lower wind exposure breaks this close call for a '+x.pos+'. This is a coaching rule, not a measured point penalty.'}}
 const report=call?{...call,scope,week,season,slot,alternatives:ranked.filter(p=>isBench(p.row.slot)&&eligible(p.row,slot)&&!pair.includes(p)).map(p=>({name:p.name,rosterSlot:p.row.slot,team:p.team,position:p.pos,projection:p.projection,injury:p.injury})),players:pair.map(p=>({name:p.name,rosterSlot:p.row.slot,eligibleSlots:p.row.eligibleSlots,scheduled:p.scheduled,photo:p.photo,team:p.team,pos:p.pos,projection:p.projection,injury:p.injury,locked:p.locked,bye:p.bye,weather:p.weather,defense:p.defense,when:p.when}))}:null
 return <section className="iq-start" aria-label="Start or sit comparison">{initialPair ? <div className="comparison-title">
   <b>Start / Sit · {slot} · Week {week}</b><small>{scope}</small>
 </div> : <label className="si-slot"><b>Week {week}</b><span>Lineup slot</span><select value={slot} onChange={e=>{S(e.target.value);A('');B('')}}>{Array.from(new Set([...slots,slot])).map(s=><option key={s}>{s}</option>)}</select></label>}
 {pair.length===2?<><div className="iq-duel">{[left,right].map((r,i)=><label key={i}><FootballPortrait key={r!.id} name={r!.name} team={pair[i].team} pos={pair[i].pos} id={pair[i].photo} provider={pair[i].provider}/><span className="si-choice"><b>{r!.name}</b><select aria-label={i?'Second player':'First player'} value={r!.id} onChange={e=>i?B(e.target.value):A(e.target.value)}>{pool.filter(item=>item!==(i?left:right)).map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></span><span className="duel-stats"><small>{pair[i].team} · {pair[i].pos}</small><strong>{pair[i].projection?.toFixed(1)??'—'} <small>PRJ</small></strong></span></label>)}</div>
 {call&&report&&<><div aria-live="polite" className="iq-call"><small>SHIVA’S CALL</small><h3>{call.title}</h3><p>{call.why}</p></div>
 <details className="comparison-facts">
 <summary>Weather, availability &amp; matchups</summary>
 {pair.map(p=><section className="iq-evidence" key={p.id}><small className="iq-scout">MATCHUP REPORT</small><h3>{p.name} {p.opp?'vs '+p.opp:''}</h3><div className="iq-fact"><b>Availability</b><span>{p.injury||'Status not reported'}</span></div><div className="iq-fact"><b>Game weather</b><span>{p.weather}</span></div>{p.when&&<small>Forecast issued {new Date(p.when).toLocaleString()}</small>}<div className="iq-fact"><b>Defense vs. {p.pos}</b><span>{p.defense}</span></div></section>)}
 <small>Defense source · nflverse weekly player stats, {season}. Positional totals provide context and do not add points to the projection.</small></details>
 <FollowUp key={JSON.stringify(report)} week={week} season={season} data={JSON.stringify(report)}/></>}</>:<p role="status">{wx===undefined?'Checking this week’s games…':!wx?'The NFL schedule is unavailable. Start / Sit needs confirmed games before making a call.':pool.length===1 ? pool[0].name+' is the only projected, eligible option here with a game still to play.' : 'There is no actionable starter and bench comparison for this slot. Choose another lineup slot.'}</p>}</section>
}
function FollowUp({data,week,season}:{data:string;week:number;season:number}){
 const [answer,set]=useState(''),[busy,B]=useState(false),[q,Q]=useState('What could change this call?')
 const handler=typeof window==='undefined'?null:(window as unknown as {webkit?:{messageHandlers?:{lineup?:{postMessage:(s:string)=>void}}}}).webkit?.messageHandlers?.lineup
 return <div className="iq-follow">{handler&&<button onClick={()=>handler.postMessage(data)}>Open iPhone decision card</button>}<label>Ask Shiva about this decision<input value={q} maxLength={400} onChange={e=>{Q(e.target.value);set('')}} disabled={busy}/></label><button disabled={busy||!q.trim()} onClick={async()=>{B(true);try{const r=await fetch('/api/ask',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({question:q,season,week,context:'Explain this weekly decision using the supplied facts. Discuss a listed eligible bench alternative when relevant. Never suggest a bye, inactive or locked player. A close projection is a lean. Do not invent injury or role updates. '+data})});if(!r.ok)throw Error();set((await r.json()).answer||'No response available.')}catch{set('Ask Shiva is unavailable. The comparison above is still available.')}finally{B(false)}}}>{busy?'Checking…':'Ask Shiva'}</button><p aria-live="polite">{answer}</p></div>
}
