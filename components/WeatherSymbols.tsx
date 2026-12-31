import { weatherLabels, type WeatherKind } from '../lib/game-weather'

const displayOrder: WeatherKind[] = ['rain', 'wind', 'snow', 'cold']

function WeatherIcon({ kind }: { kind: WeatherKind }) {
  return <svg viewBox="0 0 24 24" className="wx-symbol" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    {kind === 'rain' ? <>
      <path d="M6.5 13a4 4 0 0 1-.3-8A5.5 5.5 0 0 1 16.6 6a3.5 3.5 0 1 1 .9 7" />
      <path d="m8 15-1 3m6-3-1 3m6-3-1 3m-6 2-.6 1.5" />
    </> : kind === 'wind' ? <>
      <path d="M3 8h11a2.5 2.5 0 1 0-2.5-2.5M3 12h15a3 3 0 1 0-2.7-4.3M3 16h9a2.5 2.5 0 1 1-2.5 2.5" />
    </> : kind === 'snow' ? <>
      <path d="M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9" />
      <path d="m9 5 3 3 3-3M9 19l3-3 3 3M4.5 11.1l4.1-1.1-1.1-4.1m9 12.2L15.4 14l4.1-1.1M7.5 18.1l1.1-4.1-4.1-1.1m15-1.8L15.4 10l1.1-4.1" />
    </> : <>
      <path d="M10 14.5V5a3 3 0 0 1 6 0v9.5a4.5 4.5 0 1 1-6 0ZM13 8v9M19 6h2M19 10h2" />
      <circle cx="13" cy="18" r="1.5" />
    </>}
  </svg>
}

export default function WeatherSymbols({ kinds, showInactive = false }: {
  kinds: WeatherKind[]
  showInactive?: boolean
}) {
  const visible = displayOrder.filter(kind => kinds.includes(kind) || (showInactive && kind !== 'cold'))
  if (!visible.length) return null

  return <span className="wx-symbols" data-show-inactive={showInactive}>
    {visible.map(kind => {
      const active = kinds.includes(kind)
      const label = `${weatherLabels[kind]} ${active ? 'forecast alert' : 'not flagged for this game'}`
      return <span className={`wx-condition wx-${kind}`} data-active={active} role="img"
        aria-label={label} title={label} key={kind}>
        <WeatherIcon kind={kind} />
        <span className="wx-label" aria-hidden="true">{weatherLabels[kind]}</span>
      </span>
    })}
  </span>
}
