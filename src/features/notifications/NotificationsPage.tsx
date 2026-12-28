import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import { supabase } from '../../lib/supabase'
import { formatDateTime } from '../../lib/utils'
import { Bell, Check, CheckCheck, Trash2 } from 'lucide-react'
import toast from 'react-hot-toast'
import { useNavigate } from 'react-router-dom'
import type { Notification } from '../../lib/types'

const NOTIF_ICONS: Record<string, string> = {
  LOW_STOCK: '📦',
  TRANSFER_PENDING: '🔄',
  TRANSFER_RECEIVED: '✅',
  LARGE_SALE: '💰',
  CHAT_MESSAGE: '💬',
}

function NotificationCard({
  notification: n,
  active,
  onOpen,
  onRead,
  onDelete,
}: {
  notification: Notification
  active: boolean
  onOpen: () => void
  onRead: () => void
  onDelete: () => void
}) {
  const startX = useRef<number | null>(null)
  const offsetRef = useRef(0)
  const [offset, setOffset] = useState(0)

  function setSwipe(next: number) {
    offsetRef.current = next
    setOffset(next)
  }

  return (
    <div className="notif-swipe">
      <div className={`notif-swipe-action ${offset < 0 ? 'is-left' : 'is-right'}`}>
        Futa
      </div>
      <div
        className="notif-swipe-card"
        style={{
          display: 'flex', gap: 14, alignItems: 'flex-start',
          padding: 16, borderRadius: 'var(--radius-md)',
          background: active ? '#f4f6f8' : '#fff',
          border: '1px solid #e6e8eb',
          borderLeft: n.is_read ? '1px solid #e6e8eb' : '4px solid #1e3a5f',
          cursor: 'pointer',
          transform: `translateX(${offset}px)`,
          position: 'relative',
          touchAction: 'pan-y',
        }}
        onPointerDown={event => {
          if ((event.target as HTMLElement).closest('button')) return
          startX.current = event.clientX
          event.currentTarget.setPointerCapture(event.pointerId)
        }}
        onPointerMove={event => {
          if (startX.current == null) return
          const delta = event.clientX - startX.current
          setSwipe(Math.max(-140, Math.min(140, delta)))
        }}
        onPointerUp={() => {
          const started = startX.current != null
          const moved = offsetRef.current
          if (Math.abs(moved) > 80) onDelete()
          else if (started && Math.abs(moved) < 8) onOpen()
          startX.current = null
          setSwipe(0)
        }}
        onPointerCancel={() => {
          startX.current = null
          setSwipe(0)
        }}
      >
        <span style={{ fontSize: '1.25rem', flexShrink: 0 }}>{NOTIF_ICONS[n.type] ?? '🔔'}</span>
        <div style={{ flex: 1 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--color-brand)', textTransform: 'uppercase', letterSpacing: 0.5 }}>
              {NOTIF_LABELS[n.type] ?? n.type}
              {!n.is_read && <span style={{ marginLeft: 8, color: '#1e3a5f', fontWeight: 700 }}>· Mpya</span>}
            </span>
            <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
              {formatDateTime(n.created_at)}
            </span>
          </div>
          <p style={{ margin: '4px 0 0', fontSize: '0.875rem', color: 'var(--color-text)' }}>{n.message}</p>
        </div>
        {!n.is_read && (
          <button className="btn btn-ghost btn-sm btn-icon" onClick={onRead}
            title="Asha arifa" style={{ flexShrink: 0, color: 'var(--color-brand)' }}>
            <Check size={16} />
          </button>
        )}
        <button
          type="button"
          className="btn btn-ghost btn-sm btn-icon"
          onClick={event => { event.stopPropagation(); onDelete() }}
          title="Futa arifa"
          aria-label="Futa arifa"
          style={{ flexShrink: 0, color: 'var(--color-danger)' }}
        >
          <Trash2 size={16} />
        </button>
      </div>
    </div>
  )
}

const NOTIF_LABELS: Record<string, string> = {
  LOW_STOCK: 'Stock Inayoisha',
  TRANSFER_PENDING: 'Uhamisho Unasubiri',
  TRANSFER_RECEIVED: 'Uhamisho Umepokelewa',
  LARGE_SALE: 'Mauzo Makubwa',
  CHAT_MESSAGE: 'Ujumbe Mpya',
}

export function NotificationsPage() {
  const { activeBusiness, activeBranch } = useAuth()
  const navigate = useNavigate()
  const [notifications, setNotifications] = useState<Notification[]>([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState<'ALL' | 'UNREAD'>('ALL')
  const [selectedId, setSelectedId] = useState<string | null>(null)

  useEffect(() => {
    if (activeBusiness && activeBranch) loadNotifications()
  }, [activeBusiness?.id, activeBranch?.id, filter])

  async function loadNotifications() {
    setLoading(true)
    let q = supabase
      .from('notifications')
      .select('*')
      .eq('business_id', activeBusiness!.id)
      .eq('branch_id', activeBranch!.id)
      .order('created_at', { ascending: false })
      .limit(50)

    if (filter === 'UNREAD') q = q.eq('is_read', false)

    const { data } = await q
    setNotifications(data ?? [])
    setLoading(false)
  }

  async function markRead(id: string) {
    await supabase.from('notifications').update({ is_read: true }).eq('id', id)
    setNotifications(prev => prev.map(n => n.id === id ? { ...n, is_read: true } : n))
  }

  async function removeNotification(id: string) {
    const { error } = await supabase.rpc('fn_delete_notification', { p_id: id })
    if (error) toast.error('Imeshindwa kufuta arifa')
    else {
      setNotifications(prev => prev.filter(item => item.id !== id))
      setSelectedId(current => current === id ? null : current)
    }
  }

  function openNotification(id: string) {
    setSelectedId(id)
    const item = notifications.find(entry => entry.id === id)
    if (item && !item.is_read) markRead(id)
    if (item?.type === 'CHAT_MESSAGE') navigate('/mazungumzo')
  }

  async function markAllRead() {
    const unread = notifications.filter(n => !n.is_read)
    if (unread.length === 0) return
    const { error } = await supabase.from('notifications')
      .update({ is_read: true })
      .in('id', unread.map(n => n.id))
    if (error) toast.error('Hitilafu imetokea')
    else {
      toast.success('Arifa zote zimeashwa')
      setNotifications(prev => prev.map(n => ({ ...n, is_read: true })))
    }
  }

  const unreadCount = notifications.filter(n => !n.is_read).length
  const selected = notifications.find(item => item.id === selectedId) ?? null

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Arifa</h1>
          <p className="page-subtitle">
            {unreadCount > 0 ? `${unreadCount} arifa mpya` : 'Hakuna arifa mpya'}
          </p>
        </div>
        {unreadCount > 0 && (
          <button className="btn btn-secondary" onClick={markAllRead}>
            <CheckCheck size={16} /> Asha Zote
          </button>
        )}
      </div>

      <div style={{ display: 'flex', gap: 4, marginBottom: 20 }}>
        {(['ALL', 'UNREAD'] as const).map(f => (
          <button key={f} className={`btn ${filter === f ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setFilter(f)}>
            {f === 'ALL' ? 'Zote' : 'Ambazo Hazijasomwa'}
            {f === 'UNREAD' && unreadCount > 0 && (
              <span style={{ marginLeft: 6, background: '#fff', color: 'var(--color-brand)', borderRadius: 100, padding: '0 6px', fontSize: '0.75rem', fontWeight: 700 }}>
                {unreadCount}
              </span>
            )}
          </button>
        ))}
      </div>

      <div className={`message-shell ${selected ? 'message-open' : ''}`}>
        <div className="message-list">
          {loading ? (
            [...Array(5)].map((_, i) => (
              <div key={i} className="skeleton" style={{ height: 72, borderRadius: 'var(--radius-md)', margin: 8 }} />
            ))
          ) : notifications.length === 0 ? (
            <div className="empty-state" style={{ padding: '60px 0' }}>
              <div className="empty-state-icon"><Bell size={32} /></div>
              <h3>Hakuna arifa</h3>
              <p>Arifa zitaonekana hapa kuhusu stock, uhamisho, mauzo makubwa, na ujumbe mpya</p>
            </div>
          ) : notifications.map(n => (
            <NotificationCard
              key={n.id}
              notification={n}
              active={n.id === selectedId}
              onOpen={() => openNotification(n.id)}
              onRead={() => markRead(n.id)}
              onDelete={() => removeNotification(n.id)}
            />
          ))}
        </div>
        <div className="message-reader">
          {selected ? (
            <>
              <div className="notif-reader-bar">
                <button type="button" className="message-back" onClick={() => setSelectedId(null)}>Rudi</button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => removeNotification(selected.id)}
                  style={{ color: 'var(--color-danger)' }}
                >
                  <Trash2 size={15} /> Futa
                </button>
              </div>
              <div className="message-reader-kicker">{NOTIF_LABELS[selected.type] ?? selected.type}</div>
              <div className="message-reader-time">{formatDateTime(selected.created_at)}</div>
              <div className="chat-bubbles">
                <div className="bubble bubble-theirs">
                  <p>{selected.message}</p>
                  <span>{formatDateTime(selected.created_at)}</span>
                </div>
              </div>
            </>
          ) : (
            <div className="message-placeholder">
              <Bell size={28} />
              <p>Chagua arifa ili kuisoma</p>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
