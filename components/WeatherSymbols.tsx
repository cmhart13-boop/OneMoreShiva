'use client'

import { useId } from 'react'
import { weatherLabels, type WeatherKind } from '../lib/game-weather'
import styles from './WeatherSymbols.module.css'

const displayOrder: WeatherKind[] = ['rain', 'wind', 'snow', 'cold']
const crystalArms = [0, 60, 120, 180, 240, 300]
const crystalBranch = 'M15 13V8.8l-3.1-2.1a1.05 1.05 0 0 1 1.2-1.7L15 6.3V2.5a1 1 0 0 1 2 0v3.8L18.9 5a1.05 1.05 0 1 1 1.2 1.7L17 8.8V13Z'
const gusts = 'M3 9h15a3.5 3.5 0 1 0-3.5-3.5M3 15h21a3 3 0 1 0-3-3M4 21h11a3.5 3.5 0 1 1-3.5 3.5'
const cloud = 'M8 17.5a5.5 5.5 0 0 1-.8-10.9 7.1 7.1 0 0 1 13.4-.8 5.9 5.9 0 1 1 3.1 11.7Z'

/** Every material inherits the existing badge color, including its light-theme variation. */
function IconMaterials({ id }: { id: string }) {
  return <defs>
    <linearGradient id={`${id}-body`} x1="0" y1="0" x2=".8" y2="1">
      <stop stopColor="white" stopOpacity=".94" />
      <stop offset=".34" stopColor="currentColor" />
      <stop offset=".7" stopColor="currentColor" stopOpacity=".78" />
      <stop offset="1" stopColor="#061b22" stopOpacity=".75" />
    </linearGradient>
    <linearGradient id={`${id}-glass`} x1="0" y1="0" x2="1" y2="1">
      <stop stopColor="white" stopOpacity=".78" />
      <stop offset=".42" stopColor="currentColor" stopOpacity=".34" />
      <stop offset="1" stopColor="currentColor" stopOpacity=".12" />
    </linearGradient>
  </defs>
}

function WeatherIcon({ kind, id }: { kind: WeatherKind; id: string }) {
  const body = `url(#${id}-body)`
  const glass = `url(#${id}-glass)`

  return <svg viewBox="0 0 32 32" className={`wx-symbol ${styles.icon}`} fill="none"
    aria-hidden="true" focusable="false">
    <IconMaterials id={id} />
    {kind === 'rain' ? <g className={styles.cloud}>
      <path d={cloud} fill="currentColor" opacity=".22" transform="translate(0 1.4)" />
      <path d={cloud} fill={body} />
      <path d="M5.3 11.7a3.3 3.3 0 0 1 3.4-3M10.4 7.2a4.5 4.5 0 0 1 7.6-.3"
        stroke="white" strokeOpacity=".78" strokeWidth="1.1" strokeLinecap="round" />
      <path d="M7 16.2h17" stroke="currentColor" strokeWidth="1.1" opacity=".45" strokeLinecap="round" />
    </g> : kind === 'wind' ? <g className={styles.gust} strokeLinecap="round">
      <path d={gusts} stroke="currentColor" strokeWidth="3.3" opacity=".23" transform="translate(0 1.2)" />
      <path d={gusts} stroke={body} strokeWidth="3.1" />
      <path d={gusts} stroke="white" strokeOpacity=".66" strokeWidth=".65" transform="translate(0 -.65)" />
    </g> : kind === 'snow' ? <g className={styles.crystal}>
      <g transform="translate(0 1.25)" fill="currentColor" opacity=".3">
        {crystalArms.map(angle => <path key={angle} d={crystalBranch} transform={`rotate(${angle} 16 13)`} />)}
      </g>
      <g fill={body}>
        {crystalArms.map(angle => <path key={angle} d={crystalBranch} transform={`rotate(${angle} 16 13)`} />)}
      </g>
      <g stroke="white" strokeOpacity=".8" strokeWidth=".65" strokeLinecap="round">
        {crystalArms.map(angle => <path key={angle} d="M15.5 3.2v7M12.7 5.7l2.8 2" transform={`rotate(${angle} 16 13)`} />)}
      </g>
      <path d="m16 10.7 2 2.3-2 2.3-2-2.3Z" fill="white" fillOpacity=".85" />
      <path d="M12.1 3.1c.7-1.3 1.7-.6 2.2-1.2.8-1.2 2.4-1 3.1.1 1.1-.4 2 .2 2.3 1.3-.9.8-1.9.5-2.9.7-1.8.4-3.1.5-4.7-.9Z"
        fill="white" fillOpacity=".85" />
    </g> : <g className={styles.iceCube} strokeLinejoin="round">
      <path d="m5 10 11-6.5L27 10v14L16 30 5 24Z" fill="currentColor" opacity=".18" />
      <path d="m5 8.5 11-6L27 8.5l-11 6Z" fill={body} />
      <path d="m5 8.5 11 6v14L5 22.5Z" fill={glass} />
      <path d="m16 14.5 11-6v14l-11 6Z" fill="currentColor" fillOpacity=".34" />
      <path d="m5 8.5 11-6L27 8.5v14l-11 6-11-6Zm0 0 11 6 11-6M16 14.5v14"
        stroke="currentColor" strokeWidth="1.25" />
      <path d="m6.2 8.6 9.8-5.2 8.5 4.7M6.4 10.5v10.9l7.8 4.2M17.2 15.4l8.2-4.6"
        stroke="white" strokeOpacity=".85" strokeWidth=".9" strokeLinecap="round" />
      <path d="m9 15 4 2.2m-2-4.3v6.5m-1.7-5.2 3.3 4.1m-3.4-2.2 3.4-.1"
        stroke="white" strokeOpacity=".72" strokeWidth=".8" strokeLinecap="round" />
      <path d="m21 14 3-1.7v5L21 19Z" fill="white" fillOpacity=".16" />
    </g>}
  </svg>
}

