// The full-size trophy is used on the launch splash. `compact` is a small, sharp copy for the Home header only.
export default function ShivaLogo({ compact = false }: { compact?: boolean }) {
  return <>
    <span className="shiva-wordmark">SHIVA <span>IQ</span></span>
    {compact
      ? <img src="/shiva-logo-header.webp" width="112" height="176" alt="The Shiva trophy" />
      : <img src="/shiva-trophy.png" alt="The Shiva trophy" />}
  </>
}
