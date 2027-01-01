import { slotLabel } from './starter-order'
import type { LeagueRosterRow } from './types'

const reserveSlots = new Set(['BE', 'BN', 'BENCH', 'IR', 'IR+', 'IL', 'IL+', 'RES', 'RESERVE', 'TAXI', 'NA', 'PUP', 'NFI', 'INJURED_RESERVE', 'INJURED RESERVE'])
const knownStarterSlots = new Set(['QB', 'TQB', 'RB', 'WR', 'TE', 'RB/WR', 'WR/TE', 'W/R', 'W/T', 'W/R/T', 'FLEX', 'OP', 'SFLEX', 'DT', 'DE', 'LB', 'DL', 'CB', 'S', 'DB', 'DP', 'IDP', 'D', 'K', 'P', 'HC'])
const normalizedSlot = (slot: string) => slotLabel(String(slot ?? '').trim())

/** A real player in a real starting spot. Bench, IR and empty slots are not starters. */
export function isHomeStarter(row: LeagueRosterRow, rosterSlots: ReadonlyArray<string> = []) {
  const slot = normalizedSlot(row.slot)
  const id = String(row.playerId ?? '').trim()
  if (!slot || reserveSlots.has(slot) || !id || id === '0' || !String(row.player ?? '').trim()) return false
  const configured = rosterSlots.map(normalizedSlot).filter(value => !reserveSlots.has(value))
  return configured.length ? configured.includes(slot) : knownStarterSlots.has(slot)
}