function RainScene({ id }: { id: string }) {
  return <>
    <defs>
      <linearGradient id={`${id}-water`} x1="0" y1="0" x2="1" y2="1">
        <stop stopColor="white" stopOpacity=".95" />
        <stop offset=".4" stopColor="currentColor" stopOpacity=".95" />
        <stop offset="1" stopColor="currentColor" stopOpacity=".3" />
      </linearGradient>
    </defs>
    <g className={styles.puddle}>
      <ellipse cx="16" cy="46" rx="14" ry="2.6" fill="currentColor" fillOpacity=".2" />
      <ellipse cx="16" cy="45.5" rx="12.5" ry="1.9" fill={`url(#${id}-water)`} fillOpacity=".5" />
      <path d="M6 45.2c3-1.1 8-1.3 12-.6" stroke="white" strokeOpacity=".66" strokeWidth=".65" strokeLinecap="round" />
    </g>
    {[8, 16, 24].map((x, index) => <g key={x} className={styles.rainTrack} data-particle={index}>
      <g transform={`translate(${x} 19)`}>
        <g className={styles.rainDrop}>
          <path d="M0-3C-.9-1.6-1.8-.3-1.8 1a1.8 1.8 0 0 0 3.6 0C1.8-.3.9-1.6 0-3Z" fill={`url(#${id}-water)`} />
          <path d="M-.7-.1c-.3.6-.3 1.1 0 1.5" stroke="white" strokeOpacity=".8" strokeWidth=".55" strokeLinecap="round" />
        </g>
      </g>
      <g transform={`translate(${x} 44.5)`}>
        <g className={styles.splash} fill={`url(#${id}-water)`}>
          <ellipse cx="-3.2" cy="-2.2" rx=".8" ry="1.4" transform="rotate(-30 -3.2 -2.2)" />
          <ellipse cx="3.2" cy="-2" rx=".7" ry="1.3" transform="rotate(30 3.2 -2)" />
          <circle cy="-3.8" r=".65" />
        </g>
        <ellipse className={styles.ripple} rx="3.4" ry=".8" stroke="currentColor" strokeWidth=".7" />
      </g>
    </g>)}
  </>
}

function SnowScene({ id }: { id: string }) {
  return <>
    <defs>
      <linearGradient id={`${id}-snowbank`} x1="0" y1="0" x2="0" y2="1">
        <stop stopColor="white" stopOpacity=".53" />
        <stop offset=".2" stopColor="currentColor" stopOpacity=".35" />
        <stop offset="1" stopColor="currentColor" stopOpacity=".07" />
      </linearGradient>
    </defs>
    <g className={styles.snowbank}>
      <path d="M0 29c4-4 7-1 10-3 3-3 6 0 9-1 5-2 9 1 13 0v24H0Z" fill={`url(#${id}-snowbank)`} />
      <path d="M0 29c4-4 7-1 10-3 3-3 6 0 9-1 5-2 9 1 13 0" stroke="white" strokeOpacity=".73" strokeWidth="1.4" strokeLinecap="round" />
      <path d="M3 34c6-2 8 .3 13-1M23 29l5 .5" stroke="currentColor" strokeOpacity=".36" strokeWidth=".7" strokeLinecap="round" />
    </g>
    {[7, 15, 25, 20].map((x, index) => <g key={x} transform={`translate(${x} 20)`}>
      <g className={styles.snowParticle} data-particle={index}>
        <path d="M-1.9 0h3.8M0-1.9v3.8M-1.35-1.35l2.7 2.7m-2.7 0 2.7-2.7"
          stroke="currentColor" strokeWidth=".85" strokeLinecap="round" />
        <circle r=".55" fill="white" fillOpacity=".8" />
      </g>
    </g>)}
  </>
}

