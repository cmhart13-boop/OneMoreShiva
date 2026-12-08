export function slotLabel(slot: string) {
  const label = slot.toUpperCase()
  if (label === 'DST' || label === 'DEF' || label === 'D/ST') return 'D'
  if (label === 'BN') return 'BE'
  if (label === 'SUPER_FLEX' || label === 'SUPERFLEX') return 'SFLEX'
  if (label === 'REC_FLEX' || label === 'WRRB_FLEX') return 'FLEX'
  return label
}


const starterOrder = ['QB', 'TQB', 'RB', 'WR', 'TE', 'RB/WR', 'WR/TE', 'FLEX', 'OP', 'SFLEX']

export function compareStarterSlots(left: string, right: string) {
  return rank(left) - rank(right)
}

function rank(slot: string) {
  const label = slotLabel(slot)
  if (label === 'D') return starterOrder.length + 1
  if (label === 'K') return starterOrder.length + 2
  const index = starterOrder.indexOf(label)
  return index < 0 ? starterOrder.length : index
}
