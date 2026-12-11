export type LivePlayerDetail = {
  season: number; week: number; team: string; pos: string; injuryStatus: string
  percentOwned: number | null; projectedPoints: number | null; currentOpponent: string
  seasonPoints: number | null; livePoints: number | null; ppg: number | null; games: number
  floor: number | null; ceiling: number | null; rate15: number | null; boom25: number | null; bust10: number | null; recent: number | null
  gameLog: Array<{ week: number; opponent: string; points: number | null; statLine: string; status: string }>
}
