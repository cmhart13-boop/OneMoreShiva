import AccountGate from '../../components/AuthButton'
import { FeedbackTrigger } from '../../components/FeedbackProvider'

export default function SettingsPage() {
  return <main className="preferences-page">
    <header className="preferences-header"><a href="/" aria-label="Back to Home"><svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.2"><path d="m15 5-7 7 7 7" /></svg></a><h1>Settings</h1><FeedbackTrigger /></header>
    <AccountGate settingsPage />
  </main>
}
