import { Bell, ChevronDown, LogOut, MapPin, Menu } from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { homeForRole } from '../../lib/access'
import toast from 'react-hot-toast'

export function Topbar({ onToggleSidebar, sidebarOpen }: { onToggleSidebar: () => void; sidebarOpen: boolean }) {
  const { activeBranch, branches, switchBranch, profile, activeBusiness, myMembership, signOut, user } = useAuth()
  const [branchOpen, setBranchOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const [unreadCount, setUnreadCount] = useState(0)
  const navigate = useNavigate()

  useEffect(() => {
    if (!activeBusiness) return
    loadUnreadCount()

    const channel = supabase
      .channel('notifications-topbar')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'notifications', filter: `business_id=eq.${activeBusiness.id}` },
        () => loadUnreadCount()
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'staff_messages', filter: `business_id=eq.${activeBusiness.id}` },
        payload => {
          const row = payload.new as { sender_id?: string; body?: string }
          if (row.sender_id && row.sender_id !== user?.id) {
            toast('Ujumbe mpya kwenye mazungumzo', { icon: '💬' })
            loadUnreadCount()
          }
        }
      )
      .subscribe()

    return () => { supabase.removeChannel(channel) }
  }, [activeBusiness?.id, activeBranch?.id, user?.id])

  async function loadUnreadCount() {
    if (!activeBusiness || !activeBranch) return
    const { count } = await supabase
      .from('notifications')
      .select('*', { count: 'exact', head: true })
      .eq('business_id', activeBusiness.id)
      .eq('branch_id', activeBranch.id)
      .eq('is_read', false)
    setUnreadCount(count ?? 0)
  }

  return (
    <header className="topbar">
      <button
        type="button"
        className="sidebar-toggle"
        onClick={onToggleSidebar}
        aria-label={sidebarOpen ? 'Funga menyu' : 'Fungua menyu'}
        aria-expanded={sidebarOpen}
      >
        <Menu size={20} />
      </button>
      <div className="topbar-branch" style={{ position: 'relative', flex: 1, minWidth: 0 }}>
        <button type="button" className="topbar-branch-btn" onClick={() => setBranchOpen(!branchOpen)}>
          <MapPin size={15} color="var(--color-brand-mid)" />
          <span style={{ fontSize: '0.875rem', fontWeight: 650, color: 'var(--color-text)' }}>
            {activeBranch?.name ?? 'Chagua tawi'}
          </span>
          {activeBranch?.location && (
            <span className="topbar-branch-meta">
              · {activeBranch.location}
            </span>
          )}
          <ChevronDown
            size={14}
            style={{
              color: 'var(--color-text-muted)',
              transform: branchOpen ? 'rotate(180deg)' : 'none',
              transition: 'transform 0.15s',
            }}
          />
        </button>

        {branchOpen && (
          <>
            <div style={{ position: 'fixed', inset: 0, zIndex: 48 }} onClick={() => setBranchOpen(false)} />
            <div className="topbar-menu">
              {branches.map(branch => (
                <button
                  key={branch.id}
                  type="button"
                  className={branch.id === activeBranch?.id ? 'is-active' : ''}
                  onClick={() => {
                    switchBranch(branch)
                    setBranchOpen(false)
                    navigate(homeForRole(myMembership?.role))
                  }}
                >
                  <div style={{ fontWeight: 650, fontSize: '0.875rem' }}>{branch.name}</div>
                  {branch.location && (
                    <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', marginTop: 2 }}>
                      {branch.location}
                    </div>
                  )}
                </button>
              ))}
            </div>
          </>
        )}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <button
          type="button"
          className="btn btn-ghost btn-icon"
          onClick={() => navigate('/arifa')}
          title="Arifa"
          style={{ position: 'relative' }}
        >
          <Bell size={20} />
          {unreadCount > 0 && (
            <span className="notif-dot">
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          )}
        </button>

        <div style={{ position: 'relative' }}>
          <button
            type="button"
            onClick={() => setProfileOpen(open => !open)}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              background: 'var(--color-surface-2)',
              border: '1px solid var(--color-border)',
              cursor: 'pointer',
              padding: '6px 10px 6px 6px',
              borderRadius: 12,
              transition: 'border-color 0.15s ease',
            }}
          >
            <div className="avatar">
              {(profile?.full_name ?? 'U').charAt(0).toUpperCase()}
            </div>
            <span className="topbar-user-name">
              {profile?.full_name ?? 'Mtumiaji'}
            </span>
            <ChevronDown size={14} style={{ color: 'var(--color-text-muted)' }} />
          </button>
          {profileOpen && (
            <>
              <div style={{ position: 'fixed', inset: 0, zIndex: 48 }} onClick={() => setProfileOpen(false)} />
              <div className="topbar-menu" style={{ right: 0, left: 'auto', minWidth: 180 }}>
                <button type="button" onClick={() => { setProfileOpen(false); navigate('/mipangilio') }}>
                  Akaunti yangu
                </button>
                <button type="button" onClick={() => { setProfileOpen(false); void signOut() }} style={{ color: 'var(--color-danger)', display: 'flex', alignItems: 'center', gap: 8 }}>
                  <LogOut size={14} /> Toka
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </header>
  )
}
