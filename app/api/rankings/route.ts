import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { NextRequest, NextResponse } from 'next/server'
import { normalizeName, numberOrNull, parseCsv } from '../../../lib/csv'
import { espnSeasonAndWeek, getEspnFantasyPlayers } from '../../../lib/espnPlayers'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const csv = await readFile(path.join(process.cwd(), 'current_rankings.csv'), 'utf8').catch(() => '')
  const rankedRows = parseCsv(csv).map((row, index) => ({ name: row.player_name, key: normalizeName(row.player_name || ''), team: row.team || '', bye: numberOrNull(row.bye), pos: (row.position || '').toUpperCase(), posRank: numberOrNull(row.position_rank), adp: numberOrNull(row.adp), consensusAdp: numberOrNull(row.consensus_adp), rank: numberOrNull(row.overall_rank) ?? index + 1 })).filter((row) => row.name)
  const rankedByName = new Map(rankedRows.map((row) => [row.key, row]))
  try {
    const seasonParam = Number(request.nextUrl.searchParams.get('season'))
    const weekParam = Number(request.nextUrl.searchParams.get('week'))
    const hasSeason = seasonParam >= 2000 && Number.isInteger(seasonParam)
    const hasWeek = weekParam >= 1 && weekParam <= 18 && Number.isInteger(weekParam)
    const current = hasSeason && hasWeek ? null : await espnSeasonAndWeek()
    const season = hasSeason ? seasonParam : current?.season ?? 2026
    const week = hasWeek ? weekParam : current?.season === season ? current.week : 0
    const espnPlayers = await getEspnFantasyPlayers(season, week)
    const ordered = [...espnPlayers].sort((a, b) => (b.projectedPoints ?? -Infinity) - (a.projectedPoints ?? -Infinity)
      || (b.percentOwned ?? -1) - (a.percentOwned ?? -1) || a.name.localeCompare(b.name))
    const positionRanks = new Map<string, number>()
    const players = ordered.map((espn, index) => {
      const ranked = rankedByName.get(normalizeName(espn.name))
      const posRank = (positionRanks.get(espn.pos) ?? 0) + 1
      positionRanks.set(espn.pos, posRank)
      return {
        ...espn,
        espnId: espn.id,
        bye: ranked?.bye ?? null,
        adp: ranked?.adp ?? null,
        consensusAdp: ranked?.consensusAdp ?? null,
        rank: index + 1,
        posRank,
      }
    })
    return NextResponse.json({ players, season, week })
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'ESPN player data is unavailable.' }, { status: 502 })
  }
}
