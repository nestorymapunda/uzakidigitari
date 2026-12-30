import { useEffect, useState } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import { supabase } from '../../lib/supabase'
import { formatTZS, PAYMENT_METHOD_LABELS } from '../../lib/utils'
import { Search, Plus, Minus, X, Check } from 'lucide-react'
import toast from 'react-hot-toast'
import { useNavigate } from 'react-router-dom'
import type { Product, Cart, CartItem, Customer } from '../../lib/types'

interface ProductWithStock extends Product {
  quantity_on_hand: number
}

const emptyCart = (): Cart => ({
  items: [],
  subtotal: 0,
  discount: 0,
  total: 0,
  customer_id: null,
  payment_method: 'CASH',
  cash_amount: 0,
  mpesa_amount: 0,
  deni_amount: 0,
  mpesa_reference: '',
  customer_phone: '',
})

function calcCart(items: CartItem[], discount: number): Pick<Cart, 'subtotal' | 'total'> {
  const subtotal = items.reduce((s, i) => s + i.line_total, 0)
  return { subtotal, total: Math.max(0, subtotal - discount) }
}

export function PosPage() {
  const { activeBusiness, activeBranch } = useAuth()
  const navigate = useNavigate()
  const [products, setProducts] = useState<ProductWithStock[]>([])
  const [search, setSearch] = useState('')
  const [cart, setCart] = useState<Cart>(emptyCart())
  const [customers, setCustomers] = useState<Customer[]>([])
  const [newCustomerName, setNewCustomerName] = useState('')
  const [newCustomerPhone, setNewCustomerPhone] = useState('')
  const [addingCustomer, setAddingCustomer] = useState(false)
  const [checkoutOpen, setCheckoutOpen] = useState(false)
  const [saleProduct, setSaleProduct] = useState<ProductWithStock | null>(null)
  const [saleQty, setSaleQty] = useState(1)
  const [submitting, setSubmitting] = useState(false)
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const [loading, setLoading] = useState(true)
  const [categoryFilter, setCategoryFilter] = useState('')
  const [categories, setCategories] = useState<string[]>([])

  useEffect(() => {
    if (activeBusiness && activeBranch) {
      loadData()
    }
  }, [activeBusiness?.id, activeBranch?.id])

  async function loadData() {
    setLoading(true)
    // Load inventory with product details for this branch
    const { data: inv } = await supabase
      .from('inventory')
      .select('quantity_on_hand, product_id, products(*)')
      .eq('branch_id', activeBranch!.id)
      .gt('quantity_on_hand', 0)

    const prods: ProductWithStock[] = (inv ?? [])
      .filter((i: any) => i.products?.is_active)
      .map((i: any) => ({ ...i.products, quantity_on_hand: i.quantity_on_hand }))
      .sort((a: any, b: any) => a.name.localeCompare(b.name))

    setProducts(prods)
    const cats = [...new Set(prods.map(p => p.category).filter(Boolean))] as string[]
    setCategories(cats)

    // Load customers for debt (Deni) assignment
    const { data: custs } = await supabase
      .from('customers')
      .select('*')
      .eq('business_id', activeBusiness!.id)
      .eq('branch_id', activeBranch!.id)
      .order('name')
    setCustomers((custs as any) ?? [])
    setLoading(false)
  }

  async function addCustomer() {
    const name = newCustomerName.trim()
    if (!name || !activeBusiness || !activeBranch) {
      toast.error('Andika jina la mteja')
      return
    }
    setAddingCustomer(true)
    const { data, error } = await supabase
      .from('customers')
      .insert({ business_id: activeBusiness.id, branch_id: activeBranch.id, name, phone: newCustomerPhone.trim() || null })
      .select('*')
      .single()
    setAddingCustomer(false)
    if (error || !data) {
      toast.error(error?.message ?? 'Imeshindwa kumwongeza mteja')
      return
    }
    setCustomers(prev => [...prev, data as Customer].sort((a, b) => a.name.localeCompare(b.name)))
    setCart(prev => ({ ...prev, customer_id: data.id }))
    setNewCustomerName('')
    setNewCustomerPhone('')
    toast.success('Mteja ameongezwa')
  }

  function openSale(product: ProductWithStock) {
    const existing = cart.items.find(item => item.product_id === product.id)
    setSaleProduct(product)
    setSaleQty(existing?.quantity ?? 1)
  }

  function confirmSale() {
    if (!saleProduct) return
    const quantity = Math.floor(Number(saleQty))
    if (quantity < 1) {
      toast.error('Idadi iwe angalau 1')
      return
    }
    if (quantity > saleProduct.quantity_on_hand) {
      toast.error('Stock haitoshi')
      return
    }
    const newItems = [{
      product_id: saleProduct.id,
      product_name: saleProduct.name,
      unit_price: saleProduct.sale_price,
      quantity,
      line_total: quantity * saleProduct.sale_price,
    }]
    const { subtotal, total } = calcCart(newItems, 0)
    setCart(prev => ({ ...prev, items: newItems, subtotal, discount: 0, total, cash_amount: total }))
    setSaleProduct(null)
    setCheckoutOpen(true)
  }

  function setDiscount(val: number) {
    setCart(prev => {
      const disc = Math.min(Math.max(0, val), prev.subtotal)
      const total = Math.max(0, prev.subtotal - disc)
      return { ...prev, discount: disc, total, cash_amount: total }
    })
  }

  function clearCart() {
    setCart(emptyCart())
    setCheckoutOpen(false)
  }

  async function submitSale() {
    if (cart.items.length === 0) { toast.error('Chagua bidhaa kwanza'); return }
    if (cart.payment_method === 'DENI' && !cart.customer_id) {
      toast.error('Chagua mteja kwa malipo ya deni'); return
    }
    if (cart.payment_method === 'MPESA' && !cart.mpesa_reference) {
      toast.error('Ingiza nambari ya M-Pesa'); return
    }
    if (cart.payment_method === 'MCHANGANYIKO') {
      const paid = cart.cash_amount + cart.mpesa_amount + cart.deni_amount
      if (Math.abs(paid - cart.total) > 1) {
        toast.error(`Jumla ya malipo (${formatTZS(paid)}) hailingani na jumla (${formatTZS(cart.total)})`); return
      }
    }

    setSubmitting(true)
    try {
      const cashAmount = cart.payment_method === 'MCHANGANYIKO' ? cart.cash_amount
        : cart.payment_method === 'CASH' ? cart.total : 0
      const mpesaAmount = cart.payment_method === 'MCHANGANYIKO' ? cart.mpesa_amount
        : cart.payment_method === 'MPESA' ? cart.total : 0
      const deniAmount = cart.payment_method === 'MCHANGANYIKO' ? cart.deni_amount
        : cart.payment_method === 'DENI' ? cart.total : 0

      // Use the atomic fn_apply_sale RPC — inserts receipt + items, decrements
      // inventory, updates customer debt, logs M-Pesa transaction, and writes
      // audit_log all in one server-side transaction.
      const { data: result, error } = await supabase.rpc('fn_apply_sale', {
        p_business_id: activeBusiness!.id,
        p_branch_id: activeBranch!.id,
        p_customer_id: cart.customer_id || null,
        p_items: cart.items.map(item => ({
          product_id: item.product_id,
          product_name: item.product_name,
          quantity: item.quantity,
          unit_price: item.unit_price,
          line_total: item.line_total,
        })),
        p_subtotal: cart.subtotal,
        p_discount: cart.discount,
        p_total: cart.total,
        p_payment_method: cart.payment_method,
        p_cash_amount: cashAmount,
        p_mpesa_amount: mpesaAmount,
        p_deni_amount: deniAmount,
        p_mpesa_reference: cart.mpesa_reference || null,
        p_customer_phone: cart.customer_phone || null,
      })

      if (error) throw error

      const res = result as { receipt_id: string; receipt_number: string }
      toast.success(`Mauzo yamerekodiwa! Risiti: ${res.receipt_number}`)
      clearCart()
      navigate(`/risiti/${res.receipt_id}`)
    } catch (err: any) {
      toast.error(err.message ?? 'Hitilafu imetokea')
    }
    setSubmitting(false)
  }

  const filtered = products.filter(p => {
    const matchSearch = p.name.toLowerCase().includes(search.toLowerCase()) ||
      ((p as any).sku ?? '').toLowerCase().includes(search.toLowerCase())
    const matchCat = !categoryFilter || p.category === categoryFilter
    return matchSearch && matchCat
  })

  return (
    <div style={{ display: 'flex', gap: 0, height: 'calc(100vh - 64px)', overflow: 'hidden' }}>
      {/* Product Grid */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflowY: 'auto', padding: '20px 16px 20px 20px' }}>
        <div className="page-header" style={{ marginBottom: 16 }}>
          <div>
            <h1 className="page-title">POS — Mauzo</h1>
            <p className="page-subtitle">{activeBranch?.name}</p>
          </div>
        </div>

        {/* Filters */}
        <div style={{ display: 'flex', gap: 10, marginBottom: 16, flexWrap: 'wrap' }}>
          <div style={{ position: 'relative', flex: 1, minWidth: 200 }}>
            <Search size={15} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--color-text-muted)' }} />
            <input className="form-control" placeholder="Tafuta bidhaa..." style={{ paddingLeft: 34, height: 38 }}
              value={search} onChange={e => setSearch(e.target.value)} />
          </div>
          <select className="form-control" style={{ width: 'auto', height: 38 }}
            value={categoryFilter} onChange={e => setCategoryFilter(e.target.value)}>
            <option value="">Kategoria Zote</option>
            {categories.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>

        {/* Product Cards Grid */}
        {loading ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: 10 }}>
            {[...Array(12)].map((_, i) => <div key={i} className="skeleton" style={{ height: 100, borderRadius: 'var(--radius-md)' }} />)}
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: 10 }}>
            {filtered.map(p => {
              return (
                <button key={p.id} onClick={() => openSale(p)}
                  style={{
                    background: 'var(--color-surface)',
                    border: '1.5px solid var(--color-border)',
                    borderRadius: 'var(--radius-md)', padding: '12px 10px', cursor: 'pointer',
                    textAlign: 'left', transition: 'all 0.12s ease', position: 'relative',
                  }}>
                  <div style={{ fontWeight: 600, fontSize: '0.8125rem', marginBottom: 4, lineHeight: 1.3, color: 'var(--color-text)' }}>
                    {p.name}
                  </div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', marginBottom: 6 }}>
                    Baki: {p.quantity_on_hand} {p.unit}
                  </div>
                  <div style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--color-brand)', fontFamily: 'var(--font-heading)' }}>
                    {formatTZS(p.sale_price)}
                  </div>
                </button>
              )
            })}
            {filtered.length === 0 && (
              <div style={{ gridColumn: '1/-1', textAlign: 'center', padding: 40, color: 'var(--color-text-muted)' }}>
                Hakuna bidhaa zinazopatikana kwenye tawi hili
              </div>
            )}
          </div>
        )}
      </div>

      {saleProduct && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setSaleProduct(null)}>
          <div className="modal" style={{ maxWidth: 420 }}>
            <div className="modal-header">
              <h2 style={{ fontSize: '1.05rem' }}>{saleProduct.name}</h2>
              <button className="btn btn-ghost btn-icon" onClick={() => setSaleProduct(null)}><X size={20} /></button>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <p style={{ margin: 0, color: 'var(--color-text-muted)' }}>
                Bei: {formatTZS(saleProduct.sale_price)} · Baki: {saleProduct.quantity_on_hand} {saleProduct.unit}
              </p>
              <div className="form-group">
                <label className="form-label">Idadi ya kuuza</label>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <button type="button" className="btn btn-secondary btn-icon" onClick={() => setSaleQty(qty => Math.max(1, qty - 1))}><Minus size={16} /></button>
                  <input className="form-control" type="number" min={1} max={saleProduct.quantity_on_hand} value={saleQty}
                    onChange={e => setSaleQty(Number(e.target.value))} style={{ textAlign: 'center' }} />
                  <button type="button" className="btn btn-secondary btn-icon" onClick={() => setSaleQty(qty => Math.min(saleProduct.quantity_on_hand, qty + 1))}><Plus size={16} /></button>
                </div>
              </div>
              <div style={{ fontWeight: 800, fontSize: '1.15rem', color: 'var(--color-brand)' }}>
                Jumla: {formatTZS(Math.max(0, saleQty) * saleProduct.sale_price)}
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-secondary" onClick={() => setSaleProduct(null)}>Ghairi</button>
              <button type="button" className="btn btn-primary" onClick={confirmSale}>Lipia</button>
            </div>
          </div>
        </div>
      )}

      {/* Checkout Modal */}
      {checkoutOpen && (
        <div className="modal-overlay">
          <div className="modal" style={{ maxWidth: 460 }}>
            <div className="modal-header">
              <h2 style={{ fontSize: '1.125rem' }}>Malipo — {formatTZS(cart.total)}</h2>
              <button className="btn btn-ghost btn-icon" onClick={() => setCheckoutOpen(false)}><X size={20} /></button>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div className="form-group">
                <label className="form-label">Punguzo (TZS)</label>
                <input className="form-control" type="number" min={0} max={cart.subtotal}
                  value={cart.discount || ''}
                  onChange={e => setDiscount(Number(e.target.value) || 0)} />
              </div>
              {/* Payment Method */}
              <div className="form-group">
                <label className="form-label">Njia ya Malipo</label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  {(['CASH', 'MPESA', 'DENI', 'MCHANGANYIKO'] as const).map(pm => (
                    <button key={pm}
                      onClick={() => setCart(prev => ({ ...prev, payment_method: pm }))}
                      style={{
                        padding: '10px 12px', borderRadius: 'var(--radius-md)', fontWeight: 600,
                        fontSize: '0.875rem', cursor: 'pointer', transition: 'all 0.12s',
                        border: cart.payment_method === pm ? '2px solid var(--color-brand)' : '1.5px solid var(--color-border)',
                        background: cart.payment_method === pm ? 'var(--color-brand-alpha)' : 'var(--color-bg)',
                        color: cart.payment_method === pm ? 'var(--color-brand)' : 'var(--color-text)',
                      }}>
                      {PAYMENT_METHOD_LABELS[pm]}
                    </button>
                  ))}
                </div>
              </div>

              {/* M-Pesa fields */}
              {(cart.payment_method === 'MPESA' || cart.payment_method === 'MCHANGANYIKO') && (
                <>
                  <div className="form-group">
                    <label className="form-label">Nambari ya Muamala wa M-Pesa {cart.payment_method === 'MPESA' ? '*' : ''}</label>
                    <input className="form-control" placeholder="Mfano: FGH7890XYZ"
                      value={cart.mpesa_reference}
                      onChange={e => setCart(prev => ({ ...prev, mpesa_reference: e.target.value }))} />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Namba ya Simu ya Mteja</label>
                    <input className="form-control" placeholder="+255 7XX XXX XXX"
                      value={cart.customer_phone}
                      onChange={e => setCart(prev => ({ ...prev, customer_phone: e.target.value }))} />
                  </div>
                </>
              )}

              {/* Mixed payment breakdown */}
              {cart.payment_method === 'MCHANGANYIKO' && (
                <div style={{ background: 'var(--color-bg)', borderRadius: 'var(--radius-md)', padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <p style={{ fontSize: '0.8125rem', color: 'var(--color-text-muted)', marginBottom: 4 }}>
                    Gawanya malipo (jumla: {formatTZS(cart.total)})
                  </p>
                  {[
                    { key: 'cash_amount', label: 'Taslimu' },
                    { key: 'mpesa_amount', label: 'M-Pesa' },
                    { key: 'deni_amount', label: 'Deni' },
                  ].map(({ key, label }) => (
                    <div key={key} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                      <label style={{ fontSize: '0.875rem', minWidth: 70 }}>{label}</label>
                      <input type="number" min={0} className="form-control" style={{ maxWidth: 140, textAlign: 'right' }}
                        value={(cart as any)[key] || ''}
                        onChange={e => setCart(prev => ({ ...prev, [key]: Number(e.target.value) || 0 }))} />
                    </div>
                  ))}
                  {(() => {
                    const paid = cart.cash_amount + cart.mpesa_amount + cart.deni_amount
                    const diff = paid - cart.total
                    return (
                      <div style={{ fontSize: '0.8125rem', color: Math.abs(diff) < 1 ? 'var(--color-success)' : 'var(--color-danger)', fontWeight: 600 }}>
                        {Math.abs(diff) < 1 ? '✓ Inalingana' : diff > 0 ? `Ziada: ${formatTZS(diff)}` : `Upungufu: ${formatTZS(-diff)}`}
                      </div>
                    )
                  })()}
                </div>
              )}

              {/* Customer selection for Deni */}
              {(cart.payment_method === 'DENI' || (cart.payment_method === 'MCHANGANYIKO' && cart.deni_amount > 0)) && (
                <div className="form-group">
                  <label className="form-label">Mteja (Deni) *</label>
                  <select className="form-control"
                    value={cart.customer_id ?? ''}
                    onChange={e => setCart(prev => ({ ...prev, customer_id: e.target.value || null }))}>
                    <option value="">-- Chagua Mteja --</option>
                    {customers.map(c => (
                      <option key={c.id} value={c.id}>
                        {c.name}{c.phone ? ` · ${c.phone}` : ''}{c.outstanding_debt > 0 ? ` · Deni: ${formatTZS(c.outstanding_debt)}` : ''}
                      </option>
                    ))}
                  </select>
                  <div className="pos-new-customer">
                    <input className="form-control" placeholder="Jina la mteja mpya" value={newCustomerName} onChange={e => setNewCustomerName(e.target.value)} />
                    <input className="form-control" placeholder="Simu" value={newCustomerPhone} onChange={e => setNewCustomerPhone(e.target.value)} />
                    <button className="btn btn-secondary" type="button" disabled={addingCustomer} onClick={() => void addCustomer()}>
                      {addingCustomer ? 'Inaongeza...' : 'Ongeza mteja'}
                    </button>
                  </div>
                </div>
              )}

              {/* Order summary */}
              <div style={{ background: 'var(--color-bg)', borderRadius: 'var(--radius-md)', padding: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.875rem', marginBottom: 6 }}>
                  <span style={{ color: 'var(--color-text-muted)' }}>Jumla ndogo</span>
                  <span>{formatTZS(cart.subtotal)}</span>
                </div>
                {cart.discount > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.875rem', marginBottom: 6, color: 'var(--color-success)' }}>
                    <span>Punguzo</span>
                    <span>- {formatTZS(cart.discount)}</span>
                  </div>
                )}
                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, fontFamily: 'var(--font-heading)', fontSize: '1.1rem', borderTop: '1px solid var(--color-border)', paddingTop: 8 }}>
                  <span>JUMLA</span>
                  <span style={{ color: 'var(--color-brand)' }}>{formatTZS(cart.total)}</span>
                </div>
              </div>
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary" onClick={() => setCheckoutOpen(false)}>Rudi</button>
              <button className="btn btn-primary" onClick={submitSale} disabled={submitting} style={{ minWidth: 140 }}>
                <Check size={16} /> {submitting ? 'Inasajili...' : 'Thibitisha Mauzo'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
