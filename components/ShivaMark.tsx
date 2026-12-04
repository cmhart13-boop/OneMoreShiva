import { useId } from 'react'

export default function ShivaMark({ className = '' }: { className?: string }) {
  const filter = useId()
  return <svg className={`shiva-mark ${className}`} viewBox="240 10 780 1230" aria-hidden="true" focusable="false">
    <defs>
      <filter id={filter} colorInterpolationFilters="sRGB">
        <feColorMatrix type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  .333 .333 .333 0 0" result="luminance" />
        <feComponentTransfer in="luminance" result="alpha">
          <feFuncA type="table" tableValues="0 0 0 .18 .55 .85 1 1 1 1" />
        </feComponentTransfer>
        <feComposite in="SourceGraphic" in2="alpha" operator="in" />
      </filter>
    </defs>
    <image href="/shiva-trophy.png" width="1254" height="1254" filter={`url(#${filter})`} />
  </svg>
}
