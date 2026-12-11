import { Outlet } from 'react-router-dom'
import { Sidebar } from './Sidebar'
import { BottomNav } from './BottomNav'
import { Topbar } from './Topbar'

export function AppShell() {
  return (
    <div className="app-layout">
      <Sidebar />
      <div
        style={{
          flex: 1,
          marginLeft: 0,
          display: 'flex',
          flexDirection: 'column',
          minHeight: '100vh',
          minWidth: 0,
        }}
      >
        <Topbar />
        <main className="main-content" style={{ paddingTop: 'var(--space-6)' }}>
          <Outlet />
        </main>
      </div>
      <BottomNav />
    </div>
  )
}
