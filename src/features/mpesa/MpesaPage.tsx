import { useEffect, useState } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import { supabase } from '../../lib/supabase'
import { formatTZS, formatDate, formatDateTime } from '../../lib/utils'
import { Plus, Smartphone, RefreshCw, X, TrendingUp, TrendingDown } from 'lucide-react'
import { useForm } from 'react-hook-form'
import toast from 'react-hot-toast'
import type { MpesaTransaction, TillReconciliation } from '../../lib/types'
import { ListPager, pageRows } from '../../components/ListPager'

interface TxnForm {
  direction: 'DEPOSIT' | 'WITHDRAWAL'
  amount: number
  customer_phone: string
  reference: string
}

interface ReconcileForm {
  cash_amount: number
  float_amount: number
  vouchers_amount: number
  other_amount: number
  commission: number
  notes: string
}

function localDay(value = new Date()) {
  const year = value.getFullYear()
  const month = String(value.getMonth() + 1).padStart(2, '0')
  const day = String(value.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function monthBounds(month: string) {
  const [year, monthNumber] = month.split('-').map(Number)
  const lastDay = new Date(year, monthNumber, 0).getDate()
  return {
    start: `${month}-01`,
    end: `${month}-${String(lastDay).padStart(2, '0')}`,
  }
}

export function MpesaPage() {
  const { activeBusiness, activeBranch, user } = useAuth()
  const [transactions, setTransactions] = useState<MpesaTransaction[]>([])
  const [reconciliations, setReconciliations] = useState<TillReconciliation[]>([])
  const [loading, setLoading] = useState(true)
  const [txnModal, setTxnModal] = useState(false)
  const [reconcileModal, setReconcileModal] = useState(false)
  const [activeTab, setActiveTab] = useState<'txns' | 'reconcile'>('txns')
  const [txnPage, setTxnPage] = useState(0)
  const [recPage, setRecPage] = useState(0)
  const today = localDay()
  const [month, setMonth] = useState(today.slice(0, 7))
  const [selectedDate, setSelectedDate] = useState(today)

  const txnForm = useForm<TxnForm>({ defaultValues: { direction: 'DEPOSIT', amount: 0 } })
  const recForm = useForm<ReconcileForm>({ defaultValues: { cash_amount: 0, float_amount: 0, vouchers_amount: 0, other_amount: 0, commission: 0 } })
  const bounds = monthBounds(month)
  const periodLabel = selectedDate ? formatDate(selectedDate) : `Mwezi ${month}`

  useEffect(() => {
    if (activeBusiness && activeBranch) {
      setTxnPage(0)
      setRecPage(0)
      loadData()
    }
  }, [activeBusiness?.id, activeBranch?.id, month, selectedDate])

  function changeMonth(nextMonth: string) {
    setMonth(nextMonth)
    setSelectedDate(current => (current && current.startsWith(nextMonth) ? current : ''))
  }

  async function loadData() {
    setLoading(true)
    const nextBounds = monthBounds(month)
    const startDay = selectedDate || nextBounds.start
    const endDay = selectedDate || nextBounds.end
    const start = new Date(`${startDay}T00:00:00`)
    const end = new Date(`${endDay}T23:59:59.999`)
    const [txns, recs] = await Promise.all([
      supabase.from('mpesa_transactions')
        .select('*')
        .eq('branch_id', activeBranch!.id)
        .gte('created_at', start.toISOString())
        .lte('created_at', end.toISOString())
        .order('created_at', { ascending: false })
        .limit(500),
      supabase.from('till_reconciliations')
        .select('*')
        .eq('branch_id', activeBranch!.id)
        .gte('business_date', startDay)
        .lte('business_date', endDay)
        .order('business_date', { ascending: false })
        .limit(500),
    ])
    setTransactions(txns.data ?? [])
    setReconciliations(recs.data ?? [])
    setLoading(false)
  }

  async function submitTxn(data: TxnForm) {
    const { error } = await supabase.from('mpesa_transactions').insert({
      business_id: activeBusiness!.id,
      branch_id: activeBranch!.id,
      direction: data.direction,
      amount: data.amount,
      customer_phone: data.customer_phone || null,
      reference: data.reference || null,
      handled_by: user!.id,
    })
    if (error) { toast.error('Hitilafu imetokea'); return }
    toast.success(`Muamala wa ${data.direction === 'DEPOSIT' ? 'kuweka' : 'kutoa'} umerekodiwa`)
    setTxnModal(false)
    txnForm.reset()
    loadData()
  }

  async function submitReconcile(data: ReconcileForm) {
    const existing = reconciliations.find(r => r.business_date === today)
    if (existing) {
      const { error } = await supabase.from('till_reconciliations')
        .update({ ...data, reconciled_by: user!.id })
        .eq('id', existing.id)
      if (error) { toast.error('Hitilafu imetokea'); return }
    } else {
      const { error } = await supabase.from('till_reconciliations').insert({
        business_id: activeBusiness!.id,
        branch_id: activeBranch!.id,
        reconciled_by: user!.id,
        business_date: today,
        ...data,
      })
      if (error) { toast.error('Hitilafu imetokea'); return }
    }
    toast.success('Hesabu ya siku imehifadhiwa')
    setReconcileModal(false)
    recForm.reset()
    loadData()
  }

  const periodDeposits = transactions.filter(t => t.direction === 'DEPOSIT').reduce((s, t) => s + Number(t.amount), 0)
  const periodWithdrawals = transactions.filter(t => t.direction === 'WITHDRAWAL').reduce((s, t) => s + Number(t.amount), 0)
  const periodBalance = periodDeposits - periodWithdrawals

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">M-Pesa</h1>
          <p className="page-subtitle">{activeBranch?.name} · {periodLabel}</p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn btn-secondary" onClick={() => setReconcileModal(true)}>
            <RefreshCw size={15} /> Hesabu ya Siku
          </button>
          <button className="btn btn-primary" onClick={() => setTxnModal(true)}>
            <Plus size={15} /> Ongeza Muamala
          </button>
        </div>
      </div>

      {/* Notice */}
      <div style={{
        background: '#FFF7ED', border: '1.5px solid #F59E0B', borderRadius: 'var(--radius-md)',
        padding: '10px 16px', marginBottom: 20, fontSize: '0.8125rem', color: '#92400E',
        display: 'flex', alignItems: 'center', gap: 8,
      }}>
        <Smartphone size={16} />
        Moduli hii ni kwa ajili ya kurekodi — haijaunganishwa moja kwa moja na Vodacom M-Pesa bado.
      </div>

      {/* KPI Row */}
      <div className="kpi-grid" style={{ marginBottom: 24 }}>
        <div className="kpi-card">
          <div className="kpi-icon" style={{ background: '#0A5C45' }}><TrendingDown size={18} /></div>
          <div className="kpi-label">Ziliwekwa</div>
          <div className="kpi-value">{formatTZS(periodDeposits)}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-icon" style={{ background: '#DC2626' }}><TrendingUp size={18} /></div>
          <div className="kpi-label">Ziliotolewa</div>
          <div className="kpi-value">{formatTZS(periodWithdrawals)}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-icon" style={{ background: '#2563EB' }}><Smartphone size={18} /></div>
          <div className="kpi-label">Salio</div>
          <div className="kpi-value" style={{ color: periodBalance >= 0 ? 'var(--color-success)' : 'var(--color-danger)' }}>
            {formatTZS(periodBalance)}
          </div>
        </div>
      </div>

      <div className="report-dates mpesa-filters">
        <div className="form-group" style={{ marginBottom: 0 }}>
          <label className="form-label" htmlFor="mpesa-month" style={{ marginBottom: 4 }}>Mwezi</label>
          <input
            id="mpesa-month"
            className="form-control"
            type="month"
            value={month}
            onChange={event => { if (event.target.value) changeMonth(event.target.value) }}
          />
        </div>
        <div className="form-group" style={{ marginBottom: 0 }}>
          <label className="form-label" htmlFor="mpesa-date" style={{ marginBottom: 4 }}>Tarehe</label>
          <input
            id="mpesa-date"
            className="form-control"
            type="date"
            min={bounds.start}
            max={bounds.end}
            value={selectedDate}
            onChange={event => setSelectedDate(event.target.value)}
          />
        </div>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => setSelectedDate('')}
          disabled={!selectedDate}
        >
          Siku zote za mwezi
        </button>
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: 4, marginBottom: 16 }}>
        {[{ key: 'txns', label: 'Miamala' }, { key: 'reconcile', label: 'Hesabu za Siku' }].map(tab => (
          <button key={tab.key} className={`btn ${activeTab === tab.key ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setActiveTab(tab.key as any)}>
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === 'txns' && (
        <div className="table-wrapper">
          <table>
            <thead>
              <tr>
                <th>Tarehe</th>
                <th>Aina</th>
                <th>Kiasi</th>
                <th>Simu ya Mteja</th>
                <th>Marejeo</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                [...Array(5)].map((_, i) => (
                  <tr key={i}>{[...Array(5)].map((_, j) => <td key={j}><div className="skeleton skeleton-text" /></td>)}</tr>
                ))
              ) : transactions.length === 0 ? (
                <tr>
                  <td colSpan={5}>
                    <div className="empty-state" style={{ padding: '32px 0' }}>
                      <div className="empty-state-icon"><Smartphone size={28} /></div>
                      <h3>Hakuna miamala kwa kipindi hiki</h3>
                    </div>
                  </td>
                </tr>
              ) : pageRows(transactions, txnPage).map(t => (
                <tr key={t.id}>
                  <td style={{ fontSize: '0.8125rem' }}>{formatDateTime(t.created_at)}</td>
                  <td>
                    <span className={`badge ${t.direction === 'DEPOSIT' ? 'badge-success' : 'badge-danger'}`}>
                      {t.direction === 'DEPOSIT' ? '↓ Kuweka' : '↑ Kutoa'}
                    </span>
                  </td>
                  <td style={{ fontWeight: 700, fontFamily: 'var(--font-heading)', color: t.direction === 'DEPOSIT' ? 'var(--color-success)' : 'var(--color-danger)' }}>
                    {t.direction === 'DEPOSIT' ? '+' : '-'}{formatTZS(t.amount)}
                  </td>
                  <td style={{ fontFamily: 'monospace', fontSize: '0.8125rem' }}>{t.customer_phone ?? '—'}</td>
                  <td style={{ fontFamily: 'monospace', fontSize: '0.8125rem' }}>{t.reference ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {activeTab === 'txns' && !loading && <ListPager page={txnPage} total={transactions.length} onPage={setTxnPage} />}

      {activeTab === 'reconcile' && (
        <div className="table-wrapper">
          <table>
            <thead>
              <tr>
                <th>Tarehe</th>
                <th>Taslimu</th>
                <th>Float</th>
                <th>Vocha</th>
                <th>Nyingine</th>
                <th>Jumla ya Till</th>
                <th>Kamisheni</th>
                <th>Total</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                [...Array(4)].map((_, i) => (
                  <tr key={i}>{[...Array(8)].map((_, j) => <td key={j}><div className="skeleton skeleton-text" /></td>)}</tr>
                ))
              ) : reconciliations.length === 0 ? (
                <tr>
                  <td colSpan={8}>
                    <div className="empty-state" style={{ padding: '32px 0' }}>
                      <h3>Hakuna hesabu za siku kwa kipindi hiki</h3>
                      <p>Chagua mwezi au tarehe nyingine, au bonyeza "Hesabu ya Siku" kurekodi leo</p>
                    </div>
                  </td>
                </tr>
              ) : pageRows(reconciliations, recPage).map(r => {
                const rowTotal = Number(r.cash_amount) + Number(r.float_amount) + Number(r.vouchers_amount) + Number(r.other_amount) + Number(r.commission)
                return (
                <tr key={r.id}>
                  <td style={{ fontWeight: 600 }}>{formatDate(r.business_date)}</td>
                  <td>{formatTZS(r.cash_amount)}</td>
                  <td>{formatTZS(r.float_amount)}</td>
                  <td>{formatTZS(r.vouchers_amount)}</td>
                  <td>{formatTZS(r.other_amount)}</td>
                  <td style={{ fontWeight: 700, fontFamily: 'var(--font-heading)' }}>{formatTZS(r.till_total)}</td>
                  <td style={{ color: 'var(--color-success)' }}>{formatTZS(r.commission)}</td>
                  <td style={{ fontWeight: 800, fontFamily: 'var(--font-heading)' }}>{formatTZS(rowTotal)}</td>
                </tr>
              )})}
            </tbody>
          </table>
        </div>
      )}
      {activeTab === 'reconcile' && !loading && <ListPager page={recPage} total={reconciliations.length} onPage={setRecPage} />}

      {/* Add Transaction Modal */}
      {txnModal && (
        <div className="modal-overlay">
          <div className="modal" style={{ maxWidth: 420 }}>
            <div className="modal-header">
              <h2 style={{ fontSize: '1.125rem' }}>Ongeza Muamala wa M-Pesa</h2>
              <button className="btn btn-ghost btn-icon" onClick={() => setTxnModal(false)}><X size={20} /></button>
            </div>
            <form onSubmit={txnForm.handleSubmit(submitTxn)}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div className="form-group">
                  <label className="form-label">Aina ya Muamala</label>
                  <div style={{ display: 'flex', gap: 8 }}>
                    {(['DEPOSIT', 'WITHDRAWAL'] as const).map(d => (
                      <button key={d} type="button"
                        onClick={() => txnForm.setValue('direction', d)}
                        style={{
                          flex: 1, padding: '10px', borderRadius: 'var(--radius-md)', fontWeight: 600,
                          cursor: 'pointer', border: txnForm.watch('direction') === d ? '2px solid var(--color-brand)' : '1.5px solid var(--color-border)',
                          background: txnForm.watch('direction') === d ? 'var(--color-brand-alpha)' : 'var(--color-bg)',
                          color: txnForm.watch('direction') === d ? 'var(--color-brand)' : 'var(--color-text)',
                        }}>
                        {d === 'DEPOSIT' ? '↓ Kuweka' : '↑ Kutoa'}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="form-group">
                  <label className="form-label">Kiasi (TZS) *</label>
                  <input className="form-control" type="number" min={1} step="any"
                    {...txnForm.register('amount', { required: true, valueAsNumber: true, min: 1 })} />
                </div>
                <div className="form-group">
                  <label className="form-label">Namba ya Simu ya Mteja</label>
                  <input className="form-control" placeholder="+255 7XX XXX XXX" {...txnForm.register('customer_phone')} />
                </div>
                <div className="form-group">
                  <label className="form-label">Nambari ya Marejeo</label>
                  <input className="form-control" placeholder="Mfano: FGH7890XYZ" {...txnForm.register('reference')} />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setTxnModal(false)}>Ghairi</button>
                <button type="submit" className="btn btn-primary" disabled={txnForm.formState.isSubmitting}>
                  {txnForm.formState.isSubmitting ? 'Inahifadhi...' : 'Hifadhi Muamala'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reconcile Modal */}
      {reconcileModal && (
        <div className="modal-overlay">
          <div className="modal" style={{ maxWidth: 440 }}>
            <div className="modal-header">
              <h2 style={{ fontSize: '1.125rem' }}>Hesabu ya Siku — {formatDate(today)}</h2>
              <button className="btn btn-ghost btn-icon" onClick={() => setReconcileModal(false)}><X size={20} /></button>
            </div>
            <form onSubmit={recForm.handleSubmit(submitReconcile)}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                {[
                  { name: 'cash_amount', label: 'Taslimu (TZS)' },
                  { name: 'float_amount', label: 'Float (TZS)' },
                  { name: 'vouchers_amount', label: 'Vocha (TZS)' },
                  { name: 'other_amount', label: 'Nyingine (TZS)' },
                  { name: 'commission', label: 'Kamisheni (TZS)' },
                ].map(f => (
                  <div className="form-group" key={f.name}>
                    <label className="form-label">{f.label}</label>
                    <input className="form-control" type="number" min={0} step="any"
                      {...recForm.register(f.name as any, { valueAsNumber: true })} />
                  </div>
                ))}
                <div className="form-group">
                  <label className="form-label">Maelezo (hiari)</label>
                  <textarea className="form-control" rows={2} {...recForm.register('notes')} />
                </div>
                <div style={{ background: 'var(--color-bg)', borderRadius: 8, padding: 12, fontSize: '0.875rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
                    <span>Jumla ya Till:</span>
                    <span style={{ color: 'var(--color-brand)' }}>
                      {formatTZS(
                        (recForm.watch('cash_amount') || 0) +
                        (recForm.watch('float_amount') || 0) +
                        (recForm.watch('vouchers_amount') || 0) +
                        (recForm.watch('other_amount') || 0)
                      )}
                    </span>
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setReconcileModal(false)}>Ghairi</button>
                <button type="submit" className="btn btn-primary" disabled={recForm.formState.isSubmitting}>
                  {recForm.formState.isSubmitting ? 'Inahifadhi...' : 'Hifadhi Hesabu'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
