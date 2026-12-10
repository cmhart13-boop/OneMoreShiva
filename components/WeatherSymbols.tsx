import { weatherLabels, type WeatherKind } from '../lib/game-weather'

const displayOrder: WeatherKind[] = ['rain', 'wind', 'snow', 'cold']

// Flat, bold glyphs drawn on a 24px grid. Each sits on a colored badge (see .wx-symbol in the stylesheet).
function Glyph({ kind }: { kind: WeatherKind }) {
  const stroke = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }
  if (kind === 'rain') return <g {...stroke}>
    <path d="M7 15.5a4.2 4.2 0 0 1-.6-8.35A5.6 5.6 0 0 1 17.3 8.4 3.6 3.6 0 0 1 17 15.5Z" />
    <path d="M8.5 18.5 7.5 21M12.5 18.5 11.5 21M16.5 18.5 15.5 21" />
  </g>
  if (kind === 'wind') return <g {...stroke}>
    <path d="M3 8.5h10.2a2.7 2.7 0 1 0-2.7-2.7" />
    <path d="M3 12.5h15.2a2.7 2.7 0 1 1-2.7 2.7" />
    <path d="M3 16.5h6.5a2.4 2.4 0 1 1-2.4 2.4" />
  </g>
  if (kind === 'snow') return <g {...stroke}>
    <path d="M12 3v18M4.2 7.5l15.6 9M19.8 7.5 4.2 16.5" />
    <path d="M9.6 4.6 12 6.4l2.4-1.8M9.6 19.4 12 17.6l2.4 1.8" />
  </g>
  return <g {...stroke}>
    <path d="M10 14.2V5.5a2 2 0 1 1 4 0v8.7a4 4 0 1 1-4 0Z" />
    <circle cx="12" cy="17.2" r="1.6" fill="currentColor" stroke="none" />
    <path d="M12 9v6" />
  </g>
}

export default function WeatherSymbols({ kinds }: { kinds: WeatherKind[] }) {
  if (!kinds.length) return null
  return <span className="wx-symbols">
    {displayOrder.filter(kind => kinds.includes(kind)).map(kind =>
      <span className={`wx-condition wx-${kind}`} key={kind}>
        <svg viewBox="0 0 24 24" className="wx-symbol" aria-hidden="true" focusable="false">
          <Glyph kind={kind} />
        </svg>
        <span className="wx-label">{weatherLabels[kind]}</span>
      </span>)}
  </span>
}
