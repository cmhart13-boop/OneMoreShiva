import { useId } from 'react'
import { weatherLabels, type WeatherKind } from '../lib/game-weather'

const displayOrder: WeatherKind[] = ['rain', 'wind', 'snow', 'cold']
const fourAcross = [6, 18, 30, 42]
const threeAcross = [12, 24, 36]

function Precipitation({ kind }: { kind: 'rain' | 'snow' }) {
  const mark = useId()
  return <>
    <defs>
      {kind === 'rain'
        ? <path id={mark} fill="currentColor" d="M0-4.4C-.9-2.6-2.65-.4-2.65 1.25a2.65 2.65 0 0 0 5.3 0C2.65-.4.9-2.6 0-4.4Z" />
        : <g id={mark} fill="none" stroke="currentColor" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round">
          {[0, 60, 120].map(angle => <path key={angle} transform={`rotate(${angle})`}
            d="M0-4.5v9M-1.4-3 0-1.8 1.4-3M-1.4 3 0 1.8 1.4 3" />)}
        </g>}
    </defs>
    <g className="wx-falling">
      {[-2, -1, 0, 1, 2, 3].map(row =>
        (row % 2 === 0 ? fourAcross : threeAcross).map(x =>
          <use key={`${row}-${x}`} href={`#${mark}`} x={x} y={6 + row * 12} />))}
    </g>
  </>
}

function Wind() {
  return <g className="wx-blowing" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
    {[-48, 0].map(offset => <path key={offset} transform={`translate(${offset} 0)`}
      d="M5 12h16q4 0 7-2h8 M1 23h8 M17 23h14q4 0 7-2h6 M7 35h12q5 0 9-2h5" />)}
  </g>
}

export default function WeatherSymbols({ kinds }: { kinds: WeatherKind[] }) {
  if (!kinds.length) return null
  return <span className="wx-symbols">
    {displayOrder.filter(kind => kinds.includes(kind)).map(kind =>
      <span className={`wx-condition wx-${kind}`} key={kind}>
        <svg viewBox="0 0 48 48" className="wx-symbol" aria-hidden="true" focusable="false">
          {kind === 'rain' || kind === 'snow' ? <><Precipitation kind={kind} />{kind==='rain'?<><path className="wx-cloud" d="M10 23a7 7 0 0 1 5-12 10 10 0 0 1 19 3 6 6 0 0 1 0 12H13Z" fill="#b9e7ff"/><path className="wx-lightning" d="M28 24 20 36h7l-4 10 13-15h-8l5-7Z" fill="#ffe16a"/></>:<><path className="wx-frost" d="M1 1h46v15l-5-8-4 5-5-7-5 9-5-8-5 5-5-7-5 10-5-6-2 8Z" fill="#e0f7ff"/><g stroke="white" strokeWidth="2.5" strokeLinecap="round">{[0,60,120].map(a=><path key={a} transform={`rotate(${a} 24 25)`} d="M24 12v26m-5-21 5 5 5-5m-10 16 5-5 5 5"/>)}</g></>}</>
            : kind === 'wind' ? <Wind />
            : <g fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
              <path d="M19 28.4V9a5 5 0 0 1 10 0v19.4a9 9 0 1 1-10 0Z M24 17v16 M33 12h4 M33 19h3" />
              <circle cx="24" cy="36" r="4" fill="currentColor" stroke="none" />
            </g>}
        </svg>
        <span className="wx-label">{weatherLabels[kind]}</span>
      </span>)}
  </span>
}
