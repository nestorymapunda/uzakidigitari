import { useEffect, useState } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import { supabase } from '../../lib/supabase'
import { formatTZS } from '../../lib/utils'
import { Plus, Edit2, Truck, X, Trash2 } from 'lucide-react'
import { useForm } from 'react-hook-form'
import toast from 'react-hot-toast'
import type { Supplier } from '../../lib/types'
import { ListPager, pageRows } from '../../components/ListPager'

interface SupplierForm {
  name: string
  phone: string
  amount_owed: number
}

export function SuppliersPage() {
  const { activeBusiness, activeBranch } = useAuth()
  const [suppliers, setSuppliers] = useState<Supplier[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [modalOpen, setModalOpen] = useState(false)
  const [editSupplier, setEditSupplier] = useState<Supplier | null>(null)
  const [page, setPage] = useState(0)

  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<SupplierForm>()

  useEffect(() => {
    if (activeBusiness && activeBranch) {
      setPage(0)
      loadSuppliers()
    }
  }, [activeBusiness?.id, activeBranch?.id])

  async function loadSuppliers() {
    setLoading(true)
    const { data } = await supabase
      .from('suppliers').select('*')
      .eq('business_id', activeBusiness!.id)
      .eq('branch_id', activeBranch!.id)
      .order('name')
    setSuppliers(data ?? [])
    setLoading(false)
  }

  function openAdd() {
    setEditSupplier(null)
    reset({ name: '', phone: '', amount_owed: 0 })
    setModalOpen(true)
  }

  function openEdit(s: Supplier) {
    setEditSupplier(s)
    reset({ name: s.name, phone: s.phone ?? '', amount_owed: s.amount_owed })
    setModalOpen(true)
  }

  async function onSubmit(data: SupplierForm) {
    try {
      if (editSupplier) {
        const { error } = await supabase.from('suppliers').update(data).eq('id', editSupplier.id)
        if (error) throw error
        toast.success('Muuzaji amesasishwa')
      } else {
        if (!activeBranch) throw new Error('Chagua tawi kabla ya kuongeza muuzaji')
        const { error } = await supabase.from('suppliers').insert({ ...data, business_id: activeBusiness!.id, branch_id: activeBranch.id })
        if (error) throw error
        toast.success('Muuzaji ameongezwa')
      }
      setModalOpen(false)
      loadSuppliers()
    } catch (err: any) {
      toast.error(err.message ?? 'Hitilafu imetokea')
    }
  }

  async function removeSupplier(s: Supplier) {
    if (!confirm(`Ondoa ${s.name} kwenye mfumo?`)) return
    const { error } = await supabase.from('suppliers').delete().eq('id', s.id)
    if (error) toast.error('Imeshindwa kumwondoa muuzaji')
    else { toast.success('Muuzaji ameondolewa'); loadSuppliers() }
  }

  const filtered = suppliers.filter(s =>
    s.name.toLowerCase().includes(search.toLowerCase()) ||
    (s.phone ?? '').includes(search)
  )

  const totalOwed = suppliers.reduce((s, sup) => s + Number(sup.amount_owed), 0)

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Wauzaji</h1>
          <p className="page-subtitle">{suppliers.length} wauzaji · Tunawadai: {formatTZS(totalOwed)}</p>
        </div>
        <button className="btn btn-primary" onClick={openAdd}><Plus size={16} /> Ongeza Muuzaji</button>
      </div>

      <div style={{ position: 'relative', maxWidth: 400, marginBottom: 20 }}>
        <input className="form-control" placeholder="Tafuta muuzaji..."
          value={search} onChange={e => { setSearch(e.target.value); setPage(0) }} />
      </div>

      <div className="table-wrapper">
        <table>
          <thead>
            <tr>
              <th>Muuzaji</th>
              <th>Simu</th>
              <th>Tunalodaiwa</th>
              <th>Vitendo</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              [...Array(4)].map((_, i) => (
                <tr key={i}>{[...Array(4)].map((_, j) => <td key={j}><div className="skeleton skeleton-text" /></td>)}</tr>
              ))
            ) : filtered.length === 0 ? (
              <tr>
                <td colSpan={4}>
                  <div className="empty-state" style={{ padding: '40px 0' }}>
                    <div className="empty-state-icon"><Truck size={28} /></div>
                    <h3>Hakuna wauzaji bado</h3>
                  </div>
                </td>
              </tr>
            ) : pageRows(filtered, page).map(s => (
              <tr key={s.id}>
                <td><div style={{ fontWeight: 600 }}>{s.name}</div></td>
                <td style={{ fontFamily: 'monospace', fontSize: '0.8125rem' }}>{s.phone ?? '—'}</td>
                <td>
                  {Number(s.amount_owed) > 0 ? (
                    <span style={{ fontWeight: 700, color: 'var(--color-warning)', fontFamily: 'var(--font-heading)' }}>
                      {formatTZS(s.amount_owed)}
                    </span>
                  ) : (
                    <span className="badge badge-success">Hakuna deni</span>
                  )}
                </td>
                <td>
                  <button className="btn btn-ghost btn-sm btn-icon" onClick={() => openEdit(s)} title="Hariri"><Edit2 size={14} /></button>
                  <button className="btn btn-ghost btn-sm btn-icon" onClick={() => removeSupplier(s)} title="Ondoa" style={{ color: 'var(--color-danger)' }}><Trash2 size={14} /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!loading && <ListPager page={page} total={filtered.length} onPage={setPage} />}

      {modalOpen && (
        <div className="modal-overlay">
          <div className="modal" style={{ maxWidth: 400 }}>
            <div className="modal-header">
              <h2 style={{ fontSize: '1.125rem' }}>{editSupplier ? 'Hariri Muuzaji' : 'Ongeza Muuzaji Mpya'}</h2>
              <button className="btn btn-ghost btn-icon" onClick={() => setModalOpen(false)}><X size={20} /></button>
            </div>
            <form onSubmit={handleSubmit(onSubmit)}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div className="form-group">
                  <label className="form-label">Jina la Muuzaji *</label>
                  <input className="form-control" {...register('name', { required: 'Inahitajika' })} />
                  {errors.name && <span className="form-error">{errors.name.message}</span>}
                </div>
                <div className="form-group">
                  <label className="form-label">Namba ya Simu</label>
                  <input className="form-control" {...register('phone')} />
                </div>
                <div className="form-group">
                  <label className="form-label">Tunalodaiwa (TZS)</label>
                  <input className="form-control" type="number" min={0} step="any"
                    {...register('amount_owed', { valueAsNumber: true })} />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>Ghairi</button>
                <button type="submit" className="btn btn-primary" disabled={isSubmitting}>
                  {isSubmitting ? 'Inahifadhi...' : 'Hifadhi'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
