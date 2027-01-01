export type LineupOption = { name: string; pos: string; value: number }

const FLEX: Record<string, string[]> = {
  'RB/WR': ['RB', 'WR'], 'W/R': ['RB', 'WR'], WRRB_FLEX: ['RB', 'WR'],
  'WR/TE': ['WR', 'TE'], 'W/T': ['WR', 'TE'], REC_FLEX: ['WR', 'TE'],
  FLEX: ['RB', 'WR', 'TE'], 'W/R/T': ['RB', 'WR', 'TE'],
  OP: ['QB', 'RB', 'WR', 'TE'], SFLEX: ['QB', 'RB', 'WR', 'TE'], SUPER_FLEX: ['QB', 'RB', 'WR', 'TE'], 'Q/W/R/T': ['QB', 'RB', 'WR', 'TE'],
  DST: ['DST'], DEF: ['DST'], 'D/ST': ['DST'], D: ['DST'], TQB: ['QB'],
}
const accepts = (slot: string) => FLEX[slot.toUpperCase()] ?? [slot.toUpperCase()]

/** The lineup a good manager would set. Narrow slots fill first, so flex spots get the best player left over. */
export function bestLineup(slots: string[], options: LineupOption[]) {
  const left = [...options].sort((a, b) => b.value - a.value)
  const starters: LineupOption[] = []
  for (const slot of [...slots].sort((a, b) => accepts(a).length - accepts(b).length)) {
    const index = left.findIndex(item => accepts(slot).includes(item.pos))
    if (index >= 0) starters.push(...left.splice(index, 1))
  }
  return { starters, total: starters.reduce((sum, item) => sum + item.value, 0) }
}

/** Would this player really start for that team, for whom, and how much would he add? Counts the whole roster, bench included. */
export function lineupGain(slots: string[], options: LineupOption[], extra: LineupOption) {
  const before = bestLineup(slots, options)
  const after = bestLineup(slots, [...options, extra])
  if (!after.starters.includes(extra)) return null
  const replaced = before.starters.find(item => !after.starters.includes(item)) ?? null
  return { gain: after.total - before.total, replaced }
}
