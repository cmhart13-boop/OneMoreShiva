// Default: stacked wordmark + full-size trophy, used by the launch splash (unchanged).
// `compact`: horizontal header logo (small trophy icon, then the wordmark), Home header only.
export default function ShivaLogo({ compact = false }: { compact?: boolean }) {
  if (compact) {
    return <>
      <svg className="shiva-mark" viewBox="0 0 32 40" role="img" aria-label="The Shiva trophy" focusable="false"><path d="M8 3h16v10c0 5.5-3.6 9.4-8 9.4S8 18.5 8 13V3Z" fill="currentColor"/><path d="M8 6H3c0 5 2 8.2 5.6 9M24 6h5c0 5-2 8.2-5.6 9" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"/><path d="M14.4 22v5h3.2v-5z" fill="currentColor"/><path d="M10 28h12l1.6 5H8.4z" fill="currentColor"/><rect x="7" y="34" width="18" height="4" rx="1.2" fill="currentColor"/></svg>
      <span className="shiva-wordmark">SHIVA <span>IQ</span></span>
    </>
  }
  return <>
    <span className="shiva-wordmark">SHIVA <span>IQ</span></span>
    <img src="/shiva-trophy.png" alt="The Shiva trophy" />
  </>
}
