import { useState } from 'react'
import { Outlet } from 'react-router-dom'
import { Sidebar } from './Sidebar'
import { Topbar } from './Topbar'
import { useAuth } from '../../contexts/AuthContext'

export function AppShell() {
  const { activeBranch } = useAuth()
  const [open, setOpen] = useState(() => window.innerWidth > 1024)

  function closeOnMobile() {
    if (window.innerWidth <= 1024) setOpen(false)
  }

  return (
    <div className={`app-layout ${open ? 'sidebar-open' : ''}`}>
      <button
        type="button"
        className="sidebar-backdrop"
        aria-label="Funga menyu"
        onClick={() => setOpen(false)}
      />
      <Sidebar open={open} onNavigate={closeOnMobile} />
      <div className="app-main">
        <Topbar onToggleSidebar={() => setOpen(value => !value)} sidebarOpen={open} />
        <main className="main-content">
          <Outlet key={activeBranch?.id ?? 'no-branch'} />
        </main>
      </div>
    </div>
  )
}
