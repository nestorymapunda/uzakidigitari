import { useEffect, useState } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import { usePermissions } from '../../hooks/usePermissions'
import { canTransferProducts, membershipRoles } from '../../lib/access'
import { supabase } from '../../lib/supabase'
import { formatDateTime, TRANSFER_STATUS_LABELS } from '../../lib/utils'
import { Plus, X, ArrowLeftRight } from 'lucide-react'
import { useForm, useFieldArray } from 'react-hook-form'
import toast from 'react-hot-toast'
import { Link } from 'react-router-dom'
import type { Branch, Product } from '../../lib/types'
import { ListPager, pageRows } from '../../components/ListPager'

interface TransferForm {
  from_branch_id: string
  to_branch_id: string
  reason: string
  items: { product_id: string; quantity_sent: number }[]
}

interface StockedProduct extends Product {
  quantity_on_hand: number
}

function ProductSearch({
  products,
  value,
  onPick,
}: {
  products: StockedProduct[]
  value: string
  onPick: (id: string) => void
}) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const selected = products.find(product => product.id === value)
  const matches = products.filter(product =>
    product.name.toLowerCase().includes(query.trim().toLowerCase())
  ).slice(0, 8)

  return (
    <div style={{ position: 'relative', flex: 2 }}>
      <input
        className="form-control"
        placeholder="Tafuta bidhaa..."
        value={open ? query : selected ? `${selected.name} — ipo ${selected.quantity_on_hand}` : ''}
        onFocus={() => { setOpen(true); setQuery('') }}
        onChange={event => { setQuery(event.target.value); setOpen(true) }}
      />
      {open && (
        <div style={{
          position: 'absolute', zIndex: 20, top: 'calc(100% + 4px)', left: 0, right: 0,
          background: '#fff', border: '1px solid var(--color-border)', borderRadius: 12,
          boxShadow: '0 8px 24px rgba(16, 24, 32, 0.12)', maxHeight: 240, overflow: 'auto',
        }}>
          {matches.length === 0 ? (
            <div style={{ padding: 12, color: 'var(--color-text-muted)', fontSize: '0.85rem' }}>Hakuna bidhaa</div>
          ) : matches.map(product => (
            <button
              key={product.id}
              type="button"
              onClick={() => { onPick(product.id); setOpen(false); setQuery('') }}
              style={{
                display: 'flex', justifyContent: 'space-between', width: '100%', textAlign: 'left',
                border: 'none', background: 'transparent', padding: '10px 12px', cursor: 'pointer',
              }}
            >
              <span>{product.name}</span>
              <small style={{ color: 'var(--color-text-muted)' }}>ipo {product.quantity_on_hand}</small>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export function TransfersPage() {
  const { user, profile, activeBusiness, activeBranch, myMembership } = useAuth()
  const { hasPermission } = usePermissions()
  const canTransfer = canTransferProducts(membershipRoles(myMembership), hasPermission)
  const [transfers, setTransfers] = useState<any[]>([])
  const [transferBranches, setTransferBranches] = useState<Branch[]>([])
  const [loading, setLoading] = useState(true)
  const [modalOpen, setModalOpen] = useState(false)
  const [products, setProducts] = useState<StockedProduct[]>([])
  const [submitting, setSubmitting] = useState(false)
  const [filter, setFilter] = useState('ALL')
  const [page, setPage] = useState(0)

  const { register, handleSubmit, control, reset, watch, setValue, formState: { errors } } = useForm<TransferForm>({
    defaultValues: { items: [{ product_id: '', quantity_sent: 1 }] }
  })
  const { fields, append, remove } = useFieldArray({ control, name: 'items' })
  const fromBranchId = watch('from_branch_id')

  useEffect(() => {
    if (activeBusiness) {
      loadTransfers()
      loadTransferBranches()
    }
  }, [activeBusiness?.id])

  useEffect(() => {
    if (fromBranchId) loadProducts(fromBranchId)
    else setProducts([])
  }, [fromBranchId])

  async function loadTransferBranches() {
    const { data, error } = await supabase
      .from('branches')
      .select('*')
      .eq('business_id', activeBusiness!.id)
      .eq('is_active', true)
      .order('name')
    if (error) {
      toast.error('Imeshindwa kupakia matawi ya uhamisho')
      setTransferBranches([])
      return
    }
    setTransferBranches(data ?? [])
  }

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

  async function loadProducts(branchId: string) {
    const { data } = await supabase
      .from('inventory')
      .select('quantity_on_hand, products(id, name, unit, is_active)')
      .eq('branch_id', branchId)
    const list: StockedProduct[] = []
    for (const row of data ?? []) {
      const product = (row as any).products
      const item = Array.isArray(product) ? product[0] : product
      if (!item || item.is_active === false) continue
      list.push({ ...item, quantity_on_hand: Number((row as any).quantity_on_hand) })
    }
    list.sort((a, b) => a.name.localeCompare(b.name))
    setProducts(list)
  }

  async function onSubmit(data: TransferForm) {
    if (!canTransfer) {
      toast.error('Huna ruhusa ya kuhamisha bidhaa kati ya matawi')
      return
    }
    if (data.from_branch_id === data.to_branch_id) {
      toast.error('Tawi la chanzo na lengwa lazima vitofautiane')
      return
    }
    if (data.items.some(i => !i.product_id || Number(i.quantity_sent) <= 0)) {
      toast.error('Chagua bidhaa na kiasi sahihi')
      return
    }
    setSubmitting(true)
    const ids = [...new Set(data.items.map(item => item.product_id))]
    const { data: fresh, error: stockError } = await supabase
      .from('inventory')
      .select('product_id, quantity_on_hand, products(name)')
      .eq('branch_id', data.from_branch_id)
      .in('product_id', ids)
    if (stockError) {
      toast.error('Imeshindwa kukagua stock')
      setSubmitting(false)
      return
    }
    const available = new Map<string, { name: string; quantity: number }>()
    for (const row of fresh ?? []) {
      const product = (row as any).products
      const item = Array.isArray(product) ? product[0] : product
      available.set((row as any).product_id, {
        name: item?.name ?? 'Bidhaa',
        quantity: Number((row as any).quantity_on_hand),
      })
    }
    const wanted = new Map<string, number>()
    for (const item of data.items) {
      wanted.set(item.product_id, (wanted.get(item.product_id) ?? 0) + Number(item.quantity_sent))
    }
    for (const [productId, quantity] of wanted) {
      const stocked = available.get(productId)
      const have = stocked?.quantity ?? 0
      if (quantity > have) {
        toast.error(`${stocked?.name ?? 'Bidhaa'} iliyopo ni ${have}. Uhamisho umekataliwa. Hakuna kilichobadilika.`)
        setSubmitting(false)
        return
      }
    }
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
          product_name: available.get(i.product_id)?.name ?? null,
          quantity_sent: i.quantity_sent,
        })))
      if (itemErr) throw itemErr

      const fromName = transferBranches.find(branch => branch.id === data.from_branch_id)?.name ?? ''
      const toName = transferBranches.find(branch => branch.id === data.to_branch_id)?.name ?? ''
      const actor = profile?.full_name || 'Mtumiaji'
      const itemText = data.items.map(item => {
        const stocked = products.find(product => product.id === item.product_id)
        return `${stocked?.name ?? 'Bidhaa'} x ${item.quantity_sent}`
      }).join(', ')
      await supabase.from('audit_logs').insert({
        business_id: activeBusiness!.id,
        user_id: user!.id,
        action: 'TRANSFER_REQUESTED',
        table_name: 'stock_transfers',
        record_id: transfer.id,
        new_data: {
          actor_name: actor,
          from_branch: fromName,
          to_branch: toName,
          items: itemText,
          summary: `${actor} ameomba uhamisho (${fromName} → ${toName}): ${itemText}`,
        },
      })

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
        {canTransfer && (
          <button className="btn btn-primary" onClick={() => {
            reset({
              from_branch_id: activeBranch?.id ?? '',
              to_branch_id: '',
              reason: '',
              items: [{ product_id: '', quantity_sent: 1 }],
            })
            setModalOpen(true)
          }}>
            <Plus size={16} /> Omba Uhamisho
          </button>
        )}
      </div>

      {/* Status filter */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 20, flexWrap: 'wrap' }}>
        {STATUS_OPTS.map(s => (
          <button key={s} onClick={() => { setFilter(s); setPage(0) }}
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
            ) : pageRows(filtered, page).map((t: any) => (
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
      {!loading && <ListPager page={page} total={filtered.length} onPage={setPage} />}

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
                      {transferBranches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
                    </select>
                    {errors.from_branch_id && <span className="form-error">{errors.from_branch_id.message}</span>}
                  </div>
                  <div className="form-group">
                    <label className="form-label">Kwenda Tawi *</label>
                    <select className="form-control" {...register('to_branch_id', { required: 'Chagua tawi' })}>
                      <option value="">-- Chagua --</option>
                      {transferBranches.filter(b => b.id !== fromBranchId).map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
                    </select>
                    {errors.to_branch_id && <span className="form-error">{errors.to_branch_id.message}</span>}
                  </div>
                </div>

                <p style={{ color: 'var(--color-text-muted)', fontSize: '0.8125rem', margin: 0 }}>
                  Ombi hili halibadilishi bidhaa wala stock. Mabadiliko yanafanyika tu baada ya tawi lengwa kuthibitisha upokeaji.
                </p>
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
                        <input type="hidden" {...register(`items.${idx}.product_id`, { required: true })} />
                        <ProductSearch
                          products={products}
                          value={watch(`items.${idx}.product_id`)}
                          onPick={id => setValue(`items.${idx}.product_id`, id, { shouldValidate: true })}
                        />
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
