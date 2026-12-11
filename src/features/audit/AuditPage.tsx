import { useEffect, useState } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import { supabase } from '../../lib/supabase'
import { formatDateTime } from '../../lib/utils'
import { Shield, Search } from 'lucide-react'


const ACTION_COLORS: Record<string, string> = {
  SALE_CREATED: '#0A5C45',
  RECEIPT_VOIDED: '#DC2626',
  TRANSFER_APPROVED: '#2563EB',
  TRANSFER_RECEIVED: '#0F766E',
  PRICE_CHANGED: '#D97706',
  PRODUCT_ADDED: '#059669',
  PRODUCT_DELETED: '#DC2626',
  EXPENSE_RECORDED: '#F59E0B',
}

export function AuditPage() {
  const { activeBusiness } = useAuth()
  const [logs, setLogs] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')

  useEffect(() => {
    if (activeBusiness) loadLogs()
  }, [activeBusiness?.id])

  async function loadLogs() {
    setLoading(true)
    const { data } = await supabase
      .from('audit_logs')
      .select('*, profiles(full_name)')
      .eq('business_id', activeBusiness!.id)
      .order('created_at', { ascending: false })
      .limit(100)
    setLogs(data ?? [])
    setLoading(false)
  }

  const filtered = logs.filter(l =>
    l.action.toLowerCase().includes(search.toLowerCase()) ||
    (l.profiles?.full_name ?? '').toLowerCase().includes(search.toLowerCase()) ||
    (l.table_name ?? '').toLowerCase().includes(search.toLowerCase())
  )

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Ukaguzi wa Mfumo</h1>
          <p className="page-subtitle">Rekodi ya vitendo vyote vya mfumo (100 vya hivi karibuni)</p>
        </div>
      </div>

      <div style={{ position: 'relative', maxWidth: 400, marginBottom: 20 }}>
        <Search size={15} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--color-text-muted)' }} />
        <input className="form-control" placeholder="Tafuta kitendo, mtumiaji..." style={{ paddingLeft: 34 }}
          value={search} onChange={e => setSearch(e.target.value)} />
      </div>

      <div className="table-wrapper">
        <table>
          <thead>
            <tr>
              <th>Tarehe</th>
              <th>Kitendo</th>
              <th>Mtumiaji</th>
              <th>Jedwali</th>
              <th>Rekodi</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              [...Array(8)].map((_, i) => (
                <tr key={i}>{[...Array(5)].map((_, j) => <td key={j}><div className="skeleton skeleton-text" /></td>)}</tr>
              ))
            ) : filtered.length === 0 ? (
              <tr>
                <td colSpan={5}>
                  <div className="empty-state" style={{ padding: '40px 0' }}>
                    <div className="empty-state-icon"><Shield size={28} /></div>
                    <h3>Hakuna rekodi za ukaguzi</h3>
                    <p>Vitendo vya mfumo vitaonekana hapa</p>
                  </div>
                </td>
              </tr>
            ) : filtered.map(l => (
              <tr key={l.id}>
                <td style={{ fontSize: '0.8125rem', whiteSpace: 'nowrap' }}>{formatDateTime(l.created_at)}</td>
                <td>
                  <span style={{
                    padding: '2px 8px', borderRadius: 100, fontSize: '0.75rem', fontWeight: 600,
                    background: (ACTION_COLORS[l.action] ?? '#6B7280') + '20',
                    color: ACTION_COLORS[l.action] ?? '#6B7280',
                    fontFamily: 'monospace',
                  }}>
                    {l.action}
                  </span>
                </td>
                <td style={{ fontSize: '0.8125rem' }}>{l.profiles?.full_name ?? 'Mfumo'}</td>
                <td style={{ fontSize: '0.8125rem', fontFamily: 'monospace', color: 'var(--color-text-muted)' }}>{l.table_name ?? '—'}</td>
                <td style={{ fontSize: '0.75rem', fontFamily: 'monospace', color: 'var(--color-text-muted)', maxWidth: 160, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {l.record_id ? l.record_id.substring(0, 16) + '...' : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