function WindScene({ id }: { id: string }) {
  return <>
    <defs>
      <linearGradient id={`${id}-leaf`} x1="0" y1="0" x2="1" y2="1">
        <stop stopColor="white" stopOpacity=".88" />
        <stop offset=".45" stopColor="currentColor" />
        <stop offset="1" stopColor="currentColor" stopOpacity=".3" />
      </linearGradient>
    </defs>
    <g className={styles.leaf}>
      <path d="M-4.1 1.5C-4.8-2.8-.5-4.9 4.5-2.6 4.1 2.3.8 4.6-4.1 1.5Z" fill="currentColor" opacity=".18" transform="translate(0 .9)" />
      <path d="M-4.1 1.5C-4.8-2.8-.5-4.9 4.5-2.6 4.1 2.3.8 4.6-4.1 1.5Z" fill={`url(#${id}-leaf)`} />
      <path d="M-4.9 2.6 2.9-1.5" stroke="currentColor" strokeWidth=".75" strokeLinecap="round" />
      <path d="m-3.3.9 5.7-2.8" stroke="white" strokeOpacity=".77" strokeWidth=".55" strokeLinecap="round" />
    </g>
  </>
}

function FrostScene({ id }: { id: string }) {
  return <>
    <defs>
      <linearGradient id={`${id}-frost`} x1="0" y1="1" x2=".8" y2="0">
        <stop stopColor="currentColor" stopOpacity=".27" />
        <stop offset=".48" stopColor="white" stopOpacity=".04" />
        <stop offset="1" stopColor="white" stopOpacity=".37" />
      </linearGradient>
    </defs>
    <g className={styles.frostGlass}>
      <rect x=".7" y=".7" width="30.6" height="47.6" rx="7" fill={`url(#${id}-frost)`} />
      <path d="M2 32V8a6 6 0 0 1 6-6h12M30 17v24a6 6 0 0 1-6 6" stroke="white" strokeOpacity=".4" strokeWidth=".6" strokeLinecap="round" />
    </g>
    <g className={styles.frostLeft}>
      <path d="M0 49V4l3 5-1 5 3 6-2 6 4 7-3 5 4 11Z" fill={`url(#${id}-frost)`} />
      <path d="m1 45 4-6-2-7 2-7-3-8M2 41l4 3m-3-8 4-2m-4-4-2-3m3-4 3-2m-5-7L1 11"
        stroke="currentColor" strokeOpacity=".75" strokeWidth=".65" strokeLinecap="round" strokeLinejoin="round" />
      <path d="m1 44 2-3m-.7-9.5 2-6" stroke="white" strokeOpacity=".8" strokeWidth=".55" strokeLinecap="round" />
    </g>
    <g className={styles.frostRight}>
      <path d="M32 49V0l-4 7 2 7-3 6 3 9-4 7 3 5-5 8Z" fill={`url(#${id}-frost)`} />
      <path d="m31 47-3-9 2-8-2-9 2-7-1-7m0 34-3 2m3-8 3-2m-3-9-3-3m3-4 3-2M29 9l-3-3"
        stroke="currentColor" strokeOpacity=".7" strokeWidth=".65" strokeLinecap="round" strokeLinejoin="round" />
      <path d="m29 38 1-8m-.7-15.5 1-3" stroke="white" strokeOpacity=".8" strokeWidth=".55" strokeLinecap="round" />
    </g>
    <path className={styles.frostGlimmer} d="M6 6h4M8 4v4m15 21h3m-1.5-1.5v3" stroke="white" strokeWidth=".75" strokeLinecap="round" />
  </>
}

/** Decorative layers never affect the badge's existing flex sizing or accessible label. */
function WeatherBadge({ kind, active }: { kind: WeatherKind; active: boolean }) {
  const id = `wx-${useId().replace(/:/g, '')}`
  const label = `${weatherLabels[kind]} ${active ? 'forecast alert' : 'not flagged for this game'}`

  return <span className={`wx-condition wx-${kind} ${styles.badge}`} data-active={active}
    role="img" aria-label={label} title={label}>
    <WeatherIcon kind={kind} id={`${id}-icon`} />
    <span className={styles.surface} aria-hidden="true">
      <svg className={styles.scene} viewBox="0 0 32 49" preserveAspectRatio="none" fill="none" focusable="false">
        {kind === 'rain' ? <RainScene id={id} /> : kind === 'snow' ? <SnowScene id={id} />
          : kind === 'wind' ? <WindScene id={id} /> : <FrostScene id={id} />}
      </svg>
    </span>
    <span className={`wx-label ${styles.label}`} aria-hidden="true">{weatherLabels[kind]}</span>
  </span>
}

export default function WeatherSymbols({ kinds, showInactive = false }: {
  kinds: WeatherKind[]
  showInactive?: boolean
}) {
  const visible = displayOrder.filter(kind => kinds.includes(kind) || (showInactive && kind !== 'cold'))
  if (!visible.length) return null

  return <span className="wx-symbols" data-show-inactive={showInactive}>
    {visible.map(kind => <WeatherBadge key={kind} kind={kind} active={kinds.includes(kind)} />)}
  </span>
}
