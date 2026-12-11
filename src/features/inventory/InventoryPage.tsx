import { useEffect, useState } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import { supabase } from '../../lib/supabase'
import { formatTZS, getStockStatus, STOCK_STATUS_LABELS } from '../../lib/utils'
import { Search, Plus } from 'lucide-react'
import { useForm } from 'react-hook-form'
import toast from 'react-hot-toast'

export function InventoryPage() {
  const { activeBusiness, activeBranch } = useAuth()
  const [inventory, setInventory] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [adjModal, setAdjModal] = useState<any>(null)
  const { register, handleSubmit, reset } = useForm<{ quantity: number; note: string }>()

  useEffect(() => {
    if (activeBusiness && activeBranch) load()
  }, [activeBusiness?.id, activeBranch?.id])

  async function load() {
    setLoading(true)
    const { data } = await supabase
      .from('inventory')
      .select('*, products(name, cost_price, sale_price, reorder_level, sku)')
      .eq('branch_id', activeBranch!.id)
      .order('quantity_on_hand')
    setInventory(data ?? [])
    setLoading(false)
  }

  async function adjustStock(data: { quantity: number; note: string }) {
    if (!adjModal) return
    const { error } = await supabase
      .from('inventory')
      .update({ quantity_on_hand: data.quantity, updated_at: new Date().toISOString() })
      .eq('id', adjModal.id)
    if (error) toast.error('Hitilafu ya usasishaji')
    else {
      // Log adjustment
      await supabase.from('audit_logs').insert({
        business_id: activeBusiness!.id,
        action: 'STOCK_ADJUSTED',
        table_name: 'inventory',
        record_id: adjModal.id,
        old_data: { quantity: adjModal.quantity_on_hand },
        new_data: { quantity: data.quantity, note: data.note },
      })
      toast.success('Stock imesasishwa')
      setAdjModal(null)
      load()
    }
  }

  async function addToInventory(productId: string) {
    const { error } = await supabase
      .from('inventory')
      .insert({ business_id: activeBusiness!.id, branch_id: activeBranch!.id, product_id: productId, quantity_on_hand: 0 })
    if (!error) load()
  }

  // Products without inventory records
  async function loadMissing() {
    const { data: allProducts } = await supabase.from('products').select('id').eq('business_id', activeBusiness!.id)
    const existing = new Set(inventory.map((i: any) => i.product_id))
    const missing = (allProducts ?? []).filter((p: any) => !existing.has(p.id))
    for (const p of missing) await addToInventory(p.id)
    if (missing.length > 0) { toast.success(`Bidhaa ${missing.length} zimeongezwa kwenye stock`); load() }
  }

  const filtered = inventory.filter((i: any) =>
    i.products?.name?.toLowerCase().includes(search.toLowerCase()) ||
    i.products?.sku?.toLowerCase().includes(search.toLowerCase())
  )

  const totalValue = inventory.reduce((sum: number, i: any) =>
    sum + i.quantity_on_hand * (i.products?.cost_price ?? 0), 0)

  const stockBadge = (qty: number, reorder: number) => {
    const status = getStockStatus(qty, reorder)
    const cls = { OK: 'badge-success', LOW: 'badge-warning', EMPTY: 'badge-danger' }[status]
    return <span className={`badge ${cls}`}>{STOCK_STATUS_LABELS[status]}</span>
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Stock / Hesabu ya Bidhaa</h1>
          <p className="page-subtitle">
            {activeBranch?.name} · Thamani ya jumla: {formatTZS(totalValue)}
          </p>
        </div>
        <button className="btn btn-secondary" onClick={loadMissing}>
          <Plus size={16} /> Oanisha na Bidhaa
        </button>
      </div>

      {/* Summary */}
      <div className="kpi-grid" style={{ marginBottom: 20 }}>
        {[
          { label: 'Bidhaa Zote', value: inventory.length },
          { label: 'Stock Nzuri', value: inventory.filter((i: any) => getStockStatus(i.quantity_on_hand, i.products?.reorder_level ?? 0) === 'OK').length },
          { label: 'Karibu Kuisha', value: inventory.filter((i: any) => getStockStatus(i.quantity_on_hand, i.products?.reorder_level ?? 0) === 'LOW').length },
          { label: 'Imeisha', value: inventory.filter((i: any) => getStockStatus(i.quantity_on_hand, i.products?.reorder_level ?? 0) === 'EMPTY').length },
        ].map(k => (
          <div key={k.label} className="kpi-card" style={{ padding: 'var(--space-4)' }}>
            <div className="kpi-label">{k.label}</div>
            <div className="kpi-value" style={{ fontSize: '1.75rem' }}>{k.value}</div>
          </div>
        ))}
      </div>

      <div style={{ position: 'relative', maxWidth: 400, marginBottom: 20 }}>
        <Search size={16} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--color-text-muted)' }} />
        <input className="form-control" placeholder="Tafuta bidhaa..." style={{ paddingLeft: 38 }}
          value={search} onChange={e => setSearch(e.target.value)} />
      </div>

      <div className="table-wrapper">
        <table>
          <thead>
            <tr>
              <th>Bidhaa</th>
              <th>Kiasi</th>
              <th>Kiwango cha Chini</th>
              <th>Hali</th>
              <th>Thamani ya Stock</th>
              <th>Vitendo</th>
            </tr>
          </thead>
          <tbody>
            {loading ? [1,2,3,4].map(i => (
              <tr key={i}>{[1,2,3,4,5,6].map(j => <td key={j}><div className="skeleton skeleton-text" /></td>)}</tr>
            )) : filtered.map((item: any) => (
              <tr key={item.id}>
                <td>
                  <div style={{ fontWeight: 600 }}>{item.products?.name}</div>
                  {item.products?.sku && <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>SKU: {item.products.sku}</div>}
                </td>
                <td style={{ fontWeight: 700, fontSize: '1.1rem' }}>{item.quantity_on_hand}</td>
                <td style={{ color: 'var(--color-text-muted)' }}>{item.products?.reorder_level ?? 0}</td>
                <td>{stockBadge(item.quantity_on_hand, item.products?.reorder_level ?? 0)}</td>
                <td>{formatTZS(item.quantity_on_hand * (item.products?.cost_price ?? 0))}</td>
                <td>
                  <button className="btn btn-secondary btn-sm" onClick={() => { setAdjModal(item); reset({ quantity: item.quantity_on_hand }) }}>
                    Rekebisha
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Adjust modal */}
      {adjModal && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setAdjModal(null)}>
          <div className="modal" style={{ maxWidth: 400 }}>
            <div className="modal-header">
              <h2 style={{ fontSize: '1rem' }}>Rekebisha Stock: {adjModal.products?.name}</h2>
            </div>
            <form onSubmit={handleSubmit(adjustStock)}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div className="form-group">
                  <label className="form-label">Kiasi kipya *</label>
                  <input className="form-control" type="number" step="any"
                    {...register('quantity', { required: true, valueAsNumber: true })} />
                </div>
                <div className="form-group">
                  <label className="form-label">Sababu ya marekebisho</label>
                  <input className="form-control" placeholder="Mfano: Kuhesabu upya stock"
                    {...register('note')} />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setAdjModal(null)}>Ghairi</button>
                <button type="submit" className="btn btn-primary">Hifadhi</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
