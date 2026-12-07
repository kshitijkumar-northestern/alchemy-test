import { lazy, Suspense } from 'react'
import { Routes, Route } from 'react-router-dom'
import { AppShell } from './components/layout/AppShell.jsx'
import { ChatPage } from './pages/ChatPage.jsx'
import { AboutPage } from './pages/AboutPage.jsx'
import { HistoryPage } from './pages/HistoryPage.jsx'
import './styles/app.css'

// Recharts is the heaviest dependency; load it only when Analytics opens.
const AnalyticsPage = lazy(() => import('./pages/AnalyticsPage.jsx'))

const analytics = (
  <Suspense fallback={<div className="page"><div className="panel skeleton skeleton--summary" /></div>}>
    <AnalyticsPage />
  </Suspense>
)

function App() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route path="/" element={<ChatPage />} />
        <Route path="/history" element={<HistoryPage />} />
        <Route path="/analytics" element={analytics} />
        <Route path="/pairs" element={analytics} />
        <Route path="/financials" element={analytics} />
        <Route path="/about" element={<AboutPage />} />
      </Route>
    </Routes>
  )
}

export default App
