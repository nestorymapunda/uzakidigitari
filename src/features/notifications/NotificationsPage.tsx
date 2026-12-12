import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import { supabase } from '../../lib/supabase'
import { formatDateTime } from '../../lib/utils'
import { Bell, Check, CheckCheck, Trash2 } from 'lucide-react'
import toast from 'react-hot-toast'
import type { Notification } from '../../lib/types'

const NOTIF_ICONS: Record<string, string> = {
  LOW_STOCK: '📦',
  TRANSFER_PENDING: '🔄',
  TRANSFER_RECEIVED: '✅',
  LARGE_SALE: '💰',
}

function NotificationCard({
  notification: n,
  onRead,
  onDelete,
}: {
  notification: Notification
  onRead: () => void
  onDelete: () => void
}) {
  const startX = useRef<number | null>(null)
  const [offset, setOffset] = useState(0)

  return (
    <div style={{ position: 'relative', overflow: 'hidden', borderRadius: 'var(--radius-md)' }}>
      <div style={{
        position: 'absolute', inset: 0, background: '#b91c1c', color: '#fff',
        display: 'flex', alignItems: 'center', paddingLeft: 16, fontWeight: 700,
      }}>
        Futa
      </div>
      <div
        style={{
          display: 'flex', gap: 14, alignItems: 'flex-start',
          padding: 16, borderRadius: 'var(--radius-md)',
          background: n.is_read ? 'var(--color-surface)' : 'var(--color-brand-alpha)',
          border: `1.5px solid ${n.is_read ? 'var(--color-border)' : 'var(--color-brand)30'}`,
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
          setOffset(delta > 0 ? Math.min(delta, 140) : 0)
        }}
        onPointerUp={() => {
          if (offset > 80) onDelete()
          startX.current = null
          setOffset(0)
        }}
        onPointerCancel={() => {
          startX.current = null
          setOffset(0)
        }}
      >
        <span style={{ fontSize: '1.25rem', flexShrink: 0 }}>{NOTIF_ICONS[n.type] ?? '🔔'}</span>
        <div style={{ flex: 1 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--color-brand)', textTransform: 'uppercase', letterSpacing: 0.5 }}>
              {NOTIF_LABELS[n.type] ?? n.type}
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
        <button className="btn btn-ghost btn-sm btn-icon" onClick={onDelete}
          title="Futa arifa" style={{ flexShrink: 0, color: 'var(--color-danger)' }}>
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
}

export function NotificationsPage() {
  const { activeBusiness } = useAuth()
  const [notifications, setNotifications] = useState<Notification[]>([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState<'ALL' | 'UNREAD'>('ALL')

  useEffect(() => {
    if (activeBusiness) loadNotifications()
  }, [activeBusiness?.id, filter])

  async function loadNotifications() {
    setLoading(true)
    let q = supabase
      .from('notifications')
      .select('*')
      .eq('business_id', activeBusiness!.id)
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
    const { error } = await supabase.from('notifications').delete().eq('id', id)
    if (error) toast.error('Imeshindwa kufuta arifa')
    else setNotifications(prev => prev.filter(item => item.id !== id))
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

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {loading ? (
          [...Array(5)].map((_, i) => (
            <div key={i} className="skeleton" style={{ height: 72, borderRadius: 'var(--radius-md)' }} />
          ))
        ) : notifications.length === 0 ? (
          <div className="empty-state" style={{ padding: '60px 0' }}>
            <div className="empty-state-icon"><Bell size={32} /></div>
            <h3>Hakuna arifa</h3>
            <p>Arifa zitaonekana hapa kuhusu stock, uhamisho, na mauzo makubwa</p>
          </div>
        ) : notifications.map(n => (
          <NotificationCard
            key={n.id}
            notification={n}
            onRead={() => markRead(n.id)}
            onDelete={() => removeNotification(n.id)}
          />
        ))}
      </div>
    </div>
  )
}
