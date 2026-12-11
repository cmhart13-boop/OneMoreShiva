'use client'
import {useEffect,useState} from 'react'
import {nflAbbreviation,type GameWeather} from '../lib/game-weather'
import {decision} from '../lib/start-sit'
import type {Player,LeagueRosterRow} from '../lib/types'
import FootballPortrait from './FootballPortrait'
type Weather={games:GameWeather[];byeTeams:string[]}
type Window={groups:Record<string,{total:number;weeks:number[]}>}
type Props={initialPair?:[string,string];provider:'espn'|'sleeper';roster:LeagueRosterRow[];players:Player[];week:number;season:number;slots:string[];scope:string}
const get=async<T,>(url:string,signal:AbortSignal):Promise<T|null>=>{try{const r=await fetch(url,{signal});return r.ok?await r.json():null}catch{return null}}
export default function StartSit({initialPair,provider,roster,players,week,season,slots,scope}:Props){
 const [slot,S]=useState(initialPair ? slots[0] : slots.includes('FLEX')?'FLEX':slots[0]||'FLEX'),[a,A]=useState(initialPair?.[0] ?? ''),[b,B]=useState(initialPair?.[1] ?? '')
 const [wx,W]=useState<Weather|null>(null),[def,D]=useState<Window|null>(null),[tick,T]=useState(0)
 useEffect(()=>{const c=new AbortController();const q='?week='+week+'&season='+season
 const refresh=()=>{if(document.hidden)return;T(Date.now());void get<Weather>('/api/game-weather'+q,c.signal).then(v=>{if(!c.signal.aborted)W(v)});void get<Window>('/api/start-sit-trends'+q,c.signal).then(v=>{if(!c.signal.aborted)D(v)})}
 refresh();const timer=setInterval(refresh,60000);document.addEventListener('visibilitychange',refresh);return()=>{c.abort();clearInterval(timer);document.removeEventListener('visibilitychange',refresh)}},[week,season])
 const pool=roster.filter(r=>r.slot!=='IR'&&(r.eligibleSlots?.includes(slot)||r.position===slot||r.slot===slot||(slot==='FLEX'&&['RB','WR','TE'].includes(r.position||''))))
 const left=pool.find(r=>r.playerId===a)||pool[0],right=pool.find(r=>r.playerId===b&&r!==left)||pool.find(r=>r!==left)
 function facts(r:LeagueRosterRow){
 const p=players.find(p=>(p.espnId||p.id)===r.playerId)||players.find(p=>p.name===r.player),team=nflAbbreviation(p?.team||r.proTeam||''),pos=r.position||p?.pos||''
 const game=wx?.games.find(g=>g.teams.includes(team)),opp=game?.teams.find(t=>t!==team),trend=opp?def?.groups?.[opp+'/'+pos]:undefined
 const kickoff=Date.parse(game?.kickoff||''),hour=game?.hours.filter(h=>Math.abs(Date.parse(h.time)-kickoff)<=3600000).sort((a,b)=>Math.abs(Date.parse(a.time)-kickoff)-Math.abs(Date.parse(b.time)-kickoff))[0]
 const wind=game?.status==='forecast'&&game.roof==='outdoor'?hour?.wind:null
 const projection=r.projectedPoints??p?.projectedPoints??null,injury=r.injuryStatus||p?.injuryStatus||''
 const candidate={name:r.player,projection,injury,bye:!!wx?.byeTeams?.includes(team),locked:!!game&&(game.state==='in'||game.state==='post'||kickoff<=tick)}
 const weather=game?.status==='indoor'?'Indoor game.':hour?[(hour.wind!=null?hour.wind+' mph wind':''),(hour.rainChance!=null?hour.rainChance+'% rain chance':''),game?.source||'',game?.roof==='retractable'?'Confirm roof status':''].filter(Boolean).join(' · '):'Kickoff forecast unavailable.'
 const defense=trend?opp+' allowed '+trend.total.toFixed(1)+' full-PPR points to '+pos+'s in reported weeks '+trend.weeks.join(', ')+'.':'Recent positional totals unavailable.'
 return {...candidate,photo:provider==='espn'?r.playerId:p?.espnId || r.playerId,provider:p?.espnId?'espn' as const:provider,team,pos,wind,opp,weather,defense,when:game?.issuedAt||'',id:r.playerId}
 }
 const pair=left&&right?[facts(left),facts(right)]:[],x=pair[0],y=pair[1]
 let call=x&&y?decision(x,y):null
 if(call&&x&&y&&x.pos===y.pos&&['QB','K'].includes(x.pos)&&x.projection!=null&&y.projection!=null&&Math.abs(x.projection-y.projection)<2&&!x.locked&&!y.locked&&!x.bye&&!y.bye&&[x,y].every(p=>!p.injury||p.injury==='ACTIVE'||p.injury==='HEALTHY')&&x.wind!=null&&y.wind!=null&&Math.max(x.wind,y.wind)>=20&&Math.min(x.wind,y.wind)<12){
 const safer=x.wind<y.wind?x:y;call={title:'Lean '+safer.name,why:'The projections are within two points. The outdoor kickoff winds are '+x.wind+' and '+y.wind+' mph. Lower wind exposure breaks this close call for a '+x.pos+'. This is a coaching rule, not a measured point penalty.'}}
 const report=call?{...call,scope,week,season,slot,players:pair.map(p=>({name:p.name,photo:p.photo,team:p.team,pos:p.pos,projection:p.projection,injury:p.injury,locked:p.locked,bye:p.bye,weather:p.weather,defense:p.defense,when:p.when}))}:null
 return <section className="iq-start" aria-label="Start or sit comparison">{initialPair ? <div className="comparison-title">
   <b>Start / Sit · {slot} · Week {week}</b><small>{scope}</small>
 </div> : <label className="si-slot"><b>Week {week}</b><span>Lineup slot</span><select value={slot} onChange={e=>{S(e.target.value);A('');B('')}}>{Array.from(new Set([...slots,slot])).map(s=><option key={s}>{s}</option>)}</select></label>}
 {pair.length===2?<><div className="iq-duel">{[left,right].map((r,i)=><label key={i}><FootballPortrait key={r.playerId} name={r.player} team={pair[i].team} pos={pair[i].pos} id={pair[i].photo} provider={pair[i].provider}/><span className="si-choice"><b>{r.player}</b><select aria-label={i?'Second player':'First player'} value={r.playerId} onChange={e=>i?B(e.target.value):A(e.target.value)}>{pool.filter(item=>!i||item!==left).map(item=><option key={item.playerId} value={item.playerId}>{item.player}</option>)}</select></span><small>{pair[i].team} · {pair[i].pos}</small><strong>{pair[i].projection?.toFixed(1)??'—'} <small>PRJ</small></strong></label>)}</div>
 {call&&report&&<><div aria-live="polite" className="iq-call"><small>SHIVA’S CALL</small><h3>{call.title}</h3><p>{call.why}</p></div>
 <details className="comparison-facts">
 <summary>Weather, availability &amp; matchups</summary>
 {pair.map(p=><section className="iq-evidence" key={p.id}><small className="iq-scout">MATCHUP REPORT</small><h3>{p.name} {p.opp?'vs '+p.opp:''}</h3><div className="iq-fact"><b>Availability</b><span>{p.injury||'Status not reported'}</span></div><div className="iq-fact"><b>Game weather</b><span>{p.weather}</span></div>{p.when&&<small>Forecast issued {new Date(p.when).toLocaleString()}</small>}<div className="iq-fact"><b>Defense vs. {p.pos}</b><span>{p.defense}</span></div></section>)}
 <small>Defense source · nflverse weekly player stats, {season}. Positional totals provide context and do not add points to the projection.</small></details>
 <FollowUp key={JSON.stringify([week,season,slot,scope,x.id,y.id])} data={JSON.stringify(report)}/></>}</>:<p>Select a slot with two eligible players on your roster.</p>}</section>
}
function FollowUp({data}:{data:string}){
 const [answer,set]=useState(''),[busy,B]=useState(false),[q,Q]=useState('What could change this call?')
 const handler=typeof window==='undefined'?null:(window as unknown as {webkit?:{messageHandlers?:{lineup?:{postMessage:(s:string)=>void}}}}).webkit?.messageHandlers?.lineup
 return <div className="iq-follow">{handler&&<button onClick={()=>handler.postMessage(data)}>Open iPhone decision card</button>}<label>Ask Shiva about this decision<input value={q} maxLength={400} onChange={e=>{Q(e.target.value);set('')}} disabled={busy}/></label><button disabled={busy||!q.trim()} onClick={async()=>{B(true);try{const r=await fetch('/api/ask',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({question:q,context:'Use only these supplied comparison facts. Identify missing data. '+data})});if(!r.ok)throw Error();set((await r.json()).answer||'No response available.')}catch{set('Ask Shiva is unavailable. The comparison above is still available.')}finally{B(false)}}}>{busy?'Checking…':'Ask Shiva'}</button><p aria-live="polite">{answer}</p></div>
}
