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
  const id = useId()
  const trails = "M5 14h23a5 5 0 1 0-5-5 M4 24h34a5 5 0 1 0-5-5 M7 34h20a5 5 0 1 1-5 5"
  return <g fill="none" strokeWidth="2.5" strokeLinecap="round">
    <defs><linearGradient id={id} gradientUnits="userSpaceOnUse" x1="-14" x2="0" y1="0" y2="0">
      <stop stopColor="white" stopOpacity="0"/><stop offset=".5" stopColor="white"/><stop offset="1" stopColor="white" stopOpacity="0"/>
      <animateTransform attributeName="gradientTransform" type="translate" from="0 0" to="66 0" dur="3s" repeatCount="indefinite"/>
    </linearGradient></defs>
    <path d={trails} stroke="currentColor"/><path d={trails} stroke={`url(#${id})`}/>
  </g>
}

function Snow() {
  const id = useId()
  return <>
    <g stroke="white" fill="none" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
      {[0,60,120].map(a=><path key={a} transform={`rotate(${a} 24 26)`} d="M24 12v28m-5-23 5 5 5-5m-10 18 5-5 5 5"/>)}
    </g>
    <defs><clipPath id={id}><rect width="48" height="0"><animate attributeName="height" values="0;19;19;0" keyTimes="0;.65;.8;1" dur="5s" repeatCount="indefinite"/></rect></clipPath></defs>
    <g clipPath={`url(#${id})`}>
      <path fill="#e5f8ff" fillOpacity=".9" d="M0 0H48V18L44 9 41 14 38 5 34 9 30 4 26 8 22 4 18 10 14 5 10 13 7 7 3 18 0 15Z"/>
      <path stroke="#fff" strokeWidth=".8" fill="none" d="M2 2l6 7m-3-4 5-1M46 2l-6 7m3-4-5-1M15 0l3 8M32 0l-3 7M1 9l5 5M47 9l-5 5"/>
    </g>
  </>
}

export default function WeatherSymbols({ kinds }: { kinds: WeatherKind[] }) {
  if (!kinds.length) return null
  return <span className="wx-symbols">
    {displayOrder.filter(kind => kinds.includes(kind)).map(kind =>
      <span className={`wx-condition wx-${kind}`} key={kind}>
        <svg viewBox="0 0 48 48" className="wx-symbol" aria-hidden="true" focusable="false">
          {kind === 'rain' ? <><Precipitation kind={kind} /><path className="wx-cloud" d="M10 23a7 7 0 0 1 5-12 10 10 0 0 1 19 3 6 6 0 0 1 0 12H13Z" fill="#b9e7ff"/><path className="wx-lightning" d="M28 24 20 36h7l-4 10 13-15h-8l5-7Z" fill="#ffe16a"/></>
            : kind === 'snow' ? <Snow /> : kind === 'wind' ? <Wind />
            : <g fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
              <path d="M19 28.4V9a5 5 0 0 1 10 0v19.4a9 9 0 1 1-10 0Z M24 17v16 M33 12h4 M33 19h3" />
              <circle cx="24" cy="36" r="4" fill="currentColor" stroke="none" />
            </g>}
        </svg>
        <span className="wx-label">{weatherLabels[kind]}</span>
      </span>)}
  </span>
}
