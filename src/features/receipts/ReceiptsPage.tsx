import { useEffect, useState } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import { supabase } from '../../lib/supabase'
import { formatTZS, formatDateTime, PAYMENT_METHOD_LABELS } from '../../lib/utils'
import { Search, FileText, ExternalLink } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { Receipt } from '../../lib/types'

export function ReceiptsPage() {
  const { activeBusiness, activeBranch } = useAuth()
  const [receipts, setReceipts] = useState<Receipt[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'COMPLETED' | 'VOIDED'>('ALL')
  const [page, setPage] = useState(0)
  const PAGE_SIZE = 20

  useEffect(() => {
    if (activeBusiness) loadReceipts()
  }, [activeBusiness?.id, activeBranch?.id, page, statusFilter])

  async function loadReceipts() {
    setLoading(true)
    let q = supabase
      .from('receipts')
      .select('*, branch:branches(name), customer:customers(name), items:receipt_items(product_name, quantity)')
      .eq('business_id', activeBusiness!.id)
      .order('created_at', { ascending: false })
      .range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE - 1)

    if (activeBranch) q = q.eq('branch_id', activeBranch.id)
    if (statusFilter !== 'ALL') q = q.eq('status', statusFilter)

    const { data, error } = await q
    if (error) console.error(error)
    setReceipts((data as any) ?? [])
    setLoading(false)
  }

  const filtered = receipts.filter(r =>
    r.receipt_number.toLowerCase().includes(search.toLowerCase()) ||
    (r as any).customer?.name?.toLowerCase().includes(search.toLowerCase())
  )

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Risiti</h1>
          <p className="page-subtitle">Historia ya mauzo yote</p>
        </div>
        <Link to="/pos" className="btn btn-primary">+ Mauzo Mapya</Link>
      </div>

      <div style={{ display: 'flex', gap: 10, marginBottom: 20, flexWrap: 'wrap' }}>
        <div style={{ position: 'relative', flex: 1, minWidth: 200 }}>
          <Search size={15} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--color-text-muted)' }} />
          <input className="form-control" placeholder="Tafuta nambari ya risiti au mteja..."
            style={{ paddingLeft: 34 }} value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        {(['ALL', 'COMPLETED', 'VOIDED'] as const).map(s => (
          <button key={s} className={`btn ${statusFilter === s ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => { setStatusFilter(s); setPage(0) }}>
            {s === 'ALL' ? 'Zote' : s === 'COMPLETED' ? 'Zilizokamilika' : 'Zilizofutwa'}
          </button>
        ))}
      </div>

      <div className="table-wrapper">
        <table>
          <thead>
            <tr>
              <th>Nambari</th>
              <th>Tarehe</th>
              <th>Tawi</th>
              <th>Muuzaji</th>
              <th>Mteja</th>
              <th>Bidhaa</th>
              <th>Njia ya Malipo</th>
              <th>Jumla</th>
              <th>Hali</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              [...Array(6)].map((_, i) => (
                <tr key={i}>
                  {[...Array(10)].map((_, j) => (
                    <td key={j}><div className="skeleton skeleton-text" /></td>
                  ))}
                </tr>
              ))
            ) : filtered.length === 0 ? (
              <tr>
                <td colSpan={10}>
                  <div className="empty-state" style={{ padding: '40px 0' }}>
                    <div className="empty-state-icon"><FileText size={28} /></div>
                    <h3>Hakuna risiti</h3>
                    <p>Hakuna mauzo yaliyorekodiwa bado</p>
                  </div>
                </td>
              </tr>
            ) : filtered.map(r => (
              <tr key={r.id}>
                <td><span style={{ fontFamily: 'monospace', fontWeight: 600 }}>{r.receipt_number}</span></td>
                <td style={{ fontSize: '0.8125rem' }}>{formatDateTime(r.created_at)}</td>
                <td style={{ fontSize: '0.8125rem' }}>{(r as any).branch?.name ?? '—'}</td>
                <td style={{ fontSize: '0.8125rem', fontWeight: 650 }}>{r.seller_name || '—'}</td>
                <td style={{ fontSize: '0.8125rem' }}>{(r as any).customer?.name ?? <span style={{ color: 'var(--color-text-muted)' }}>Mgeni</span>}</td>
                <td style={{ fontSize: '0.8125rem', maxWidth: 220 }}>
                  {((r as any).items ?? []).length === 0
                    ? '—'
                    : (r as any).items.map((item: { product_name: string; quantity: number }) =>
                        `${item.product_name} · ${item.quantity}`
                      ).join(', ')}
                </td>
                <td><span className="badge badge-info">{PAYMENT_METHOD_LABELS[r.payment_method]}</span></td>
                <td style={{ fontWeight: 700, fontFamily: 'var(--font-heading)' }}>{formatTZS(r.total)}</td>
                <td>
                  <span className={`badge ${r.status === 'COMPLETED' ? 'badge-success' : 'badge-danger'}`}>
                    {r.status === 'COMPLETED' ? 'Imekamilika' : 'Imefutwa'}
                  </span>
                </td>
                <td>
                  <Link to={`/risiti/${r.id}`} className="btn btn-ghost btn-sm btn-icon" title="Tazama">
                    <ExternalLink size={15} />
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 16 }}>
        <button className="btn btn-secondary btn-sm" onClick={() => setPage(p => Math.max(0, p - 1))} disabled={page === 0}>
          ← Iliyopita
        </button>
        <span style={{ fontSize: '0.875rem', color: 'var(--color-text-muted)', alignSelf: 'center' }}>
          Ukurasa {page + 1}
        </span>
        <button className="btn btn-secondary btn-sm" onClick={() => setPage(p => p + 1)}
          disabled={receipts.length < PAGE_SIZE}>
          Inayofuata →
        </button>
      </div>
    </div>
  )
}
