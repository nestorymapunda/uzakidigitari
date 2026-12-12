import { useEffect, useState, type FormEvent } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import { supabase } from '../../lib/supabase'
import { formatTZS, STOCK_STATUS_LABELS } from '../../lib/utils'
import { Search, Plus, Trash2 } from 'lucide-react'
import toast from 'react-hot-toast'

export function InventoryPage() {
  const { activeBusiness, activeBranch } = useAuth()
  const [inventory, setInventory] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [editItem, setEditItem] = useState<any>(null)
  const [editForm, setEditForm] = useState({ name: '', cost_price: 0, sale_price: 0, quantity: 0 })
  const [savingEdit, setSavingEdit] = useState(false)

  useEffect(() => {
    if (activeBusiness && activeBranch) load()
  }, [activeBusiness?.id, activeBranch?.id])

  async function load() {
    setLoading(true)
    const { data } = await supabase
      .from('inventory')
      .select('*, products(name, cost_price, sale_price, reorder_level, sku, is_active)')
      .eq('branch_id', activeBranch!.id)
      .order('quantity_on_hand')
    const rows = data ?? []
    const removed = rows.filter((row: any) => row.products && row.products.is_active === false)
    if (removed.length > 0) {
      await supabase.from('inventory').delete().in('id', removed.map((row: any) => row.id))
    }
    setInventory(rows.filter((row: any) => !row.products || row.products.is_active !== false))
    setLoading(false)
  }

  function openEdit(item: any) {
    setEditItem(item)
    setEditForm({
      name: item.products?.name ?? '',
      cost_price: Number(item.products?.cost_price ?? 0),
      sale_price: Number(item.products?.sale_price ?? 0),
      quantity: Number(item.quantity_on_hand ?? 0),
    })
  }

  async function nameTaken(name: string, productId: string) {
    const { data } = await supabase
      .from('products')
      .select('id, name')
      .eq('business_id', activeBusiness!.id)
      .eq('is_active', true)
    return (data ?? []).some((row: { id: string; name: string }) =>
      row.id !== productId && row.name.trim().toLowerCase() === name.trim().toLowerCase()
    )
  }

  async function saveEdit(event: FormEvent) {
    event.preventDefault()
    if (!editItem) return
    const name = editForm.name.trim()
    if (!name) {
      toast.error('Jina la bidhaa linahitajika')
      return
    }
    if (await nameTaken(name, editItem.product_id)) {
      toast.error('Bidhaa yenye jina hilo tayari ipo. Tumia jina tofauti.')
      return
    }
    setSavingEdit(true)
    const { error: productError } = await supabase
      .from('products')
      .update({
        name,
        cost_price: Number(editForm.cost_price),
        sale_price: Number(editForm.sale_price),
        updated_at: new Date().toISOString(),
      })
      .eq('id', editItem.product_id)
    if (productError) {
      toast.error('Hitilafu ya kusasisha bidhaa')
      setSavingEdit(false)
      return
    }
    const { error } = await supabase
      .from('inventory')
      .update({ quantity_on_hand: Number(editForm.quantity), updated_at: new Date().toISOString() })
      .eq('id', editItem.id)
    setSavingEdit(false)
    if (error) toast.error('Hitilafu ya usasishaji wa stock')
    else {
      toast.success('Bidhaa na stock zimesasishwa')
      setEditItem(null)
      load()
    }
  }

  async function deleteStockItem(item: any) {
    const name = item.products?.name ?? 'bidhaa'
    if (!confirm(`Futa "${name}"? Itaondolewa pia kwenye bidhaa.`)) return
    const { error: stockError } = await supabase.from('inventory').delete().eq('product_id', item.product_id)
    if (stockError) {
      toast.error('Hitilafu ya kufuta stock')
      return
    }
    const { error } = await supabase
      .from('products')
      .update({ is_active: false, updated_at: new Date().toISOString() })
      .eq('id', item.product_id)
    if (error) toast.error('Hitilafu ya kufuta bidhaa')
    else {
      toast.success('Imeondolewa kwenye stock na bidhaa')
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
    const { data: allProducts } = await supabase.from('products').select('id').eq('business_id', activeBusiness!.id).eq('is_active', true)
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

  const stockBadge = (qty: number) => {
    const status = qty <= 0 ? 'EMPTY' : qty < 3 ? 'LOW' : 'OK'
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
          { label: 'Stock Nzuri', value: inventory.filter((i: any) => i.quantity_on_hand >= 3).length },
          { label: 'Karibu Kuisha', value: inventory.filter((i: any) => i.quantity_on_hand > 0 && i.quantity_on_hand < 3).length },
          { label: 'Imeisha', value: inventory.filter((i: any) => i.quantity_on_hand <= 0).length },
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
              <th>Hali</th>
              <th>Thamani ya Stock</th>
              <th>Vitendo</th>
            </tr>
          </thead>
          <tbody>
            {loading ? [1,2,3,4].map(i => (
              <tr key={i}>{[1,2,3,4,5].map(j => <td key={j}><div className="skeleton skeleton-text" /></td>)}</tr>
            )) : filtered.map((item: any) => (
              <tr key={item.id}>
                <td>
                  <div style={{ fontWeight: 600 }}>{item.products?.name}</div>
                  {item.products?.sku && <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>SKU: {item.products.sku}</div>}
                </td>
                <td style={{ fontWeight: 700, fontSize: '1.1rem' }}>{item.quantity_on_hand}</td>
                <td>{stockBadge(item.quantity_on_hand)}</td>
                <td>{formatTZS(item.quantity_on_hand * (item.products?.cost_price ?? 0))}</td>
                <td>
                  <div style={{ display: 'flex', gap: 4 }}>
                    <button className="btn btn-secondary btn-sm" onClick={() => openEdit(item)}>Hariri</button>
                    <button className="btn btn-ghost btn-sm btn-icon" title="Futa" onClick={() => deleteStockItem(item)} style={{ color: 'var(--color-danger)' }}>
                      <Trash2 size={15} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Adjust modal */}
      {editItem && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setEditItem(null)}>
          <div className="modal" style={{ maxWidth: 440 }}>
            <div className="modal-header">
              <h2 style={{ fontSize: '1rem' }}>Hariri bidhaa na stock</h2>
            </div>
            <form onSubmit={saveEdit}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div className="form-group">
                  <label className="form-label">Jina la bidhaa *</label>
                  <input className="form-control" value={editForm.name} onChange={e => setEditForm(form => ({ ...form, name: e.target.value }))} />
                </div>
                <div className="form-group">
                  <label className="form-label">Bei ya ununuzi</label>
                  <input className="form-control" type="number" min={0} step="any" value={editForm.cost_price}
                    onChange={e => setEditForm(form => ({ ...form, cost_price: Number(e.target.value) }))} />
                </div>
                <div className="form-group">
                  <label className="form-label">Bei ya kuuza</label>
                  <input className="form-control" type="number" min={0} step="any" value={editForm.sale_price}
                    onChange={e => setEditForm(form => ({ ...form, sale_price: Number(e.target.value) }))} />
                </div>
                <div className="form-group">
                  <label className="form-label">Idadi ya stock *</label>
                  <input className="form-control" type="number" min={0} step="any" value={editForm.quantity}
                    onChange={e => setEditForm(form => ({ ...form, quantity: Number(e.target.value) }))} />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setEditItem(null)}>Ghairi</button>
                <button type="submit" className="btn btn-primary" disabled={savingEdit}>{savingEdit ? 'Inahifadhi...' : 'Hifadhi'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
