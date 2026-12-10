import ShivaMark from './ShivaMark'

export default function ShivaLogo({ header = false }: { header?: boolean }) {
  if (!header) return <><span className="shiva-wordmark">SHIVA <span>IQ</span></span><img src="/shiva-trophy.png" alt="The Shiva trophy" /></>
  return <><ShivaMark /><span className="iq-header-type">SHIVA <b>IQ</b></span></>
}
