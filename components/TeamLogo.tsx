import type { CSSProperties } from 'react'
import { teamLogoAsset } from '../lib/team-logos'

export default function TeamLogo({ team, className, placement = 'centered', onError }: {
  team: string; className: string; placement?: 'portrait' | 'centered'; onError?: () => void
}) {
  const logo = teamLogoAsset(team)
  if (!logo) return null
  const scale = placement === 'portrait' ? logo.portraitScale : logo.centeredScale
  return <svg className={className} viewBox={logo.bounds.join(' ')}
    preserveAspectRatio={placement === 'portrait' ? 'xMidYMax meet' : 'xMidYMid meet'}
    style={{ '--team-logo-scale': scale || 1 } as CSSProperties} aria-hidden="true" focusable="false">
    <image href={logo.src} width={logo.size} height={logo.size} onError={onError} />
  </svg>
}
