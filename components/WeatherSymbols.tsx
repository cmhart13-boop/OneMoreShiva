import { useId } from 'react'
import { weatherLabels, type WeatherKind } from '../lib/game-weather'

export default function WeatherSymbols({ kinds }: { kinds: WeatherKind[] }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '')
  return (
    <span
      className="wx-symbols"
      role="img"
      aria-label={kinds.map((k) => weatherLabels[k]).join(', ') || 'No weather alerts'}
    >
      {(['rain', 'wind', 'snow'] as const).map((kind) => {
        const active = kinds.includes(kind),
          gradient = `wx-${id}-${kind}`
        return (
          <svg
            key={kind}
            viewBox="0 0 28 28"
            className={`wx-symbol wx-${kind} ${active ? 'wx-on' : ''}`}
            aria-hidden="true"
          >
            <defs>
              <linearGradient id={gradient} x1="0" x2=".85" y1="0" y2="1" gradientUnits="objectBoundingBox">
                <stop stopColor="white" />
                <stop offset=".48" stopColor="currentColor" />
                <stop offset="1" stopColor={active ? '#4277ad' : 'currentColor'} />
              </linearGradient>
            </defs>
            {kind === 'rain' &&
              [0, 1, 2, 3, 4].map((n) => (
                <g key={n} className="wx-motion" style={{ animationDelay: `-${n * 0.31}s` }}>
                  <path
                    fill={`url(#${gradient})`}
                    d={`M${4 + n * 4.8} ${[7, 14, 4, 18, 10][n]}q1 4 -1.3 6q-3 1.5 -2.7 -1q.2 -1.8 4 -5z`}
                  />
                </g>
              ))}
            {kind === 'wind' &&
              [
                'M2 9h14c5 0 5-6 1-6-1.6 0-2.4 1.1-2.4 2.1',
                'M3 14h18c5 0 5-5 2-5',
                'M5 19h10c4 0 4 5 1 5-1.2 0-2-.7-2-1.5',
              ].map((d, n) => (
                <path
                  className="wx-motion"
                  style={{ animationDelay: `-${n * 0.45}s` }}
                  key={d}
                  d={d}
                  fill="none"
                  stroke={`url(#${gradient})`}
                  strokeWidth="1.8"
                  strokeLinecap="round"
                />
              ))}
            {kind === 'snow' &&
              [
                [8, 7, 0.72],
                [21, 13, 0.56],
                [11, 22, 0.52],
              ].map(([x, y, s], n) => (
                <g key={n} className="wx-motion" style={{ animationDelay: `-${n * 0.72}s` }}>
                  <g
                    transform={`translate(${x} ${y}) scale(${s})`}
                    stroke={`url(#${gradient})`}
                    strokeWidth="1.65"
                    fill="none"
                    strokeLinecap="round"
                  >
                    {[0, 60, 120, 180, 240, 300].map((a) => (
                      <path key={a} transform={`rotate(${a})`} d="M0 0v-6m-2 2 2 1 2-1" />
                    ))}
                  </g>
                </g>
              ))}
          </svg>
        )
      })}
    </span>
  )
}
