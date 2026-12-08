import AccountGate from '../../components/AuthButton'

export default function SettingsPage() {
  return <main className="preferences-page">
    <header className="preferences-header"><a href="/" aria-label="Back to Home">‹</a><h1>Settings</h1></header>
    <AccountGate settingsPage />
  </main>
}
