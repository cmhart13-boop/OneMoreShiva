import { NextRequest, NextResponse } from 'next/server'

import { espnSeasonAndWeek, getEspnFantasyPlayers } from '../../../lib/espnPlayers'
import { loadSignals } from '../../../lib/live-signals'
import { fetchNflScoreboard } from '../../../lib/nfl-scoreboard'
import { SHIVA_MINDSET } from '../../../lib/shiva-brain'

export const dynamic = 'force-dynamic'


type OpenAIResponse = {
  output_text?: string
  output?: Array<{ content?: Array<{ type?: string; text?: string; refusal?: string }> }>
  status?: string
  incomplete_details?: { reason?: string } | null
  error?: { message?: string } | null
}

type FantasyPlayer = {
  name: string
  team?: string
  pos?: string
  rank?: number | null
}

function extractAnswer(data: OpenAIResponse) {
  if (typeof data.output_text === 'string' && data.output_text.trim()) return data.output_text.trim()
  return (data.output || [])
    .flatMap((item) => item.content || [])
    .map((item) => typeof item.text === 'string' ? item.text : typeof item.refusal === 'string' ? item.refusal : '')
    .filter(Boolean)
    .join('\n')
    .trim()
}

function normalize(value: string) {
  return value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '')
}

function levenshtein(a: string, b: string) {
  if (a === b) return 0
  if (!a.length) return b.length
  if (!b.length) return a.length
  const prev = Array.from({ length:b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i += 1) {
    const next = [i]
    for (let j = 1; j <= b.length; j += 1) {
      next[j] = Math.min(
        next[j - 1] + 1,
        prev[j] + 1,
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      )
    }
    for (let j = 0; j < next.length; j += 1) prev[j] = next[j]
  }
  return prev[b.length]
}

function resolvePlayerMentions(question: string, players: FantasyPlayer[]) {
  const words = question.split(/\s+/).map(normalize).filter(Boolean)
  const phrase = ' ' + words.join(' ') + ' '
  const names = players.map(player => {
    const parts = player.name.split(/\s+/).map(normalize).filter(Boolean)
    if (/^(jr|sr|ii|iii|iv)$/.test(parts[parts.length - 1])) parts.pop()
    return { player, full:parts.join(' '), surname:parts[parts.length - 1] }
  })
  const found = names.filter(n => n.full.includes(' ') && phrase.includes(' ' + n.full + ' '))
  const known = new Set(found.flatMap(n => n.full.split(' ')))
  // Team locations can also be names (Dallas, Houston, Washington).
  // Only expand an isolated surname when the question reads like a player comparison.
  const parts = question.replace(/^(?:who should i start|should i start|start|compare)\s+/i,'')
    .replace(/[?!.,]+$/g,'').split(/\s+(?:or|vs\.?|versus|over)\s+/i)
  for (const part of parts) {
    if (/\s/.test(part.trim())) continue
    const word = normalize(part)
    if (word.length < 4 || known.has(word) || /^(dallas|houston|washington|carolina|arizona|buffalo|denver|miami|seattle|atlanta|chicago|detroit|jacksonville|minnesota|tennessee|indianapolis|cincinnati|cleveland|baltimore|philadelphia|pittsburgh)$/i.test(word)) continue
    const candidates = names.map(n => ({n, distance:levenshtein(word,n.surname || '')}))
      .sort((a,b)=>a.distance-b.distance)
    const best=candidates[0]
    if (best && best.distance <= (word.length>=5 ? 1 : 0) && best.distance !== candidates[1]?.distance && !found.includes(best.n)) found.push(best.n)
  }
  return found.map(n => ({typed:n.player.name,player:n.player}))
}

async function loadFantasyPlayers(request: NextRequest) {
  try {
    const url = new URL('/api/rankings', request.url)
    const response = await fetch(url, { cache:'no-store' })
    if (!response.ok) return [] as FantasyPlayer[]
    const data = await response.json()
    return Array.isArray(data?.players)
      ? data.players
          .filter((player: any) => typeof player?.name === 'string' && player.name.trim())
          .map((player: any) => ({ name:String(player.name), team:String(player.team || ''), pos:String(player.pos || ''), rank:Number.isFinite(player.rank) ? Number(player.rank) : null }))
      : [] as FantasyPlayer[]
  } catch {
    return [] as FantasyPlayer[]
  }
}

async function weeklySchedule(season: number, week: number) {
  try {
    const specified = Number.isInteger(season) && season >= 2000 && season <= 2100 && Number.isInteger(week) && week >= 1 && week <= 18
    const board = await fetchNflScoreboard(specified ? week : 0, specified ? season : 0, 60)
    const games = (board.events || []).map((event: any) => {
      const kickoff = Date.parse(event.date)
      const upcoming = event.status?.type?.state === 'pre' && kickoff > Date.now()
      return event.shortName + ' ' + (upcoming ? 'scheduled ' + event.date : 'locked or unconfirmed')
    })
    if (!games.length) throw new Error('No games')
    const byes = (board.week?.teamsOnBye || []).map((team: any) => team.abbreviation)
    return 'ESPN schedule, season ' + (board.season?.year ?? season) + ', week ' + (board.week?.number ?? week)
      + '. Confirmed byes: ' + (byes.join(', ') || 'none listed') + '. Games: ' + games.join('; ')
  } catch {
    return 'Week schedule unavailable. Only give a start recommendation when supplied comparison facts confirm the game is upcoming.'
  }
}

/** Recent results, manager trust, injury reports and NFL stakes for every player in the question or the supplied league. */
async function liveEvidence(season: number, week: number, question: string, league: string) {
  try {
    const current = Number.isInteger(season) && season >= 2000 && Number.isInteger(week) && week >= 1 && week <= 18 ? { season, week } : await espnSeasonAndWeek()
    if (!current.week || current.week > 18) return ''
    const players = await getEspnFantasyPlayers(current.season, current.week)
    const signals = await loadSignals(current.season, current.week, players)
    const names = [...new Set([...signals.mentioned(question, 12), ...signals.mentioned(league, 70)])].slice(0, 70)
    const lines = names.map(name => [name, signals.describe(name)]).filter(([, text]) => text).map(([name, text]) => `${name}: ${text}`)
    return [signals.stakes, lines.length ? `LIVE PLAYER EVIDENCE from ESPN, standard PPR:\n${lines.join('\n')}` : ''].filter(Boolean).join('\n').slice(0, 16000)
  } catch (error) {
    console.error('Ask Shiva evidence', error instanceof Error ? error.message : error)
    return ''
  }
}

async function askOpenAI(key: string, question: string, context: string, maxOutputTokens: number) {
  const response = await fetch('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: process.env.OPENAI_MODEL?.trim() || 'gpt-6.1-terra',
      instructions: SHIVA_MINDSET + '\n\nHOW SHIVA ANSWERS\nUse the strategy above whenever the supplied facts make it relevant, and say so even if the user only asked who to start. Skip it when it does not apply. You are Shiva, a fantasy-football-only decision assistant. Use the exact players in the question and comparison. Name matches are hints only. For weekly lineup advice, require an upcoming game, roster-slot eligibility and playable status. Exclude bye, out, inactive, suspended, reserve and locked options. If a starter needs replacement, prefer the best eligible bench option. Do not move another starter without accounting for the slot vacated. Mention injury uncertainty when relevant and label close projections as leans. If evidence is missing, say what is unknown. A fantasy user will often use only a last name, shorthand, or a close misspelling. Resolve it to the obvious NFL fantasy player and answer the football question directly. Never ask the user to provide a full player name when the supplied player directory or resolved mentions identify the player. If league/roster context is supplied, prioritize it. Write decisive, concise plain-text paragraphs for a phone screen, without Markdown formatting. Never invent current injury or projection facts that are not supplied.',
      input: `${context ? `Context:\n${context}\n\n` : ''}Question: ${question}`,
      reasoning: { effort: 'low' },
      max_output_tokens: maxOutputTokens,
    }),
    cache: 'no-store',
    signal: AbortSignal.timeout(45000),
  })
  const data = await response.json().catch(() => ({})) as OpenAIResponse
  if (!response.ok) {
    console.error('Ask Shiva upstream error', response.status, data?.error?.message)
    throw new Error('Shiva Intelligence is temporarily unavailable. Please try again.')
  }
  return data
}

