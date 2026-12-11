export default function ShivaLogo({ header = false }: { header?: boolean }) {
  if (!header) return <><span className="shiva-wordmark">SHIVA <span>IQ</span></span><img src="/shiva-trophy.png" alt="The Shiva trophy" /></>
  return <span className="shiva-lockup">
    <img className="shiva-lockup-trophy" src="/shiva-trophy-header.png" width="180" height="288" alt="" aria-hidden="true" />
    <span className="iq-header-type">SHIVA <b>IQ</b></span>
  </span>
}
