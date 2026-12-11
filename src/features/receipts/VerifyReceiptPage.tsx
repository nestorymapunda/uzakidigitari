import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { formatTZS, formatDateTime, PAYMENT_METHOD_LABELS } from '../../lib/utils'
import { ShieldCheck, ShieldX, Loader } from 'lucide-react'

export function VerifyReceiptPage() {
  const { token } = useParams<{ token: string }>()
  const [receipt, setReceipt] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [found, setFound] = useState(false)

  useEffect(() => {
    if (token) verifyReceipt()
  }, [token])

  async function verifyReceipt() {
    // Use the secure fn_verify_receipt RPC — never query the receipts table directly
    // from a public page (that would expose internal fields via client-side queries).
    const { data, error } = await supabase
      .rpc('fn_verify_receipt', { p_token: token! })

    if (error || !data) {
      setFound(false)
    } else {
      setReceipt(data)
      setFound(true)
    }
    setLoading(false)
  }

  if (loading) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--color-bg)' }}>
        <div style={{ textAlign: 'center' }}>
          <Loader size={32} style={{ animation: 'spin 1s linear infinite', color: 'var(--color-brand)' }} />
          <p style={{ marginTop: 12, color: 'var(--color-text-muted)' }}>Inathibitisha risiti...</p>
        </div>
      </div>
    )
  }

  return (
    <div style={{ minHeight: '100vh', background: 'var(--color-bg)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
      <div style={{ maxWidth: 460, width: '100%' }}>
        {/* Header */}
        <div style={{ textAlign: 'center', marginBottom: 28 }}>
          <div style={{ fontFamily: 'var(--font-heading)', fontSize: '1.5rem', fontWeight: 800, color: 'var(--color-brand)', marginBottom: 4 }}>
            UZA KIDIGITALI
          </div>
          <p style={{ color: 'var(--color-text-muted)', fontSize: '0.875rem' }}>Uthibitisho wa Risiti ya Kidijitali</p>
        </div>

        <div style={{
          background: 'var(--color-surface)', border: '1.5px solid var(--color-border)',
          borderRadius: 'var(--radius-lg)', padding: 28,
        }}>
          {!found ? (
            <div style={{ textAlign: 'center', padding: '20px 0' }}>
              <ShieldX size={48} style={{ color: 'var(--color-danger)', marginBottom: 12 }} />
              <h2 style={{ fontFamily: 'var(--font-heading)', marginBottom: 8 }}>Risiti Haikupatikana</h2>
              <p style={{ color: 'var(--color-text-muted)', fontSize: '0.875rem' }}>
                Risiti hii haipo katika mfumo wetu au nambari ya uthibitisho si sahihi.
                Wasiliana na muuzaji kwa usaidizi.
              </p>
            </div>
          ) : (
            <>
              {/* Validity Banner */}
              <div style={{
                background: receipt.status === 'COMPLETED' ? 'var(--color-success)' : 'var(--color-danger)',
                color: '#fff', borderRadius: 10, padding: '12px 16px', display: 'flex',
                alignItems: 'center', gap: 10, marginBottom: 20,
              }}>
                {receipt.status === 'COMPLETED'
                  ? <ShieldCheck size={22} />
                  : <ShieldX size={22} />
                }
                <div>
                  <div style={{ fontWeight: 700 }}>
                    {receipt.status === 'COMPLETED' ? 'Risiti Halisi' : 'Risiti Iliyofutwa'}
                  </div>
                  <div style={{ fontSize: '0.8125rem', opacity: 0.85 }}>
                    {receipt.status === 'COMPLETED'
                      ? 'Risiti hii imethibitishwa na mfumo wa UZA KIDIGITALI'
                      : 'Risiti hii imefutwa — haijakubalika kama uthibitisho wa malipo'}
                  </div>
                </div>
              </div>

              {/* Business Info */}
              <div style={{ textAlign: 'center', marginBottom: 16 }}>
                <div style={{ fontFamily: 'var(--font-heading)', fontSize: '1.125rem', fontWeight: 700 }}>
                  {receipt.business_name}
                </div>
                <div style={{ fontSize: '0.8125rem', color: 'var(--color-text-muted)' }}>
                  {receipt.branch_name}
                </div>
              </div>

              <div style={{ borderTop: '2px dashed var(--color-border)', margin: '16px 0' }} />

              {/* Details */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, fontSize: '0.8125rem', marginBottom: 16 }}>
                <span style={{ color: 'var(--color-text-muted)' }}>Nambari:</span>
                <span style={{ fontWeight: 600, textAlign: 'right', fontFamily: 'monospace' }}>{receipt.receipt_number}</span>
                <span style={{ color: 'var(--color-text-muted)' }}>Tarehe:</span>
                <span style={{ textAlign: 'right' }}>{formatDateTime(receipt.created_at)}</span>
                <span style={{ color: 'var(--color-text-muted)' }}>Malipo:</span>
                <span style={{ textAlign: 'right' }}>{PAYMENT_METHOD_LABELS[receipt.payment_method]}</span>
              </div>

              <div style={{ borderTop: '2px dashed var(--color-border)', margin: '16px 0' }} />

              {/* Items */}
              <div style={{ marginBottom: 16 }}>
                {receipt.items?.map((item: any, i: number) => (
                  <div key={i} style={{ display: 'flex', justifyContent: 'space-between', padding: '7px 0', borderBottom: i < receipt.items.length - 1 ? '1px solid var(--color-border)' : 'none', fontSize: '0.8125rem' }}>
                    <div>
                      <div style={{ fontWeight: 600 }}>{item.product_name}</div>
                      <div style={{ color: 'var(--color-text-muted)' }}>Idadi: {item.quantity} · {formatTZS(item.unit_price)}</div>
                    </div>
                    <div style={{ fontWeight: 700, fontFamily: 'var(--font-heading)' }}>{formatTZS(item.line_total)}</div>
                  </div>
                ))}
              </div>

              <div style={{ borderTop: '2px dashed var(--color-border)', margin: '16px 0' }} />

              <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, fontSize: '1.1rem', fontFamily: 'var(--font-heading)' }}>
                <span>JUMLA</span>
                <span style={{ color: 'var(--color-brand)' }}>{formatTZS(receipt.total)}</span>
              </div>

              <div style={{ textAlign: 'center', marginTop: 20, fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
                Imethibitishwa na UZA KIDIGITALI · {new Date().toLocaleDateString('sw-TZ')}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
