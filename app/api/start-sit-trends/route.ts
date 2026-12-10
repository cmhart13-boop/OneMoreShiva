import {NextRequest,NextResponse} from 'next/server'
import {parseCsv} from '../../../lib/csv'
import {defenseWindow} from '../../../lib/start-sit'
export async function GET(req:NextRequest){
 const q=req.nextUrl.searchParams,season=Number(q.get('season')),week=Number(q.get('week'))
 if(!Number.isInteger(season)||season<2000||season>new Date().getUTCFullYear()+1||!Number.isInteger(week)||week<1||week>18)return NextResponse.json({error:'Invalid season or week'},{status:400})
 const source='https://github.com/nflverse/nflverse-data/releases/download/stats_player/stats_player_week_'+season+'.csv'
 try{const r=await fetch(source,{next:{revalidate:1800},signal:AbortSignal.timeout(7000)});if(!r.ok)throw Error()
 return NextResponse.json({season,week,source,groups:defenseWindow(parseCsv(await r.text()),season,week)})}
 catch{return NextResponse.json({season,week,groups:{},error:'Current-season positional data unavailable.'},{status:503})}
}
