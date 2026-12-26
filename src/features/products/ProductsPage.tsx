import { useEffect, useState } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import { supabase } from '../../lib/supabase'
import { formatTZS } from '../../lib/utils'
import { Plus, Search, Edit2, Trash2, X, Package, BarChart2 } from 'lucide-react'
import { useForm } from 'react-hook-form'
import toast from 'react-hot-toast'
import type { Product } from '../../lib/types'

const CATEGORIES = ['Vyakula', 'Vinywaji', 'Dawa', 'Nguo', 'Nyumba', 'Simu', 'Stationary', 'Nyingine']

interface ProductForm {
  name: string
  cost_price: number
  sale_price: number
  initial_stock: number
  reorder_level: number
  category: string
}

interface RestockForm {
  quantity: number
  cost_price: number
  sale_price: number
}

export function ProductsPage() {
  const { activeBusiness, activeBranch } = useAuth()
  const [products, setProducts] = useState<Product[]>([])
  const [productCount, setProductCount] = useState<number>(0)
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [modalOpen, setModalOpen] = useState(false)
  const [editProduct, setEditProduct] = useState<Product | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [stockByProduct, setStockByProduct] = useState<Record<string, number>>({})
  const [restockProduct, setRestockProduct] = useState<Product | null>(null)

  const { register, handleSubmit, reset, formState: { errors } } = useForm<ProductForm>({
    defaultValues: { reorder_level: 0, initial_stock: 0 }
  })
  const restockForm = useForm<RestockForm>()

  useEffect(() => {
    if (activeBusiness) loadProducts()
  }, [activeBusiness?.id, activeBranch?.id])

  async function loadProducts() {
    setLoading(true)
    if (!activeBranch) {
      setProducts([])
      setStockByProduct({})
      setProductCount(0)
      setLoading(false)
      return
    }

    const { data: inventory, error } = await supabase
      .from('inventory')
      .select('product_id, quantity_on_hand, products(*)')
      .eq('branch_id', activeBranch.id)

    if (error) toast.error('Hitilafu ya kupakia bidhaa')

    const quantities: Record<string, number> = {}
    const list: Product[] = []
    for (const row of inventory ?? []) {
      const product = row.products as Product | Product[] | null
      const item = Array.isArray(product) ? product[0] : product
      if (!item || item.is_active === false) continue
      quantities[row.product_id] = Number(row.quantity_on_hand)
      list.push(item)
    }
    list.sort((a, b) => a.name.localeCompare(b.name))
    setProducts(list)
    setStockByProduct(quantities)
    setProductCount(list.length)
    setLoading(false)
  }

  function openAdd() {
    setEditProduct(null)
    reset({ reorder_level: 0, initial_stock: 0 })
    setModalOpen(true)
  }

  function openEdit(p: Product) {
    setEditProduct(p)
    reset({
      name: p.name,
      cost_price: p.cost_price, sale_price: p.sale_price,
      reorder_level: p.reorder_level, category: p.category ?? '',
    })
    setModalOpen(true)
  }

  function openRestock(p: Product) {
    setRestockProduct(p)
    restockForm.reset({
      quantity: 1,
      cost_price: p.cost_price,
      sale_price: p.sale_price,
    })
  }

  async function onRestock(data: RestockForm) {
    if (!restockProduct || !activeBusiness || !activeBranch) return
    setSubmitting(true)
    try {
      const added = Number(data.quantity)
      const current = stockByProduct[restockProduct.id] ?? 0
      const { error: priceError } = await supabase
        .from('products')
        .update({
          cost_price: data.cost_price,
          sale_price: data.sale_price,
          updated_at: new Date().toISOString(),
        })
        .eq('id', restockProduct.id)
      if (priceError) throw priceError

      const { error: stockError } = await supabase
        .from('inventory')
        .upsert(
          {
            business_id: activeBusiness.id,
            branch_id: activeBranch.id,
            product_id: restockProduct.id,
            quantity_on_hand: current + added,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'branch_id,product_id' }
        )
      if (stockError) throw stockError

      toast.success('Idadi na bei zimesasishwa')
      setRestockProduct(null)
      loadProducts()
    } catch (err: any) {
      toast.error(err.message || 'Hitilafu imetokea. Jaribu tena.')
    }
    setSubmitting(false)
  }

  async function onSubmit(data: ProductForm) {
    setSubmitting(true)
    try {
      // Destructure to exclude initial_stock from the product payload
      const { initial_stock, ...productData } = data
      const name = data.name.trim()
      if (!name) throw new Error('Jina la bidhaa linahitajika')
      if (!activeBranch) throw new Error('Chagua tawi kabla ya kuhifadhi bidhaa')
      const { data: branchStock } = await supabase
        .from('inventory')
        .select('product_id, products(id, name, is_active)')
        .eq('branch_id', activeBranch.id)
      const duplicate = (branchStock ?? []).some(row => {
        const product = Array.isArray(row.products) ? row.products[0] : row.products
        return product && product.is_active !== false && product.id !== editProduct?.id
          && String(product.name).trim().toLowerCase() === name.toLowerCase()
      })
      if (duplicate) throw new Error('Bidhaa yenye jina hilo tayari ipo kwenye tawi hili. Tumia jina tofauti.')
      const payload = {
        ...productData,
        name,
        unit: editProduct?.unit || 'kipande',
        reorder_level: editProduct ? data.reorder_level ?? 0 : 0,
      }

      if (editProduct) {
        const { error } = await supabase
          .from('products')
          .update({ ...payload, updated_at: new Date().toISOString() })
          .eq('id', editProduct.id)
        if (error) throw error
        toast.success('Bidhaa imesasishwa')
      } else {
        if (!activeBranch) throw new Error('Chagua tawi kabla ya kuongeza bidhaa')
        const { data: inserted, error: insertError } = await supabase
          .from('products')
          .insert({ ...payload, business_id: activeBusiness!.id, is_active: true })
          .select('id')
          .single()
        if (insertError) throw insertError

        const { error: invError } = await supabase
          .from('inventory')
          .upsert(
            {
              business_id: activeBusiness!.id,
              branch_id: activeBranch.id,
              product_id: inserted.id,
              quantity_on_hand: initial_stock ?? 0,
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'branch_id,product_id' }
          )
        if (invError) throw invError

        toast.success(`Bidhaa imeongezwa kwenye ${activeBranch.name} tu`)
      }
      setModalOpen(false)
      loadProducts()
    } catch (err: any) {
      // Show a friendly message instead of raw DB errors
      const msg: string = err.message ?? ''
      if (msg.includes('duplicate') || msg.includes('unique')) {
        toast.error('Bidhaa yenye jina hilo tayari ipo kwenye tawi hili. Tumia jina tofauti.')
      } else {
        toast.error(msg || 'Hitilafu imetokea. Jaribu tena.')
      }
    }
    setSubmitting(false)
  }

  async function deleteProduct(p: Product) {
    if (!activeBusiness) return
    if (!confirm(`Futa kabisa "${p.name}"? Itaondolewa kwenye database. Jina hili linaweza tumika tena.`)) return
    if (!activeBranch) return
    const { error: stockError } = await supabase
      .from('inventory')
      .delete()
      .eq('product_id', p.id)
      .eq('branch_id', activeBranch.id)
    if (stockError) {
      toast.error('Hitilafu ya kufuta bidhaa')
      return
    }
    const { count } = await supabase
      .from('inventory')
      .select('id', { count: 'exact', head: true })
      .eq('product_id', p.id)
    const { error } = count
      ? { error: null }
      : await supabase
        .from('products')
        .delete()
        .eq('id', p.id)
        .eq('business_id', activeBusiness.id)
    if (error) {
      toast.error('Hitilafu ya kufuta bidhaa')
      return
    }
    toast.success('Bidhaa imefutwa kabisa')
    loadProducts()
  }

  const filtered = products.filter(p =>
    p.name.toLowerCase().includes(search.toLowerCase()) ||
    (p.category ?? '').toLowerCase().includes(search.toLowerCase())
  )


  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Bidhaa</h1>
          <p className="page-subtitle">Bidhaa za {activeBranch?.name ?? 'tawi lililochaguliwa'} — idadi inalingana na stock</p>
        </div>
        <button className="btn btn-primary" onClick={openAdd}>
          <Plus size={16} /> Ongeza Bidhaa
        </button>
      </div>

      {/* Product Count Summary Card */}
      <div className="kpi-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', marginBottom: 24 }}>
        <div className="kpi-card">
          <div className="kpi-icon" style={{ background: '#0F766E' }}>
            <BarChart2 size={20} />
          </div>
          <div className="kpi-label">Bidhaa Zilizosajiliwa</div>
          <div className="kpi-value">
            {loading
              ? <div className="skeleton skeleton-title" style={{ width: 60 }} />
              : productCount
            }
          </div>
          <div className="kpi-change text-muted">
            {!loading && productCount === 0 ? 'Hakuna bidhaa bado' : !loading ? `${productCount} bidhaa hai` : ''}
          </div>
        </div>
      </div>

      {/* Search */}
      <div style={{ position: 'relative', maxWidth: 400, marginBottom: 20 }}>
        <Search size={16} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--color-text-muted)' }} />
        <input className="form-control" placeholder="Tafuta bidhaa au kategoria..."
          style={{ paddingLeft: 38 }}
          value={search} onChange={e => setSearch(e.target.value)} />
      </div>

      {/* Table */}
      <div className="table-wrapper">
        <table>
          <thead>
            <tr>
              <th>Bidhaa</th>
              <th>Kategoria</th>
              <th>Idadi</th>
              <th>Bei ya Ununuzi</th>
              <th>Bei ya Kuuza</th>
              <th>Faida</th>
              <th>Idadi x Bei ya Kuuza</th>
              <th>Idadi x Faida</th>
              <th>Ongeza</th>
              <th>Vitendo</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              [1,2,3,4].map(i => (
                <tr key={i}>
                  {[1,2,3,4,5,6,7,8,9,10].map(j => (
                    <td key={j}><div className="skeleton skeleton-text" /></td>
                  ))}
                </tr>
              ))
            ) : filtered.length === 0 ? (
              <tr>
                <td colSpan={10}>
                  <div className="empty-state" style={{ padding: '40px 0' }}>
                    <div className="empty-state-icon"><Package size={28} /></div>
                    <h3>{search ? 'Hakuna matokeo' : 'Hakuna bidhaa bado'}</h3>
                    {!search && <p>Anza kuongeza bidhaa za biashara yako</p>}
                  </div>
                </td>
              </tr>
            ) : filtered.map(p => {
              const profit = Math.round(Number(p.sale_price) - Number(p.cost_price))
              const quantity = stockByProduct[p.id] ?? 0
              const retailValue = quantity * Number(p.sale_price)
              const profitValue = quantity * profit
              return (
                <tr key={p.id}>
                  <td>
                    <div style={{ fontWeight: 600 }}>{p.name}</div>
                  </td>
                  <td><span style={{ fontSize: '0.875rem', color: 'var(--color-text-muted)' }}>{p.category ?? '—'}</span></td>
                  <td style={{ fontWeight: 700 }}>{quantity}</td>
                  <td>{formatTZS(p.cost_price)}</td>
                  <td style={{ fontWeight: 600 }}>{formatTZS(p.sale_price)}</td>
                  <td>
                    <span style={{ color: profit >= 0 ? 'var(--color-success)' : 'var(--color-danger)', fontWeight: 700 }}>
                      {formatTZS(profit)}
                    </span>
                  </td>
                  <td style={{ fontWeight: 700 }}>{formatTZS(retailValue)}</td>
                  <td style={{ fontWeight: 700, color: profitValue >= 0 ? 'var(--color-success)' : 'var(--color-danger)' }}>
                    {formatTZS(profitValue)}
                  </td>
                  <td>
                    <button className="btn btn-secondary btn-sm" onClick={() => openRestock(p)}>
                      Ongeza
                    </button>
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: 4 }}>
                      <button className="btn btn-ghost btn-sm btn-icon" onClick={() => openEdit(p)} title="Hariri">
                        <Edit2 size={15} />
                      </button>
                      <button className="btn btn-ghost btn-sm btn-icon" onClick={() => deleteProduct(p)}
                        title="Futa" style={{ color: 'var(--color-danger)' }}>
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
          {!loading && filtered.length > 0 && (
            <tfoot>
              <tr>
                <td style={{ fontWeight: 800 }}>Jumla</td>
                <td />
                <td style={{ fontWeight: 800 }}>
                  {filtered.reduce((sum, p) => sum + (stockByProduct[p.id] ?? 0), 0)}
                </td>
                <td style={{ fontWeight: 800 }}>
                  {formatTZS(filtered.reduce((sum, p) => sum + Number(p.cost_price), 0))}
                </td>
                <td style={{ fontWeight: 800 }}>
                  {formatTZS(filtered.reduce((sum, p) => sum + Number(p.sale_price), 0))}
                </td>
                <td style={{ fontWeight: 800 }}>
                  {formatTZS(filtered.reduce((sum, p) => sum + Number(p.sale_price) - Number(p.cost_price), 0))}
                </td>
                <td style={{ fontWeight: 800 }}>
                  {formatTZS(filtered.reduce((sum, p) => sum + (stockByProduct[p.id] ?? 0) * Number(p.sale_price), 0))}
                </td>
                <td style={{ fontWeight: 800 }}>
                  {formatTZS(filtered.reduce((sum, p) => sum + (stockByProduct[p.id] ?? 0) * (Number(p.sale_price) - Number(p.cost_price)), 0))}
                </td>
                <td />
                <td />
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      {/* Modal */}
      {modalOpen && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setModalOpen(false)}>
          <div className="modal">
            <div className="modal-header">
              <div>
                <h2 style={{ fontSize: '1.125rem' }}>{editProduct ? 'Hariri Bidhaa' : 'Ongeza Bidhaa Mpya'}</h2>
                {!editProduct && <p style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', margin: 0 }}>Itaingia {activeBranch?.name ?? 'tawi lililochaguliwa'} pekee</p>}
              </div>
              <button className="btn btn-ghost btn-icon" onClick={() => setModalOpen(false)}><X size={20} /></button>
            </div>
            <form onSubmit={handleSubmit(onSubmit)}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div className="form-group">
                  <label className="form-label">Jina la bidhaa *</label>
                  <input className="form-control" placeholder="Mfano: Unga wa Ngano 2kg"
                    {...register('name', { required: 'Jina linahitajika' })} />
                  {errors.name && <span className="form-error">{errors.name.message}</span>}
                </div>

                <div className="grid-2">
                  <div className="form-group">
                    <label className="form-label">Bei ya Ununuzi (TZS) *</label>
                    <input className="form-control" type="number" min={0} step="any"
                      {...register('cost_price', { required: 'Inahitajika', valueAsNumber: true, min: 0 })} />
                    {errors.cost_price && <span className="form-error">{errors.cost_price.message}</span>}
                  </div>
                  <div className="form-group">
                    <label className="form-label">Bei ya Kuuza (TZS) *</label>
                    <input className="form-control" type="number" min={0} step="any"
                      {...register('sale_price', { required: 'Inahitajika', valueAsNumber: true, min: 0 })} />
                    {errors.sale_price && <span className="form-error">{errors.sale_price.message}</span>}
                  </div>
                </div>

                {/* Product Quantity — only shown when adding a new product */}
                {!editProduct && (
                  <div className="form-group">
                    <label className="form-label">Idadi ya Bidhaa (Product Quantity) *</label>
                    <input
                      id="initial_stock"
                      className="form-control"
                      type="number"
                      min={0}
                      step={1}
                      placeholder="Mfano: 3"
                      {...register('initial_stock', {
                        required: 'Idadi ya bidhaa inahitajika',
                        valueAsNumber: true,
                        min: { value: 0, message: 'Idadi haiwezi kuwa chini ya 0' },
                        validate: v => Number.isInteger(v) || 'Ingiza nambari kamili (bila desimali)',
                      })}
                    />
                    {errors.initial_stock && <span className="form-error">{errors.initial_stock.message}</span>}
                  </div>
                )}

                {editProduct ? (
                  <div className="grid-2">
                    <div className="form-group">
                      <label className="form-label">Kiwango cha chini cha stock</label>
                      <input className="form-control" type="number" min={0} step="any"
                        {...register('reorder_level', { valueAsNumber: true })} />
                    </div>
                    <div className="form-group">
                      <label className="form-label">Kategoria</label>
                      <select className="form-control" {...register('category')}>
                        <option value="">-- Chagua --</option>
                        {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                      </select>
                    </div>
                  </div>
                ) : (
                  <div className="form-group">
                    <label className="form-label">Kategoria</label>
                    <select className="form-control" {...register('category')}>
                      <option value="">-- Chagua --</option>
                      {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </div>
                )}
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>Ghairi</button>
                <button type="submit" className="btn btn-primary" disabled={submitting}>
                  {submitting ? 'Inahifadhi...' : editProduct ? 'Hifadhi Mabadiliko' : 'Ongeza Bidhaa'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {restockProduct && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setRestockProduct(null)}>
          <div className="modal" style={{ maxWidth: 440 }}>
            <div className="modal-header">
              <h2 style={{ fontSize: '1.05rem' }}>Ongeza: {restockProduct.name}</h2>
              <button className="btn btn-ghost btn-icon" onClick={() => setRestockProduct(null)}><X size={20} /></button>
            </div>
            <form onSubmit={restockForm.handleSubmit(onRestock)}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <p className="text-sm text-muted">
                  Idadi iliyopo: <strong>{stockByProduct[restockProduct.id] ?? 0}</strong>
                </p>
                <div className="form-group">
                  <label className="form-label">Idadi inayoongezwa *</label>
                  <input className="form-control" type="number" min={1} step={1}
                    {...restockForm.register('quantity', {
                      required: 'Idadi inahitajika',
                      valueAsNumber: true,
                      min: { value: 1, message: 'Ongeza angalau 1' },
                      validate: v => Number.isInteger(v) || 'Ingiza nambari kamili',
                    })} />
                  {restockForm.formState.errors.quantity && (
                    <span className="form-error">{restockForm.formState.errors.quantity.message}</span>
                  )}
                </div>
                <div className="grid-2">
                  <div className="form-group">
                    <label className="form-label">Bei ya ununuzi *</label>
                    <input className="form-control" type="number" min={0} step={1}
                      {...restockForm.register('cost_price', { required: 'Inahitajika', valueAsNumber: true, min: 0 })} />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Bei ya kuuza *</label>
                    <input className="form-control" type="number" min={0} step={1}
                      {...restockForm.register('sale_price', { required: 'Inahitajika', valueAsNumber: true, min: 0 })} />
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setRestockProduct(null)}>Ghairi</button>
                <button type="submit" className="btn btn-primary" disabled={submitting}>
                  {submitting ? 'Inahifadhi...' : 'Ongeza'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
