'use client'
import {useState,type CSSProperties} from 'react'
import { TEAM_COLOR } from './PlayerMedia'

export function clubLogo(team:string){
 const code=({WAS:'wsh',WSH:'wsh',LAR:'lar',JAC:'jax',JAX:'jax'} as Record<string,string>)[team]||team.toLowerCase()
 return /^[a-z]{2,3}$/.test(code)?'https://a.espncdn.com/i/teamlogos/nfl/500/'+code+'.png':''
}
export function clubStyle(team:string):CSSProperties{
 const trim:Record<string,string>={CHI:'#ff7644',BAL:'#996bec',DEN:'#ff824e',GB:'#ffc445',PIT:'#ffcc36',SEA:'#85cd45',NE:'#ee6270',HOU:'#ee566b',DAL:'#a2c9ec',LV:'#b8c4cc',ATL:'#f2526b',DET:'#47bcff',CLE:'#ff8751',PHI:'#49b6ac',TEN:'#78c9ef',WAS:'#f0b83b',NYG:'#5880eb'}
 return {'--club':TEAM_COLOR[team]||'#235788','--trim':trim[team]||TEAM_COLOR[team]||'#67b9f3'} as CSSProperties
}
export default function FootballPortrait({id,name,team='',pos='',provider='espn',className=''}:{id?:string;name:string;team?:string;pos?:string;provider?:'espn'|'sleeper'|'yahoo';className?:string}){
 const [bad,B]=useState(''),[badLogo,L]=useState('')
 const src=provider!=='yahoo'&&id&&/^\d+$/.test(id)&&!/DST|D\/ST|DEF/i.test(pos)?(provider==='espn'?'https://a.espncdn.com/i/headshots/nfl/players/full/':'https://sleepercdn.com/content/nfl/players/thumb/')+id+(provider==='espn'?'.png':'.jpg'):''
 const logo=clubLogo(team),photo=!!src&&src!==bad
 return <span className={`iq-athlete${className ? ' '+className : ''}`} style={clubStyle(team)} aria-hidden="true">
 {photo&&logo&&logo!==badLogo&&<img className="iq-athlete-club" alt="" src={logo} loading="lazy" onError={()=>L(logo)}/>}
 {photo?<img className="iq-cutout" src={src} alt="" loading="lazy" onError={()=>B(src)}/>:logo&&logo!==badLogo?<img className="iq-backup-logo" alt="" src={logo} onError={()=>L(logo)}/>:<img className="iq-backup-helmet" alt="" src="/helmet-gold-3d.webp"/>}
 </span>
}