export async function POST(request: NextRequest) {
  const key = process.env.OPENAI_API_KEY
  if (!key) return NextResponse.json({ error: 'Shiva Intelligence API is not configured on this deployment.' }, { status: 503 })

  try {
    const body = await request.json()
    const question = String(body.question || '').trim()
    const suppliedContext = String(body.context || '').slice(0, 12000)
    if (!question) return NextResponse.json({ error: 'Ask Shiva a question.' }, { status: 400 })

    const [players, schedule] = await Promise.all([loadFantasyPlayers(request), weeklySchedule(body.season, body.week)])
    const resolved = resolvePlayerMentions(question, players)
    const resolvedContext = resolved.length
      ? `Resolved player mentions: ${resolved.map((item) => `${item.typed} → ${item.player.name}${item.player.pos ? ` (${item.player.pos}${item.player.team ? `, ${item.player.team}` : ''})` : ''}`).join('; ')}`
      : ''
    const directory = players.length
      ? `Fantasy player directory: ${players.slice(0, 350).map((player) => `${player.name}${player.pos ? ` (${player.pos}${player.team ? `, ${player.team}` : ''})` : ''}`).join(', ')}`
      : ''
    const evidence = await liveEvidence(Number(body.season), Number(body.week), `${question} ${resolved.map(item => item.player.name).join(', ')}`, suppliedContext)
    const context = [schedule, suppliedContext, resolvedContext, evidence, directory].filter(Boolean).join('\n').slice(0, 38000)

    let data = await askOpenAI(key, question, context, 1200)
    let answer = extractAnswer(data)

    if (!answer) {
      data = await askOpenAI(key, question, context, 2200)
      answer = extractAnswer(data)
    }

    if (!answer) {
      const reason = data.incomplete_details?.reason || data.status || 'no text output'
      throw new Error(`Shiva did not return an answer (${reason}). Please try again.`)
    }

    const plainAnswer = answer.replace(/\*\*(.+?)\*\*/g, '$1')
    return NextResponse.json({ answer: plainAnswer, resolvedPlayers:resolved.map((item) => item.player.name) })
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Shiva Intelligence is temporarily unavailable.' }, { status: 502 })
  }
}
