// Default: stacked wordmark + full-size trophy, used by the launch splash (unchanged).
// `compact`: horizontal header logo (small trophy icon, then the wordmark), Home header only.
export default function ShivaLogo({ compact = false }: { compact?: boolean }) {
  if (compact) {
    return <>
      <img src="/shiva-logo-header.webp" width="122" height="192" alt="The Shiva trophy" />
      <span className="shiva-wordmark">SHIVA <span>IQ</span></span>
    </>
  }
  return <>
    <span className="shiva-wordmark">SHIVA <span>IQ</span></span>
    <img src="/shiva-trophy.png" alt="The Shiva trophy" />
  </>
}
