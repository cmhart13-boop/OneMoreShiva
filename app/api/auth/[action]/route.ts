import { NextRequest, NextResponse } from 'next/server'
import { espnCookieOptions, espnCookiePrefix } from '../../../../lib/espn-league-cookies'
import { supabaseConfig } from '../../../../lib/supabase-config'

const accessCookie = 'shiva-access-token'
const refreshCookie = 'shiva-refresh-token'
const productionUrl = 'https://shiva-app-eight.vercel.app/'

function cookieOptions(maxAge:number){return{httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'lax' as const,path:'/',maxAge}}
function publicUser(user:any){if(!user?.id||!user?.email)return null;const metadata=user.user_metadata||user.raw_user_meta_data||{};return{id:String(user.id),email:String(user.email),firstName:String(metadata.first_name||metadata.firstName||'').trim(),lastName:String(metadata.last_name||metadata.lastName||'').trim()}}
async function supabase(path:string,init:RequestInit={}){const{url,key}=supabaseConfig();return fetch(`${url}/auth/v1${path}`,{...init,headers:{apikey:key,'Content-Type':'application/json',...(init.headers||{})},cache:'no-store'})}
function setSession(response:NextResponse,data:any){if(data?.access_token)response.cookies.set(accessCookie,data.access_token,cookieOptions(Number(data.expires_in||3600)));if(data?.refresh_token)response.cookies.set(refreshCookie,data.refresh_token,cookieOptions(60*60*24*30))}
function clearSession(response:NextResponse){response.cookies.set(accessCookie,'',cookieOptions(0));response.cookies.set(refreshCookie,'',cookieOptions(0))}
async function errorResponse(response:Response){const data=await response.json().catch(()=>({}));return NextResponse.json({error:data?.msg||data?.error_description||data?.message||data?.error||'Account request failed.'},{status:response.status||400})}

async function refreshSession(refresh:string){const response=await supabase('/token?grant_type=refresh_token',{method:'POST',body:JSON.stringify({refresh_token:refresh})});if(!response.ok)return null;return response.json()}

export async function GET(request:NextRequest,context:{params:Promise<{action:string}>}){
  const{action}=await context.params
  if(action==='health'){try{const response=await supabase('/settings');if(!response.ok)return errorResponse(response);return NextResponse.json({ok:true,provider:'supabase'})}catch(error){return NextResponse.json({error:error instanceof Error?error.message:'Account service unavailable.'},{status:503})}}
  if(action!=='session')return NextResponse.json({error:'Not found.'},{status:404})
  try{
    let access=request.cookies.get(accessCookie)?.value
    const refresh=request.cookies.get(refreshCookie)?.value
    let refreshed:any=null

    if(!access&&refresh){refreshed=await refreshSession(refresh);access=refreshed?.access_token}
    if(!access){const response=NextResponse.json({user:null});if(refresh)clearSession(response);return response}

    let userResponse=await supabase('/user',{headers:{Authorization:`Bearer ${access}`}})
    if(!userResponse.ok&&refresh){refreshed=await refreshSession(refresh);access=refreshed?.access_token;if(access)userResponse=await supabase('/user',{headers:{Authorization:`Bearer ${access}`}})}

    if(!userResponse.ok){const response=NextResponse.json({user:null});clearSession(response);return response}
    const user=await userResponse.json();const response=NextResponse.json({user:publicUser(user)});if(refreshed)setSession(response,refreshed);return response
  }catch(error){return NextResponse.json({error:error instanceof Error?error.message:'Account service unavailable.'},{status:503})}
}

export async function POST(request:NextRequest,context:{params:Promise<{action:string}>}){
  const{action}=await context.params
  try{
    if(action==='signout'){const access=request.cookies.get(accessCookie)?.value;if(access)await supabase('/logout',{method:'POST',headers:{Authorization:`Bearer ${access}`}}).catch(()=>null);const response=NextResponse.json({ok:true});clearSession(response);for (const cookie of request.cookies.getAll()) {
      if (cookie.name.startsWith(espnCookiePrefix)) response.cookies.set(cookie.name, '', { ...espnCookieOptions, maxAge: 0 })
    }
    return response}
    const body=await request.json().catch(()=>({}));const email=String(body?.email||'').trim().toLowerCase();const password=String(body?.password||'');const firstName=String(body?.firstName||'').trim();const lastName=String(body?.lastName||'').trim()
    if (!email || !password) return NextResponse.json({ error: 'Enter your email and password.' }, { status: 400 })
    if (action === 'signup' && password.length < 8) return NextResponse.json({ error: 'Choose a password with at least eight characters.' }, { status: 400 })
    if(action==='signup'&&(!firstName||!lastName))return NextResponse.json({error:'Enter your first and last name.'},{status:400})
    const authResponse=action==='signup'?await supabase(`/signup?redirect_to=${encodeURIComponent(productionUrl)}`,{method:'POST',body:JSON.stringify({email,password,data:{first_name:firstName,last_name:lastName}})}):action==='signin'?await supabase('/token?grant_type=password',{method:'POST',body:JSON.stringify({email,password})}):null
    if(!authResponse)return NextResponse.json({error:'Not found.'},{status:404})
    if(!authResponse.ok)return errorResponse(authResponse)
    const data=await authResponse.json();const hasSession=Boolean(data?.access_token);
    if (action === 'signin' && (!hasSession || !publicUser(data.user))) return NextResponse.json({ error: 'Sign-in did not return a session. Please try again.' }, { status: 502 });const response=NextResponse.json({user:hasSession?publicUser(data.user):null,confirmationRequired:action==='signup'&&!hasSession});if(hasSession)setSession(response,data);return response
  }catch(error){return NextResponse.json({error:error instanceof Error?error.message:'Account service unavailable.'},{status:503})}
}
