import { useEffect, useState } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import { supabase } from '../../lib/supabase'
import { formatTZS, formatDate } from '../../lib/utils'
import { Plus, Search, Edit2, Users, X, Trash2 } from 'lucide-react'
import { useForm } from 'react-hook-form'
import toast from 'react-hot-toast'
import type { Customer, Receipt } from '../../lib/types'
import { ListPager, pageRows } from '../../components/ListPager'

interface CustomerForm {
  name: string
  phone: string
}

export function CustomersPage() {
  const { activeBusiness, activeBranch } = useAuth()
  const [customers, setCustomers] = useState<Customer[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [modalOpen, setModalOpen] = useState(false)
  const [editCustomer, setEditCustomer] = useState<Customer | null>(null)
  const [detailCustomer, setDetailCustomer] = useState<Customer | null>(null)
  const [history, setHistory] = useState<Receipt[]>([])
  const [histLoading, setHistLoading] = useState(false)
  const [payCustomer, setPayCustomer] = useState<Customer | null>(null)
  const [payAmount, setPayAmount] = useState('')
  const [paying, setPaying] = useState(false)
  const [page, setPage] = useState(0)

  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<CustomerForm>()

  useEffect(() => {
    if (activeBusiness && activeBranch) {
      setPage(0)
      loadCustomers()
    }
  }, [activeBusiness?.id, activeBranch?.id])

  async function loadCustomers() {
    setLoading(true)
    const { data } = await supabase
      .from('customers')
      .select('*')
      .eq('business_id', activeBusiness!.id)
      .eq('branch_id', activeBranch!.id)
      .order('name')
    setCustomers(data ?? [])
    setLoading(false)
  }

  async function openDetail(c: Customer) {
    setDetailCustomer(c)
    setHistLoading(true)
    const { data } = await supabase
      .from('receipts')
      .select('*')
      .eq('customer_id', c.id)
      .eq('branch_id', activeBranch!.id)
      .order('created_at', { ascending: false })
      .limit(10)
    setHistory((data as any) ?? [])
    setHistLoading(false)
  }

  function openAdd() {
    setEditCustomer(null)
    reset({ name: '', phone: '' })
    setModalOpen(true)
  }

  function openEdit(c: Customer) {
    setEditCustomer(c)
    reset({ name: c.name, phone: c.phone ?? '' })
    setModalOpen(true)
  }

  async function onSubmit(data: CustomerForm) {
    try {
      if (editCustomer) {
        const { error } = await supabase.from('customers').update(data).eq('id', editCustomer.id)
        if (error) throw error
        toast.success('Mteja amesasishwa')
      } else {
        if (!activeBranch) throw new Error('Chagua tawi kabla ya kuongeza mteja')
        const { error } = await supabase.from('customers').insert({ ...data, business_id: activeBusiness!.id, branch_id: activeBranch.id })
        if (error) throw error
        toast.success('Mteja ameongezwa')
      }
      setModalOpen(false)
      loadCustomers()
    } catch (err: any) {
      toast.error(err.message ?? 'Hitilafu imetokea')
    }
  }

  async function removeCustomer(c: Customer) {
    if (!confirm(`Ondoa ${c.name} kwenye mfumo?`)) return
    await supabase.from('receipts').update({ customer_id: null }).eq('customer_id', c.id)
    const { error } = await supabase.from('customers').delete().eq('id', c.id)
    if (error) toast.error('Imeshindwa kumwondoa mteja')
    else {
      toast.success('Mteja ameondolewa')
      if (detailCustomer?.id === c.id) setDetailCustomer(null)
      loadCustomers()
    }
  }

  function openPay(c: Customer) {
    setPayCustomer(c)
    setPayAmount(String(c.outstanding_debt))
  }

  async function payDebt() {
    if (!payCustomer || !activeBranch) {
      toast.error('Chagua tawi kabla ya kupokea malipo')
      return
    }
    const amount = Number(payAmount)
    if (!Number.isFinite(amount) || amount <= 0) {
      toast.error('Weka kiasi sahihi')
      return
    }
    setPaying(true)
    const { data, error } = await supabase.rpc('fn_pay_customer_debt', {
      p_customer_id: payCustomer.id,
      p_branch_id: activeBranch.id,
      p_amount: amount,
      p_description: `Malipo ya deni: ${payCustomer.name}`,
    })
    setPaying(false)
    if (error) {
      toast.error(error.message)
      return
    }
    const remaining = Number(data ?? 0)
    toast.success(remaining > 0 ? `Malipo yameingia kwenye wallet. Deni lililobaki: ${formatTZS(remaining)}` : 'Deni limelipwa na pesa zimeingia kwenye wallet')
    setPayCustomer(null)
    loadCustomers()
    if (detailCustomer?.id === payCustomer.id) setDetailCustomer(prev => prev ? { ...prev, outstanding_debt: remaining } : null)
  }

  const filtered = customers.filter(c =>
    c.name.toLowerCase().includes(search.toLowerCase()) ||
    (c.phone ?? '').includes(search)
  )

  const totalDebt = customers.reduce((s, c) => s + Number(c.outstanding_debt), 0)

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Wateja</h1>
          <p className="page-subtitle">{customers.length} wateja · Madeni: {formatTZS(totalDebt)}</p>
        </div>
        <button className="btn btn-primary" onClick={openAdd}><Plus size={16} /> Ongeza Mteja</button>
      </div>

      {/* Search */}
      <div style={{ position: 'relative', maxWidth: 400, marginBottom: 20 }}>
        <Search size={15} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--color-text-muted)' }} />
        <input className="form-control" placeholder="Tafuta jina au namba ya simu..." style={{ paddingLeft: 34 }}
          value={search} onChange={e => { setSearch(e.target.value); setPage(0) }} />
      </div>

      <div className="table-wrapper">
        <table>
          <thead>
            <tr>
              <th>Mteja</th>
              <th>Simu</th>
              <th>Deni (Anayodaiwa)</th>
              <th>Manunuzi ya Mwisho</th>
              <th>Vitendo</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              [...Array(5)].map((_, i) => (
                <tr key={i}>{[...Array(5)].map((_, j) => <td key={j}><div className="skeleton skeleton-text" /></td>)}</tr>
              ))
            ) : filtered.length === 0 ? (
              <tr>
                <td colSpan={5}>
                  <div className="empty-state" style={{ padding: '40px 0' }}>
                    <div className="empty-state-icon"><Users size={28} /></div>
                    <h3>Hakuna wateja bado</h3>
                    <p>Ongeza wateja wa kwanza</p>
                  </div>
                </td>
              </tr>
            ) : pageRows(filtered, page).map(c => (
              <tr key={c.id} style={{ cursor: 'pointer' }} onClick={() => openDetail(c)}>
                <td>
                  <div style={{ fontWeight: 600 }}>{c.name}</div>
                </td>
                <td style={{ fontSize: '0.8125rem', fontFamily: 'monospace' }}>{c.phone ?? '—'}</td>
                <td>
                  {Number(c.outstanding_debt) > 0 ? (
                    <span style={{ fontWeight: 700, color: 'var(--color-danger)', fontFamily: 'var(--font-heading)' }}>
                      {formatTZS(c.outstanding_debt)}
                    </span>
                  ) : (
                    <span className="badge badge-success">Hakuna deni</span>
                  )}
                </td>
                <td style={{ fontSize: '0.8125rem', color: 'var(--color-text-muted)' }}>
                  {c.last_purchase_at ? formatDate(c.last_purchase_at) : '—'}
                </td>
                <td onClick={e => e.stopPropagation()}>
                  <div style={{ display: 'flex', gap: 4 }}>
                    <button className="btn btn-ghost btn-sm btn-icon" onClick={() => removeCustomer(c)} title="Ondoa" style={{ color: 'var(--color-danger)' }}>
                      <Trash2 size={14} />
                    </button>
                    <button className="btn btn-ghost btn-sm btn-icon" onClick={() => openEdit(c)} title="Hariri">
                      <Edit2 size={14} />
                    </button>
                    {Number(c.outstanding_debt) > 0 && (
                      <button className="btn btn-ghost btn-sm" onClick={() => openPay(c)}
                        style={{ fontSize: '0.75rem', color: 'var(--color-success)' }}>
                        Lipa deni
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!loading && <ListPager page={page} total={filtered.length} onPage={setPage} />}

      {/* Add/Edit Modal */}
      {modalOpen && (
        <div className="modal-overlay">
          <div className="modal" style={{ maxWidth: 400 }}>
            <div className="modal-header">
              <h2 style={{ fontSize: '1.125rem' }}>{editCustomer ? 'Hariri Mteja' : 'Ongeza Mteja Mpya'}</h2>
              <button className="btn btn-ghost btn-icon" onClick={() => setModalOpen(false)}><X size={20} /></button>
            </div>
            <form onSubmit={handleSubmit(onSubmit)}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div className="form-group">
                  <label className="form-label">Jina kamili *</label>
                  <input className="form-control" placeholder="Mfano: Amina Hassan"
                    {...register('name', { required: 'Jina linahitajika' })} />
                  {errors.name && <span className="form-error">{errors.name.message}</span>}
                </div>
                <div className="form-group">
                  <label className="form-label">Namba ya simu</label>
                  <input className="form-control" placeholder="+255 7XX XXX XXX" {...register('phone')} />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>Ghairi</button>
                <button type="submit" className="btn btn-primary" disabled={isSubmitting}>
                  {isSubmitting ? 'Inahifadhi...' : editCustomer ? 'Hifadhi' : 'Ongeza'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {payCustomer && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setPayCustomer(null)}>
          <div className="modal" style={{ maxWidth: 400 }}>
            <div className="modal-header">
              <h2 style={{ fontSize: '1.05rem' }}>Lipa deni</h2>
              <button className="btn btn-ghost btn-icon" onClick={() => setPayCustomer(null)}><X size={18} /></button>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <p className="text-sm text-muted" style={{ margin: 0 }}>
                {payCustomer.name} · deni {formatTZS(payCustomer.outstanding_debt)}. Pesa hizi zitaingia kwenye wallet ya {activeBranch?.name ?? 'tawi'}.
              </p>
              <div className="form-group">
                <label className="form-label">Kiasi kinacholipwa (TZS)</label>
                <input className="form-control" type="number" min={0} step="any" value={payAmount} onChange={e => setPayAmount(e.target.value)} />
              </div>
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary" type="button" onClick={() => setPayCustomer(null)}>Ghairi</button>
              <button className="btn btn-primary" type="button" disabled={paying} onClick={() => void payDebt()}>
                {paying ? 'Inahifadhi...' : 'Lipa deni'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Customer Detail Drawer */}
      {detailCustomer && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setDetailCustomer(null)}>
          <div className="modal" style={{ maxWidth: 500 }}>
            <div className="modal-header">
              <div>
                <h2 style={{ fontSize: '1.125rem' }}>{detailCustomer.name}</h2>
                {detailCustomer.phone && <p style={{ fontSize: '0.8125rem', color: 'var(--color-text-muted)' }}>{detailCustomer.phone}</p>}
              </div>
              <button className="btn btn-ghost btn-icon" onClick={() => setDetailCustomer(null)}><X size={20} /></button>
            </div>
            <div className="modal-body">
              <div style={{ display: 'flex', gap: 12, marginBottom: 20 }}>
                <div style={{ flex: 1, background: 'var(--color-bg)', borderRadius: 'var(--radius-md)', padding: 14, textAlign: 'center' }}>
                  <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', marginBottom: 4 }}>Deni</div>
                  <div style={{ fontWeight: 800, fontSize: '1.1rem', color: Number(detailCustomer.outstanding_debt) > 0 ? 'var(--color-danger)' : 'var(--color-success)', fontFamily: 'var(--font-heading)' }}>
                    {formatTZS(detailCustomer.outstanding_debt)}
                  </div>
                  {Number(detailCustomer.outstanding_debt) > 0 && (
                    <button className="btn btn-primary btn-sm" style={{ marginTop: 8, fontSize: '0.75rem' }}
                      onClick={() => openPay(detailCustomer)}>Lipa deni</button>
                  )}
                </div>
                <div style={{ flex: 1, background: 'var(--color-bg)', borderRadius: 'var(--radius-md)', padding: 14, textAlign: 'center' }}>
                  <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', marginBottom: 4 }}>Manunuzi ya Mwisho</div>
                  <div style={{ fontWeight: 600, fontSize: '0.875rem' }}>
                    {detailCustomer.last_purchase_at ? formatDate(detailCustomer.last_purchase_at) : '—'}
                  </div>
                </div>
              </div>
              <h3 style={{ fontSize: '0.9rem', marginBottom: 10 }}>Historia ya Manunuzi (10 za Hivi Karibuni)</h3>
              {histLoading ? (
                [...Array(3)].map((_, i) => <div key={i} className="skeleton skeleton-text" style={{ marginBottom: 8 }} />)
              ) : history.length === 0 ? (
                <p style={{ color: 'var(--color-text-muted)', fontSize: '0.875rem' }}>Hakuna manunuzi yaliyorekodiwa</p>
              ) : history.map((r: any) => (
                <div key={r.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid var(--color-border)', fontSize: '0.8125rem' }}>
                  <div>
                    <span style={{ fontFamily: 'monospace', fontWeight: 600 }}>{r.receipt_number}</span>
                    <span style={{ color: 'var(--color-text-muted)', marginLeft: 8 }}>{formatDate(r.created_at)}</span>
                  </div>
                  <span style={{ fontWeight: 700, fontFamily: 'var(--font-heading)' }}>{formatTZS(r.total)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
