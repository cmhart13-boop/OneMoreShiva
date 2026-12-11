import { useEffect, useId, useState } from 'react'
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

function Wind({ motion }: { motion: boolean }) {
  const id = useId()
  const trails = "M7 15H29a5 5 0 1 0-5-5 M5 24H38a5 5 0 1 0-5-5 M9 33H27a5 5 0 1 1-5 5"
  return <g fill="none" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
    <defs><linearGradient id={id} gradientUnits="userSpaceOnUse" x1="-12" x2="0" y1="0" y2="0">
      <stop stopColor="white" stopOpacity="0"/><stop offset=".5" stopColor="white"/><stop offset="1" stopColor="white" stopOpacity="0"/>
      {motion && <animateTransform attributeName="gradientTransform" type="translate" from="0 0" to="62 0" dur="3s" repeatCount="indefinite"/>}
    </linearGradient></defs>
    <path d={trails} stroke="currentColor"/><path d={trails} stroke={`url(#${id})`}/>
  </g>
}

function Snow({ motion }: { motion: boolean }) {
  const id = useId()
  return <>
    <g stroke="white" fill="none" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
      {[0,60,120].map(a=><path key={a} transform={`rotate(${a} 24 26)`} d="M24 13v26m-5-21 5 5 5-5m-10 16 5-5 5 5"/>)}
    </g>
    <defs><clipPath id={id}><rect width="48" height="0">{motion && <animate attributeName="height" values="0;25;25;0" keyTimes="0;.65;.82;1" dur="5s" repeatCount="indefinite"/>}</rect></clipPath></defs>
    <g clipPath={`url(#${id})`}>
      <path fill="#e5f8ff" fillOpacity=".85" d="M0 0H48V24L44 13 41 17 38 5 34 9 30 4 26 12 22 4 18 10 14 5 10 17 7 7 3 24 0 19Z"/>
      <path stroke="#fff" strokeWidth=".8" fill="none" d="M2 2l6 7m-3-4 5-1M46 2l-6 7m3-4-5-1M15 0l3 8M32 0l-3 7M1 9l5 5M47 9l-5 5"/>
    </g>
  </>
}

export default function WeatherSymbols({ kinds }: { kinds: WeatherKind[] }) {
  const [motion, setMotion] = useState(false)
  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)')
    const sync = () => setMotion(!preference.matches)
    sync()
    preference.addEventListener('change', sync)
    return () => preference.removeEventListener('change', sync)
  }, [])
  if (!kinds.length) return null
  return <span className="wx-symbols">
    {displayOrder.filter(kind => kinds.includes(kind)).map(kind =>
      <span className={`wx-condition wx-${kind}`} key={kind}>
        <svg viewBox="0 0 48 48" className="wx-symbol" aria-hidden="true" focusable="false">
          {kind === 'rain' ? <><Precipitation kind={kind} /><path className="wx-cloud" d="M10 23a7 7 0 0 1 5-12 10 10 0 0 1 19 3 6 6 0 0 1 0 12H13Z" fill="#b9e7ff"/><path className="wx-lightning" d="M28 24 20 36h7l-4 10 13-15h-8l5-7Z" fill="#ffe16a"/></>
            : kind === 'snow' ? <Snow motion={motion} /> : kind === 'wind' ? <Wind motion={motion} />
            : <g fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
              <path d="M19 28.4V9a5 5 0 0 1 10 0v19.4a9 9 0 1 1-10 0Z M24 17v16 M33 12h4 M33 19h3" />
              <circle cx="24" cy="36" r="4" fill="currentColor" stroke="none" />
            </g>}
        </svg>
        <span className="wx-label">{weatherLabels[kind]}</span>
      </span>)}
  </span>
}
