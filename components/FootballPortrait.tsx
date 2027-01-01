'use client'
import {useState,type CSSProperties} from 'react'
import { TEAM_COLOR } from './PlayerMedia'
import TeamLogo from './TeamLogo'
import { normalizeClub, teamLogoUrl } from '../lib/team-logos'

export { teamLogoUrl as clubLogo } from '../lib/team-logos'
export function clubStyle(team:string):CSSProperties{
 team=normalizeClub(team)
 const trim:Record<string,string>={CHI:'#ff7644',BAL:'#996bec',DEN:'#ff824e',GB:'#ffc445',PIT:'#ffcc36',SEA:'#85cd45',NE:'#ee6270',HOU:'#ee566b',DAL:'#a2c9ec',LV:'#b8c4cc',ATL:'#f2526b',DET:'#47bcff',CLE:'#ff8751',PHI:'#49b6ac',TEN:'#78c9ef',WAS:'#f0b83b',NYG:'#5880eb'}
 return {'--club':TEAM_COLOR[team]||'#235788','--trim':trim[team]||TEAM_COLOR[team]||'#67b9f3'} as CSSProperties
}
export default function FootballPortrait({id,name,team='',pos='',provider='espn',className=''}:{id?:string;name:string;team?:string;pos?:string;provider?:'espn'|'sleeper'|'yahoo';className?:string}){
 const [bad,B]=useState(''),[badLogo,L]=useState('')
 const src=provider!=='yahoo'&&id&&/^\d+$/.test(id)&&!/DST|D\/ST|DEF/i.test(pos)?(provider==='espn'?'https://a.espncdn.com/i/headshots/nfl/players/full/':'https://sleepercdn.com/content/nfl/players/thumb/')+id+(provider==='espn'?'.png':'.jpg'):''
 const logo=teamLogoUrl(team),photo=!!src&&src!==bad,showLogo=!!logo&&logo!==badLogo
 return <span className={`iq-athlete${photo&&!showLogo ? ' iq-athlete-photo-only' : ''}${className ? ' '+className : ''}`} style={clubStyle(team)} aria-hidden="true">
 {photo&&showLogo&&<TeamLogo className="iq-athlete-club" team={team} placement="portrait" onError={()=>L(logo)}/>}
 {photo?<img className="iq-cutout" src={src} alt="" loading="lazy" onError={()=>B(src)}/>:logo&&logo!==badLogo?<TeamLogo className="iq-backup-logo" team={team} onError={()=>L(logo)}/>:<img className="iq-backup-helmet" alt="" src="/helmet-gold-3d.webp"/>}
 </span>
}
