import { useEffect, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import { usePermissions } from '../../hooks/usePermissions'
import { canTransferProducts, membershipRoles } from '../../lib/access'
import { supabase } from '../../lib/supabase'
import { formatDateTime, TRANSFER_STATUS_LABELS } from '../../lib/utils'
import { ArrowLeft, Check, X, Send, PackageCheck } from 'lucide-react'
import toast from 'react-hot-toast'
import { useForm } from 'react-hook-form'

const STATUS_STEPS = ['PENDING', 'APPROVED', 'IN_TRANSIT', 'RECEIVED']

export function TransferDetailPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { activeBranch, myMembership } = useAuth()
  const { hasPermission } = usePermissions()
  const [transfer, setTransfer] = useState<any>(null)
  const [names, setNames] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [actionLoading, setActionLoading] = useState(false)
  const [receiveModal, setReceiveModal] = useState(false)
  const { register, handleSubmit } = useForm<{ variance_reason: string; items: any[] }>()

  const roles = membershipRoles(myMembership)
  const canApprove = roles.some(role => role === 'OWNER_ADMIN' || role === 'MANAGER')
  const canReceive = !!transfer
    && activeBranch?.id === transfer.to_branch_id
    && canTransferProducts(roles, hasPermission)
  const canReject = canApprove || (transfer?.status === 'IN_TRANSIT' && canReceive)

  useEffect(() => { if (id) loadTransfer() }, [id])

  async function loadTransfer() {
    setLoading(true)
    const { data } = await supabase
      .from('stock_transfers')
      .select(`*, from_branch:branches!from_branch_id(name, location), to_branch:branches!to_branch_id(name, location), items:stock_transfer_items(*, product:products(name, unit))`)
      .eq('id', id)
      .single()
    setTransfer(data)
    const ids = [data?.requested_by, data?.approved_by, data?.received_by].filter(Boolean)
    if (ids.length > 0) {
      const { data: people } = await supabase.from('profiles').select('id, full_name').in('id', ids)
      const map: Record<string, string> = {}
      for (const person of people ?? []) map[person.id] = person.full_name || 'Mtumiaji'
      setNames(map)
    } else {
      setNames({})
    }
    setLoading(false)
  }

  async function advance(newStatus: string, extraData: any = {}) {
    setActionLoading(true)
    try {
      const { error } = await supabase.rpc('fn_advance_transfer_status', {
        p_transfer_id: id,
        p_new_status: newStatus,
        p_variance_reason: extraData.variance_reason ?? null,
        p_received_items: extraData.receivedItems ?? null,
      })
      if (error) throw error
      toast.success(`Hali imebadilishwa: ${TRANSFER_STATUS_LABELS[newStatus]}`)
      loadTransfer()
      setReceiveModal(false)
    } catch (err: any) {
      toast.error(err.message ?? 'Hitilafu imetokea')
    }
    setActionLoading(false)
  }

  async function reject() {
    if (!confirm('Kataa uhamisho huu? Bidhaa na stock za matawi yote zitabaki kama zilivyo.')) return
    advance('REJECTED')
  }

  function onReceiveSubmit(data: any) {
    const receivedItems = transfer.items.map((item: any, i: number) => ({
      transfer_item_id: item.id,
      quantity_received: Number(data[`qty_${i}`] ?? item.quantity_sent),
    }))
    advance('RECEIVED', { variance_reason: data.variance_reason, receivedItems })
  }

  if (loading) return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {[1,2,3,4].map(i => <div key={i} className="skeleton skeleton-card" />)}
    </div>
  )
  if (!transfer) return <div className="empty-state"><h3>Uhamisho haupatikani</h3></div>

  const stepIdx = STATUS_STEPS.indexOf(transfer.status)

  return (
    <div>
      <button className="btn btn-ghost" onClick={() => navigate('/uhamisho')} style={{ marginBottom: 16 }}>
        <ArrowLeft size={16} /> Rudi Uhamisho
      </button>

      <div className="page-header">
        <div>
          <h1 className="page-title">Uhamisho wa Bidhaa</h1>
          <p className="page-subtitle">{formatDateTime(transfer.created_at)}</p>
        </div>
        <span className={`badge status-${transfer.status}`} style={{ fontSize: '0.875rem', padding: '6px 14px' }}>
          {TRANSFER_STATUS_LABELS[transfer.status]}
        </span>
      </div>

      {/* Progress steps */}
      {transfer.status !== 'REJECTED' && (
        <div className="card" style={{ marginBottom: 20 }}>
          <div style={{ display: 'flex', alignItems: 'center' }}>
            {STATUS_STEPS.map((s, i) => (
              <div key={s} style={{ display: 'flex', alignItems: 'center', flex: i < STATUS_STEPS.length - 1 ? 1 : 'none' }}>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
                  <div style={{
                    width: 32, height: 32, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center',
                    background: i <= stepIdx ? 'var(--color-brand)' : 'var(--color-bg)',
                    border: `2px solid ${i <= stepIdx ? 'var(--color-brand)' : 'var(--color-border)'}`,
                    color: i <= stepIdx ? 'white' : 'var(--color-text-muted)',
                    fontWeight: 700, fontSize: '0.8rem', fontFamily: 'var(--font-heading)',
                  }}>{i < stepIdx ? <Check size={14} /> : i + 1}</div>
                  <span style={{ fontSize: '0.7rem', color: i <= stepIdx ? 'var(--color-text)' : 'var(--color-text-muted)', fontWeight: i === stepIdx ? 600 : 400, whiteSpace: 'nowrap' }}>
                    {TRANSFER_STATUS_LABELS[s]}
                  </span>
                </div>
                {i < STATUS_STEPS.length - 1 && (
                  <div style={{ flex: 1, height: 2, background: i < stepIdx ? 'var(--color-brand)' : 'var(--color-border)', margin: '0 8px', marginBottom: 20 }} />
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 20 }}>
        {/* Info */}
        <div className="card">
          <h3 style={{ fontSize: '0.9rem', marginBottom: 14, color: 'var(--color-text-muted)' }}>Maelezo ya Uhamisho</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <InfoRow label="Kutoka" value={transfer.from_branch?.name} />
            <InfoRow label="Kwenda" value={transfer.to_branch?.name} />
            <InfoRow label="Aliyeomba" value={names[transfer.requested_by] ?? '—'} />
            <InfoRow label="Aliyeidhinisha" value={names[transfer.approved_by] ?? '—'} />
            <InfoRow label="Mpokeaji" value={names[transfer.received_by] ?? '—'} />
            <InfoRow label="Sababu" value={transfer.reason} />
            {transfer.variance_reason && <InfoRow label="Sababu ya Tofauti" value={transfer.variance_reason} />}
          </div>
        </div>

        {/* Actions */}
        <div className="card">
          <h3 style={{ fontSize: '0.9rem', marginBottom: 14, color: 'var(--color-text-muted)' }}>Vitendo</h3>
          {transfer.status === 'PENDING' && canApprove && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <button className="btn btn-primary" disabled={actionLoading} onClick={() => advance('APPROVED')}>
                <Check size={16} /> Idhinisha Uhamisho
              </button>
              <button className="btn btn-danger" disabled={actionLoading} onClick={reject}>
                <X size={16} /> Kataa
              </button>
            </div>
          )}
          {transfer.status === 'APPROVED' && canApprove && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <button className="btn btn-primary" disabled={actionLoading} onClick={() => advance('IN_TRANSIT')}>
                <Send size={16} /> Tuma Bidhaa (Njiani)
              </button>
              <button className="btn btn-danger" disabled={actionLoading} onClick={reject}>
                <X size={16} /> Kataa
              </button>
            </div>
          )}
          {transfer.status === 'IN_TRANSIT' && canReceive && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <button className="btn btn-primary" disabled={actionLoading} onClick={() => setReceiveModal(true)}>
                <PackageCheck size={16} /> Thibitisha Upokelewa
              </button>
              {canReject && (
                <button className="btn btn-danger" disabled={actionLoading} onClick={reject}>
                  <X size={16} /> Kataa
                </button>
              )}
            </div>
          )}
          {transfer.status === 'IN_TRANSIT' && !canReceive && canReject && (
            <button className="btn btn-danger" disabled={actionLoading} onClick={reject}>
              <X size={16} /> Kataa
            </button>
          )}
          {transfer.status === 'IN_TRANSIT' && !canReceive && (
            <p style={{ color: 'var(--color-text-muted)', fontSize: '0.875rem', marginTop: 10 }}>
              Badili tawi kuwa {transfer.to_branch?.name} ili kuthibitisha upokeaji. Bidhaa na stock hazibadiliki mpaka hatua hii ya mwisho.
            </p>
          )}
          {!['RECEIVED', 'REJECTED'].includes(transfer.status) && (
            <p style={{ color: 'var(--color-text-muted)', fontSize: '0.8125rem', marginTop: 12 }}>
              Kukataa au kuacha bila uthibitisho wa mwisho hakuondoi wala kuongeza bidhaa kwenye tawi lolote.
            </p>
          )}
          {transfer.status === 'RECEIVED' && (
            <p style={{ color: 'var(--color-text-muted)', fontSize: '0.875rem' }}>
              Uhamisho umethibitishwa. Stock ya tawi la kutoka imepungua, na stock ya tawi lengwa imeongezwa.
            </p>
          )}
          {transfer.status === 'REJECTED' && (
            <p style={{ color: 'var(--color-text-muted)', fontSize: '0.875rem' }}>
              Uhamisho umekataliwa. Hakuna bidhaa wala stock iliyobadilika kwenye matawi yote.
            </p>
          )}
        </div>
      </div>

      {/* Items table */}
      <div className="card">
        <h3 style={{ fontSize: '0.9rem', marginBottom: 14 }}>Bidhaa Zilizohamisishwa</h3>
        <div className="table-wrapper">
          <table>
            <thead>
              <tr>
                <th>Bidhaa</th>
                <th>Kipimo</th>
                <th>Ilitumwa</th>
                <th>Ilipokelewa</th>
                <th>Tofauti</th>
              </tr>
            </thead>
            <tbody>
              {transfer.items?.map((item: any) => {
                const diff = item.quantity_received != null
                  ? item.quantity_received - item.quantity_sent
                  : null
                const productName = item.product?.name ?? item.product_name ?? 'Bidhaa iliyofutwa'
                return (
                  <tr key={item.id}>
                    <td style={{ fontWeight: 600 }}>{productName}</td>
                    <td>{item.product?.unit}</td>
                    <td>{item.quantity_sent}</td>
                    <td>{item.quantity_received ?? '—'}</td>
                    <td>
                      {diff != null && (
                        <span style={{ color: diff < 0 ? 'var(--color-danger)' : diff > 0 ? 'var(--color-warning)' : 'var(--color-success)', fontWeight: 600 }}>
                          {diff > 0 ? '+' : ''}{diff}
                        </span>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Receive modal */}
      {receiveModal && (
        <div className="modal-overlay">
          <div className="modal">
            <div className="modal-header">
              <h2 style={{ fontSize: '1rem' }}>Thibitisha Upokelewa wa Bidhaa</h2>
            </div>
            <form onSubmit={handleSubmit(onReceiveSubmit)}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <p style={{ color: 'var(--color-text-muted)', fontSize: '0.875rem' }}>
                  Hatua hii ndiyo inayopunguza stock ya tawi la kutoka na kuongeza stock ya tawi hili. Weka kiasi halisi kilichopokelewa.
                </p>
                {transfer.items?.map((item: any, i: number) => (
                  <div key={item.id} className="form-group">
                    <label className="form-label">{item.product?.name ?? item.product_name ?? 'Bidhaa iliyofutwa'} (Ilitumwa: {item.quantity_sent})</label>
                    <input className="form-control" type="number" step="any" min={0}
                      defaultValue={item.quantity_sent}
                      {...register(`qty_${i}` as any)} />
                  </div>
                ))}
                <div className="form-group">
                  <label className="form-label">Sababu ya tofauti (ikiwa ipo)</label>
                  <input className="form-control" placeholder="Mfano: Bidhaa 2 ziliharibika safarini"
                    {...register('variance_reason')} />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setReceiveModal(false)}>Ghairi</button>
                <button type="submit" className="btn btn-primary" disabled={actionLoading}>
                  {actionLoading ? 'Inahifadhi...' : 'Thibitisha Upokelewa'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.875rem' }}>
      <span style={{ color: 'var(--color-text-muted)' }}>{label}</span>
      <span style={{ fontWeight: 600, textAlign: 'right' }}>{value}</span>
    </div>
  )
}
