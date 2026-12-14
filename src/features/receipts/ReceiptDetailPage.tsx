import { useEffect, useRef, useState } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import { supabase } from '../../lib/supabase'
import { formatTZS, formatDateTime, PAYMENT_METHOD_LABELS } from '../../lib/utils'
import { Printer, ArrowLeft, XCircle } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import toast from 'react-hot-toast'

export function ReceiptDetailPage() {
  const { id } = useParams<{ id: string }>()
  const { activeBusiness } = useAuth()
  const navigate = useNavigate()
  const [receipt, setReceipt] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [voidModal, setVoidModal] = useState(false)
  const [voidReason, setVoidReason] = useState('')
  const [voiding, setVoiding] = useState(false)
  const printRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (id) loadReceipt()
  }, [id])

  async function loadReceipt() {
    setLoading(true)
    const { data, error } = await supabase
      .from('receipts')
      .select(`*, 
        branch:branches(name, location),
        customer:customers(name, phone),
        items:receipt_items(*)
      `)
      .eq('id', id!)
      .single()

    if (error) { toast.error('Risiti haikupatikana'); navigate('/risiti'); return }
    setReceipt(data)
    setLoading(false)
  }

  async function voidReceipt() {
    if (!voidReason.trim()) { toast.error('Sababu ya kufuta inahitajika'); return }
    setVoiding(true)
    // Use the fn_void_receipt RPC — it reverses inventory, updates customer debt,
    // and writes the audit log atomically in a single server-side transaction.
    const { error } = await supabase.rpc('fn_void_receipt', {
      p_receipt_id: id!,
      p_reason: voidReason,
    })

    if (error) {
      toast.error(error.message ?? 'Hitilafu ya kufuta risiti')
    } else {
      toast.success('Risiti imefutwa')
      setVoidModal(false)
      loadReceipt()
    }
    setVoiding(false)
  }

  function printReceipt() {
    window.print()
  }

  const verifyUrl = receipt ? `${window.location.origin}/r/${receipt.verify_token}` : ''

  if (loading) {
    return (
      <div>
        <div style={{ height: 200, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div className="skeleton" style={{ width: 300, height: 40, borderRadius: 8 }} />
        </div>
      </div>
    )
  }

  if (!receipt) return null

  return (
    <div>
      {/* Top bar — no-print */}
      <div className="page-header no-print">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <Link to="/risiti" className="btn btn-ghost btn-icon"><ArrowLeft size={20} /></Link>
          <div>
            <h1 className="page-title">Risiti #{receipt.receipt_number}</h1>
            <p className="page-subtitle">{formatDateTime(receipt.created_at)}</p>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn btn-secondary" onClick={printReceipt}>
            <Printer size={16} /> Chapisha
          </button>
          {receipt.status === 'COMPLETED' && (
            <button className="btn btn-secondary" onClick={() => setVoidModal(true)}
              style={{ color: 'var(--color-danger)', borderColor: 'var(--color-danger)' }}>
              <XCircle size={16} /> Futa Risiti
            </button>
          )}
        </div>
      </div>

      {/* Receipt Card */}
      <div ref={printRef} style={{
        maxWidth: 480, margin: '0 auto', background: 'var(--color-surface)',
        border: '1.5px solid var(--color-border)', borderRadius: 'var(--radius-lg)', padding: 28,
      }}>
        {/* Status Banner */}
        {receipt.status === 'VOIDED' && (
          <div style={{
            background: 'var(--color-danger)', color: '#fff', textAlign: 'center',
            padding: '8px 16px', borderRadius: 8, marginBottom: 20, fontWeight: 700,
            letterSpacing: 2, fontSize: '0.875rem',
          }}>
            ✕ RISITI ILIYOFUTWA ✕
          </div>
        )}

        {/* Business Header */}
        <div style={{ textAlign: 'center', marginBottom: 20 }}>
          <div style={{ fontFamily: 'var(--font-heading)', fontSize: '1.25rem', fontWeight: 800, color: 'var(--color-brand)' }}>
            {activeBusiness?.name}
          </div>
          <div style={{ fontSize: '0.8125rem', color: 'var(--color-text-muted)', marginTop: 4 }}>
            {receipt.branch?.name}{receipt.branch?.location ? ` · ${receipt.branch.location}` : ''}
          </div>
        </div>

        {/* Divider */}
        <div style={{ borderTop: '2px dashed var(--color-border)', margin: '16px 0' }} />

        {/* Receipt Meta */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4, fontSize: '0.8125rem', marginBottom: 16 }}>
          <span style={{ color: 'var(--color-text-muted)' }}>Muuzaji:</span>
          <span style={{ fontWeight: 700, textAlign: 'right' }}>{receipt.seller_name || 'Muuzaji'}</span>
          <span style={{ color: 'var(--color-text-muted)' }}>Nambari:</span>
          <span style={{ fontWeight: 600, textAlign: 'right', fontFamily: 'monospace' }}>{receipt.receipt_number}</span>
          <span style={{ color: 'var(--color-text-muted)' }}>Tarehe:</span>
          <span style={{ textAlign: 'right' }}>{formatDateTime(receipt.created_at)}</span>
          {receipt.customer && (
            <>
              <span style={{ color: 'var(--color-text-muted)' }}>Mteja:</span>
              <span style={{ textAlign: 'right' }}>{receipt.customer.name}</span>
            </>
          )}
          <span style={{ color: 'var(--color-text-muted)' }}>Njia ya Malipo:</span>
          <span style={{ textAlign: 'right' }}>{PAYMENT_METHOD_LABELS[receipt.payment_method]}</span>
          {receipt.mpesa_reference && (
            <>
              <span style={{ color: 'var(--color-text-muted)' }}>Ref M-Pesa:</span>
              <span style={{ textAlign: 'right', fontFamily: 'monospace' }}>{receipt.mpesa_reference}</span>
            </>
          )}
        </div>

        <div style={{ borderTop: '2px dashed var(--color-border)', margin: '16px 0' }} />

        {/* Items */}
        <div style={{ marginBottom: 16 }}>
          {receipt.items?.map((item: any, i: number) => (
            <div key={item.id} style={{
              display: 'flex', justifyContent: 'space-between', alignItems: 'center',
              padding: '8px 0', borderBottom: i < receipt.items.length - 1 ? '1px solid var(--color-border)' : 'none',
            }}>
              <div>
                <div style={{ fontWeight: 600, fontSize: '0.875rem' }}>{item.product_name}</div>
                <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
                  Idadi: {item.quantity} · {formatTZS(item.unit_price)}
                </div>
              </div>
              <div style={{ fontWeight: 700, fontFamily: 'var(--font-heading)', fontSize: '0.9rem' }}>
                {formatTZS(item.line_total)}
              </div>
            </div>
          ))}
        </div>

        <div style={{ borderTop: '2px dashed var(--color-border)', margin: '16px 0' }} />

        {/* Totals */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: '0.875rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span style={{ color: 'var(--color-text-muted)' }}>Jumla ndogo</span>
            <span>{formatTZS(receipt.subtotal)}</span>
          </div>
          {receipt.discount > 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--color-success)' }}>
              <span>Punguzo</span>
              <span>- {formatTZS(receipt.discount)}</span>
            </div>
          )}
          <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, fontSize: '1.1rem', fontFamily: 'var(--font-heading)', paddingTop: 8, borderTop: '1px solid var(--color-border)' }}>
            <span>JUMLA</span>
            <span style={{ color: 'var(--color-brand)' }}>{formatTZS(receipt.total)}</span>
          </div>

          {/* Mixed payment breakdown */}
          {receipt.payment_method === 'MCHANGANYIKO' && (
            <div style={{ background: 'var(--color-bg)', borderRadius: 8, padding: 10, marginTop: 4, fontSize: '0.8125rem' }}>
              {receipt.cash_amount > 0 && <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Taslimu</span><span>{formatTZS(receipt.cash_amount)}</span></div>}
              {receipt.mpesa_amount > 0 && <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>M-Pesa</span><span>{formatTZS(receipt.mpesa_amount)}</span></div>}
              {receipt.deni_amount > 0 && <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Deni</span><span>{formatTZS(receipt.deni_amount)}</span></div>}
            </div>
          )}
        </div>

        {/* Void info */}
        {receipt.status === 'VOIDED' && (
          <div style={{ marginTop: 16, background: '#fee2e2', borderRadius: 8, padding: 10, fontSize: '0.8125rem' }}>
            <strong>Sababu ya kufuta:</strong> {receipt.voided_reason}
            <br />
            <span style={{ color: 'var(--color-text-muted)' }}>Imefutwa: {formatDateTime(receipt.voided_at)}</span>
          </div>
        )}

        {/* QR Code */}
        <div style={{ textAlign: 'center', marginTop: 20 }}>
          <QRCodeSVG value={verifyUrl} size={96} />
          <div style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)', marginTop: 6 }}>
            Skeni QR kuthibitisha risiti hii
          </div>
          <div style={{ fontSize: '0.7rem', fontFamily: 'monospace', color: 'var(--color-brand)', marginTop: 2 }}>
            {verifyUrl}
          </div>
        </div>

        <div style={{ textAlign: 'center', marginTop: 16, fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
          Asante kwa biashara yako! — UZA KIDIGITALI
        </div>
      </div>

      {/* Void Modal */}
      {voidModal && (
        <div className="modal-overlay">
          <div className="modal" style={{ maxWidth: 420 }}>
            <div className="modal-header">
              <h2 style={{ fontSize: '1.125rem', color: 'var(--color-danger)' }}>Futa Risiti</h2>
              <button className="btn btn-ghost btn-icon" onClick={() => setVoidModal(false)}>✕</button>
            </div>
            <div className="modal-body">
              <p style={{ fontSize: '0.875rem', marginBottom: 16, color: 'var(--color-text-muted)' }}>
                Risiti haifutiwi — itabaki kwenye mfumo kama "Iliyofutwa". Toa sababu ya kufuta:
              </p>
              <textarea className="form-control" rows={3} placeholder="Sababu ya kufuta..."
                value={voidReason} onChange={e => setVoidReason(e.target.value)}
                style={{ resize: 'none' }} />
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary" onClick={() => setVoidModal(false)}>Ghairi</button>
              <button className="btn btn-primary" style={{ background: 'var(--color-danger)', borderColor: 'var(--color-danger)' }}
                onClick={voidReceipt} disabled={voiding}>
                {voiding ? 'Inafuta...' : 'Thibitisha Kufuta'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
