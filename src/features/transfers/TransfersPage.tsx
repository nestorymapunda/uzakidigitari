import { useEffect, useState } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import { supabase } from '../../lib/supabase'
import { formatDateTime, TRANSFER_STATUS_LABELS } from '../../lib/utils'
import { Plus, X, ArrowLeftRight } from 'lucide-react'
import { useForm, useFieldArray } from 'react-hook-form'
import toast from 'react-hot-toast'
import { Link } from 'react-router-dom'
import type { Product } from '../../lib/types'

interface TransferForm {
  from_branch_id: string
  to_branch_id: string
  reason: string
  items: { product_id: string; quantity_sent: number }[]
}

export function TransfersPage() {
  const { activeBusiness, branches } = useAuth()
  const [transfers, setTransfers] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [modalOpen, setModalOpen] = useState(false)
  const [products, setProducts] = useState<Product[]>([])
  const [submitting, setSubmitting] = useState(false)
  const [filter, setFilter] = useState('ALL')

  const { register, handleSubmit, control, reset, formState: { errors } } = useForm<TransferForm>({
    defaultValues: { items: [{ product_id: '', quantity_sent: 1 }] }
  })
  const { fields, append, remove } = useFieldArray({ control, name: 'items' })

  useEffect(() => {
    if (activeBusiness) { loadTransfers(); loadProducts() }
  }, [activeBusiness?.id])

  async function loadTransfers() {
    setLoading(true)
    const { data } = await supabase
      .from('stock_transfers')
      .select(`*, from_branch:branches!from_branch_id(name), to_branch:branches!to_branch_id(name)`)
      .eq('business_id', activeBusiness!.id)
      .order('created_at', { ascending: false })
    setTransfers(data ?? [])
    setLoading(false)
  }

  async function loadProducts() {
    const { data } = await supabase
      .from('products')
      .select('id, name, unit')
      .eq('business_id', activeBusiness!.id)
      .eq('is_active', true)
      .order('name')
    setProducts((data ?? []) as Product[])
  }

  async function onSubmit(data: TransferForm) {
    if (data.from_branch_id === data.to_branch_id) {
      toast.error('Tawi la chanzo na lengwa lazima vitofautiane')
      return
    }
    if (data.items.some(i => !i.product_id)) {
      toast.error('Chagua bidhaa zote')
      return
    }
    setSubmitting(true)
    try {
      const { data: transfer, error: tErr } = await supabase
        .from('stock_transfers')
        .insert({
          business_id: activeBusiness!.id,
          from_branch_id: data.from_branch_id,
          to_branch_id: data.to_branch_id,
          reason: data.reason,
          requested_by: (await supabase.auth.getUser()).data.user!.id,
          status: 'PENDING',
        })
        .select()
        .single()
      if (tErr) throw tErr

      const { error: itemErr } = await supabase
        .from('stock_transfer_items')
        .insert(data.items.map(i => ({
          transfer_id: transfer.id,
          product_id: i.product_id,
          quantity_sent: i.quantity_sent,
        })))
      if (itemErr) throw itemErr

      toast.success('Ombi la uhamisho limetumwa')
      setModalOpen(false)
      reset()
      loadTransfers()
    } catch (err: any) {
      toast.error(err.message ?? 'Hitilafu imetokea')
    }
    setSubmitting(false)
  }

  const STATUS_OPTS = ['ALL', 'PENDING', 'APPROVED', 'IN_TRANSIT', 'RECEIVED', 'REJECTED']
  const statusColor: Record<string, string> = {
    PENDING: 'status-PENDING', APPROVED: 'status-APPROVED',
    IN_TRANSIT: 'status-IN_TRANSIT', RECEIVED: 'status-RECEIVED', REJECTED: 'status-REJECTED',
  }

  const filtered = filter === 'ALL' ? transfers : transfers.filter(t => t.status === filter)

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Uhamisho wa Bidhaa</h1>
          <p className="page-subtitle">Simamia uhamisho wa bidhaa kati ya matawi</p>
        </div>
        <button className="btn btn-primary" onClick={() => { reset(); setModalOpen(true) }}>
          <Plus size={16} /> Omba Uhamisho
        </button>
      </div>

      {/* Status filter */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 20, flexWrap: 'wrap' }}>
        {STATUS_OPTS.map(s => (
          <button key={s} onClick={() => setFilter(s)}
            className={`btn btn-sm ${filter === s ? 'btn-primary' : 'btn-secondary'}`}>
            {s === 'ALL' ? 'Zote' : TRANSFER_STATUS_LABELS[s]}
          </button>
        ))}
      </div>

      <div className="table-wrapper">
        <table>
          <thead>
            <tr>
              <th>Kutoka</th>
              <th>Kwenda</th>
              <th>Sababu</th>
              <th>Hali</th>
              <th>Tarehe</th>
              <th>Vitendo</th>
            </tr>
          </thead>
          <tbody>
            {loading ? [1,2,3].map(i => (
              <tr key={i}>{[1,2,3,4,5,6].map(j => <td key={j}><div className="skeleton skeleton-text" /></td>)}</tr>
            )) : filtered.length === 0 ? (
              <tr><td colSpan={6}>
                <div className="empty-state" style={{ padding: '40px 0' }}>
                  <div className="empty-state-icon"><ArrowLeftRight size={28} /></div>
                  <h3>Hakuna uhamisho</h3>
                </div>
              </td></tr>
            ) : filtered.map((t: any) => (
              <tr key={t.id}>
                <td style={{ fontWeight: 600 }}>{t.from_branch?.name}</td>
                <td style={{ fontWeight: 600 }}>{t.to_branch?.name}</td>
                <td style={{ maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.reason}</td>
                <td><span className={`badge ${statusColor[t.status]}`}>{TRANSFER_STATUS_LABELS[t.status]}</span></td>
                <td style={{ fontSize: '0.8125rem', color: 'var(--color-text-muted)' }}>{formatDateTime(t.created_at)}</td>
                <td>
                  <Link to={`/uhamisho/${t.id}`} className="btn btn-secondary btn-sm">Tazama</Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Create modal */}
      {modalOpen && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setModalOpen(false)}>
          <div className="modal" style={{ maxWidth: 600 }}>
            <div className="modal-header">
              <h2 style={{ fontSize: '1.125rem' }}>Omba Uhamisho wa Bidhaa</h2>
              <button className="btn btn-ghost btn-icon" onClick={() => setModalOpen(false)}><X size={20} /></button>
            </div>
            <form onSubmit={handleSubmit(onSubmit)}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div className="grid-2">
                  <div className="form-group">
                    <label className="form-label">Kutoka Tawi *</label>
                    <select className="form-control" {...register('from_branch_id', { required: 'Chagua tawi' })}>
                      <option value="">-- Chagua --</option>
                      {branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
                    </select>
                    {errors.from_branch_id && <span className="form-error">{errors.from_branch_id.message}</span>}
                  </div>
                  <div className="form-group">
                    <label className="form-label">Kwenda Tawi *</label>
                    <select className="form-control" {...register('to_branch_id', { required: 'Chagua tawi' })}>
                      <option value="">-- Chagua --</option>
                      {branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
                    </select>
                    {errors.to_branch_id && <span className="form-error">{errors.to_branch_id.message}</span>}
                  </div>
                </div>

                <div className="form-group">
                  <label className="form-label">Sababu ya uhamisho *</label>
                  <input className="form-control" placeholder="Mfano: Tawi B linahitaji stoo"
                    {...register('reason', { required: 'Sababu inahitajika' })} />
                  {errors.reason && <span className="form-error">{errors.reason.message}</span>}
                </div>

                <div>
                  <label className="form-label" style={{ marginBottom: 10, display: 'block' }}>Bidhaa *</label>
                  {fields.map((field, idx) => (
                    <div key={field.id} style={{ display: 'flex', gap: 8, marginBottom: 8, alignItems: 'flex-end' }}>
                      <div className="form-group" style={{ flex: 2 }}>
                        <select className="form-control" {...register(`items.${idx}.product_id`, { required: true })}>
                          <option value="">-- Chagua bidhaa --</option>
                          {products.map(p => <option key={p.id} value={p.id}>{p.name} ({p.unit})</option>)}
                        </select>
                      </div>
                      <div className="form-group" style={{ flex: 1 }}>
                        <input className="form-control" type="number" min={1} step="any" placeholder="Kiasi"
                          {...register(`items.${idx}.quantity_sent`, { required: true, valueAsNumber: true, min: 1 })} />
                      </div>
                      {fields.length > 1 && (
                        <button type="button" className="btn btn-ghost btn-icon" onClick={() => remove(idx)}
                          style={{ color: 'var(--color-danger)', marginBottom: 2 }}>
                          <X size={16} />
                        </button>
                      )}
                    </div>
                  ))}
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => append({ product_id: '', quantity_sent: 1 })}>
                    <Plus size={14} /> Ongeza Bidhaa
                  </button>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>Ghairi</button>
                <button type="submit" className="btn btn-primary" disabled={submitting}>
                  {submitting ? 'Inatuma...' : 'Tuma Ombi'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
