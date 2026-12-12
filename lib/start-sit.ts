export type Candidate={name:string; projection:number|null; injury:string; bye:boolean; locked:boolean}
export const unavailableStatus = /^(out|o|ir(?:-r)?|injured reserve|injury_reserve|inactive|suspension|suspended|sus|pup|nfi|doubtful|d)$/i

export function decision(a:Candidate,b:Candidate) {
  const blocked=(p:Candidate)=>p.bye || unavailableStatus.test(p.injury.trim())
  if(a.locked||b.locked) return {title:'Lineup already locked',why:'At least one game has started. Check the league lineup before attempting a swap.'}
  if(blocked(a)&&blocked(b))return {title:'Find another starter',why:'Both options are unavailable or on bye.'}
  if(blocked(a)||blocked(b)){const [pick,sit]=blocked(a)?[b,a]:[a,b];return {title:'Start '+pick.name,why:sit.name+' is '+(sit.bye?'on bye':sit.injury)+'. Check '+pick.name+'’s final status before kickoff.'}}
  if(a.projection==null||b.projection==null||!Number.isFinite(a.projection)||!Number.isFinite(b.projection))return {title:'Insufficient projection data',why:'Both players need a current weekly projection to compare them.'}
  const gap=Math.abs(a.projection-b.projection),best=a.projection>b.projection?a:b
  if(gap<0.05)return {title:'Even on projections',why:'Neither player has a measurable projection edge. Check the matchup, forecast and inactive list.'}
  return {title:(gap<2?'Lean ':'Start ')+best.name,why:best.name+' leads by '+gap.toFixed(1)+' projected points.'+([a,b].some(p=>/questionable|doubtful|^(Q|D)$/i.test(p.injury))?' An injury designation could change this call.':'')}
}
export function defenseWindow(rows:Record<string,string>[],season:number,week:number){
  const groups:Record<string,Record<number,number>>={},seen=new Set<string>()
  for(const r of rows){
    const w=Number(r.week),p=r.position?.toUpperCase(),t=({LA:'LAR',JAC:'JAX',WSH:'WAS'} as Record<string,string>)[r.opponent_team]||r.opponent_team
    if(+r.season!==season||r.season_type!=='REG'||!Number.isInteger(w)||w<Math.max(1,week-4)||w>=week||!t||!['QB','RB','WR','TE'].includes(p)||!r.player_id||!r.fantasy_points_ppr?.trim()||!Number.isFinite(+r.fantasy_points_ppr))continue
    const id=[w,r.player_id].join('/');if(seen.has(id))continue;seen.add(id)
    const g=groups[t+'/'+p]??={};g[w]=(g[w]??0)+Number(r.fantasy_points_ppr)
  }
  return Object.fromEntries(Object.entries(groups).map(([k,v])=>[k,{weeks:Object.keys(v).map(Number).sort((a,b)=>a-b),total:Math.round(Object.values(v).reduce((a,b)=>a+b,0)*100)/100}]))
}
