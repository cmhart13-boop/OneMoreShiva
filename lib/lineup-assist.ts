import type { LeagueRosterRow } from './types'

const reserveSlots = new Set(['BE', 'BN', 'BENCH', 'IR', 'RES', 'TAXI'])
const flex: Record<string, string[]> = {
  FLEX: ['RB', 'WR', 'TE'], SUPER_FLEX: ['QB', 'RB', 'WR', 'TE'], SUPERFLEX: ['QB', 'RB', 'WR', 'TE'],
  OP: ['QB', 'RB', 'WR', 'TE'], REC_FLEX: ['WR', 'TE'], WRRB_FLEX: ['RB', 'WR'],
  'RB/WR': ['RB', 'WR'], 'WR/TE': ['WR', 'TE'],
}

type ProjectedPlayer = { row: LeagueRosterRow; points: number }

export function eligible(player: LeagueRosterRow, slot: string) {
  return player.slot === slot || player.position === slot || player.eligibleSlots?.includes(slot)
    || flex[slot]?.includes(player.position ?? '')
}

// Solve minimum-cost assignment with one column per rostered player or open slot.
function assign(costs: number[][]) {
  const columns = costs[0].length
  const u = Array(costs.length + 1).fill(0)
  const v = Array(columns + 1).fill(0)
  const matched = Array(columns + 1).fill(0)
  const previous = Array(columns + 1).fill(0)

  for (let row = 1; row <= costs.length; row++) {
    matched[0] = row
    let column = 0
    const slack = Array(columns + 1).fill(Infinity)
    const visited = Array(columns + 1).fill(false)
    do {
      visited[column] = true
      const current = matched[column]
      let delta = Infinity
      let next = 0
      for (let candidate = 1; candidate <= columns; candidate++) {
        if (visited[candidate]) continue
        const reduced = costs[current - 1][candidate - 1] - u[current] - v[candidate]
        if (reduced < slack[candidate]) {
          slack[candidate] = reduced
          previous[candidate] = column
        }
        if (slack[candidate] < delta) {
          delta = slack[candidate]
          next = candidate
        }
      }
      for (let i = 0; i <= columns; i++) {
        if (visited[i]) {
          u[matched[i]] += delta
          v[i] -= delta
        } else slack[i] -= delta
      }
      column = next
    } while (matched[column] !== 0)
    do {
      const prior = previous[column]
      matched[column] = matched[prior]
      column = prior
    } while (column !== 0)
  }

  const result = Array(costs.length).fill(-1)
  for (let column = 1; column <= columns; column++) {
    if (matched[column]) result[matched[column] - 1] = column - 1
  }
  return result
}

export function analyzeLineup(slots: string[], roster: LeagueRosterRow[], projection: (row: LeagueRosterRow) => number | null | undefined,
  canMove?: (row: LeagueRosterRow) => boolean) {
  const startingSlots = slots.filter(slot => !reserveSlots.has(slot))
  if (!startingSlots.length || !roster.length) return null
  const remaining = new Map<string, LeagueRosterRow[]>()
  for (const row of roster) remaining.set(row.slot, [...(remaining.get(row.slot) ?? []), row])
  const current = startingSlots.map(slot => remaining.get(slot)?.shift())
  const currentPlayers = new Set(current)
  const pointsFor = (row?: LeagueRosterRow) => {
    if (!row) return null
    const value = projection(row)
    return typeof value === 'number' && Number.isFinite(value) ? value : null
  }
  const candidates = roster.flatMap<ProjectedPlayer>(row => {
    const points = pointsFor(row)
    return (points != null || canMove && currentPlayers.has(row)) && !['IR', 'RES', 'TAXI'].includes(row.slot)
      ? [{ row, points: points ?? 0 }] : []
  })
  if (!candidates.length) return null
  const scale = 2 * startingSlots.length + 1
  const blocked = 1e15
  const costs = startingSlots.map((slot, index) => {
    const original = current[index]
    const fixed = Boolean(canMove && original && (!canMove(original) || pointsFor(original) == null))
    return [
      ...candidates.map(({ row, points }) => {
        const same = row === original
        if (fixed ? !same : !eligible(row, slot) || (!same && canMove && (currentPlayers.has(row) || !canMove(row)))) return blocked
        return -Math.round(points * 1000) * scale - (same ? 2 : 1)
      }),
      ...startingSlots.map(() => fixed ? blocked : 0),
    ]
  })
  const picks = assign(costs)
  const rows = startingSlots.map((slot, index) => {
    const from = current[index]
    const to = candidates[picks[index]]
    return { slot, from, fromPoints: pointsFor(from), to: to?.row, toPoints: pointsFor(to?.row) }
  })
  const currentTotal = rows.some(row => row.from && row.fromPoints == null)
    ? null : rows.reduce((total, row) => total + (row.fromPoints ?? 0), 0)
  const suggestedTotal = rows.reduce((total, row) => total + (row.toPoints ?? 0), 0)
  const occupied = new Set(current.map(row => row?.playerId))
  const singleSwaps = rows.flatMap(row => {
    if (!row.from || row.fromPoints == null) return []
    const fromPoints = row.fromPoints
    return candidates.filter(candidate => !occupied.has(candidate.row.playerId)
      && eligible(candidate.row, row.slot) && candidate.points > fromPoints)
      .map(candidate => ({ slot: row.slot, from: row.from!, to: candidate.row, gain: candidate.points - fromPoints }))
  }).sort((a, b) => a.gain - b.gain)
  const missing = roster.filter(row => !['IR', 'RES', 'TAXI'].includes(row.slot) && pointsFor(row) == null).length
  return { rows, currentTotal, suggestedTotal, singleSwaps, missing, openSlots: rows.filter(row => !row.to).length }
}
