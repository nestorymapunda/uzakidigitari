import { useEffect, useState } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import { supabase } from '../../lib/supabase'
import { formatTZS, formatDate } from '../../lib/utils'
import { Plus, Wallet, X } from 'lucide-react'
import { useForm } from 'react-hook-form'
import toast from 'react-hot-toast'
import type { Expense } from '../../lib/types'
import { ListPager, pageRows } from '../../components/ListPager'

const CATEGORIES = [
  'Pango', 'Umeme', 'Maji', 'Usafiri', 'Mishahara', 'Ununuzi wa Bidhaa',
  'Matengenezo', 'Matangazo', 'Chakula', 'Simu', 'Nyingine',
]

interface ExpenseForm {
  category: string
  description: string
  amount: number
  payment_method: 'CASH' | 'MPESA' | 'BENKI'
  expense_date: string
}

export function ExpensesPage() {
  const { activeBusiness, activeBranch, user } = useAuth()
  const [expenses, setExpenses] = useState<Expense[]>([])
  const [loading, setLoading] = useState(true)
  const [page, setPage] = useState(0)
  const [modalOpen, setModalOpen] = useState(false)
  const [monthProfit, setMonthProfit] = useState(0)
  const [dateFrom, setDateFrom] = useState(() => {
    const d = new Date(); d.setDate(1)
    return d.toISOString().split('T')[0]
  })
  const [dateTo, setDateTo] = useState(new Date().toISOString().split('T')[0])

  const { register, handleSubmit, reset, watch, formState: { errors, isSubmitting } } = useForm<ExpenseForm>({
    defaultValues: {
      payment_method: 'CASH',
      expense_date: new Date().toISOString().split('T')[0],
    }
  })
  const expenseDate = watch('expense_date')

  useEffect(() => {
    if (activeBusiness && activeBranch) {
      setPage(0)
      loadExpenses()
    }
  }, [activeBusiness?.id, activeBranch?.id, dateFrom, dateTo])

  useEffect(() => {
    if (activeBranch) void loadMonthProfit(expenseDate || new Date().toISOString().split('T')[0])
  }, [activeBranch?.id, expenseDate, modalOpen])

  async function loadExpenses() {
    setLoading(true)
    const { data } = await supabase
      .from('expenses')
      .select('*')
      .eq('branch_id', activeBranch!.id)
      .gte('expense_date', dateFrom)
      .lte('expense_date', dateTo)
      .order('expense_date', { ascending: false })
    setExpenses(data ?? [])
    setLoading(false)
  }

  async function loadMonthProfit(day: string) {
    if (!activeBranch) return
    const { data, error } = await supabase.rpc('fn_month_profit', {
      p_branch_id: activeBranch.id,
      p_month: day.slice(0, 7),
    })
    if (error) {
      toast.error(error.message)
      return
    }
    setMonthProfit(Number(data ?? 0))
  }

  async function onSubmit(data: ExpenseForm) {
    try {
      const month = (data.expense_date || new Date().toISOString().split('T')[0]).slice(0, 7)
      const { data: profitLeft, error: profitError } = await supabase.rpc('fn_month_profit', {
        p_branch_id: activeBranch!.id,
        p_month: month,
      })
      if (profitError) throw profitError
      const remainingProfit = Number(profitLeft ?? 0)
      setMonthProfit(remainingProfit)
      if (Number(data.amount) > remainingProfit) {
        toast.error(`Kiasi kinazidi faida ya mwezi. Faida iliyobaki: ${formatTZS(Math.max(0, remainingProfit))}`)
        return
      }
      const { data: walletBalance, error: walletError } = await supabase.rpc('fn_wallet_balance', { p_branch_id: activeBranch!.id })
      if (walletError) throw walletError
      if (Number(data.amount) > Number(walletBalance ?? 0)) {
        toast.error(`Salio la wallet halitoshi. Linalopatikana: ${formatTZS(Math.max(0, Number(walletBalance ?? 0)))}`)
        return
      }
      const { error } = await supabase.from('expenses').insert({
        ...data,
        business_id: activeBusiness!.id,
        branch_id: activeBranch!.id,
        recorded_by: user!.id,
      })
      if (error) throw error
      toast.success('Matumizi yamerekodiwa')
      setModalOpen(false)
      reset()
      loadExpenses()
      void loadMonthProfit(data.expense_date || new Date().toISOString().split('T')[0])
    } catch (err: any) {
      toast.error(err.message ?? 'Hitilafu imetokea')
    }
  }

  const total = expenses.reduce((s, e) => s + Number(e.amount), 0)
  const byCategory = expenses.reduce((acc: Record<string, number>, e) => {
    acc[e.category] = (acc[e.category] ?? 0) + Number(e.amount)
    return acc
  }, {})

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Matumizi</h1>
          <p className="page-subtitle">{formatDate(dateFrom)} — {formatDate(dateTo)} · Jumla: {formatTZS(total)} · Faida ya mwezi iliyobaki: {formatTZS(Math.max(0, monthProfit))} · Matumizi yanapunguza faida ya mwezi, salio la wallet, na pesa za mauzo</p>
        </div>
        <button className="btn btn-primary" onClick={() => setModalOpen(true)}><Plus size={16} /> Rekodi Matumizi</button>
      </div>

      {/* Date Range Filter */}
      <div style={{ display: 'flex', gap: 10, marginBottom: 20, flexWrap: 'wrap', alignItems: 'center' }}>
        <div className="form-group" style={{ marginBottom: 0 }}>
          <label className="form-label" style={{ marginBottom: 4 }}>Kuanzia</label>
          <input className="form-control" type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)} />
        </div>
        <div className="form-group" style={{ marginBottom: 0 }}>
          <label className="form-label" style={{ marginBottom: 4 }}>Hadi</label>
          <input className="form-control" type="date" value={dateTo} onChange={e => setDateTo(e.target.value)} />
        </div>
      </div>

      <div className="expenses-layout" style={{ display: 'grid', gridTemplateColumns: '1fr 300px', gap: 20 }}>
        {/* Expenses List */}
        <div>
        <div className="table-wrapper">
          <table>
            <thead>
              <tr>
                <th>Tarehe</th>
                <th>Kategoria</th>
                <th>Maelezo</th>
                <th>Njia ya Malipo</th>
                <th>Kiasi</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                [...Array(5)].map((_, i) => (
                  <tr key={i}>{[...Array(5)].map((_, j) => <td key={j}><div className="skeleton skeleton-text" /></td>)}</tr>
                ))
              ) : expenses.length === 0 ? (
                <tr>
                  <td colSpan={5}>
                    <div className="empty-state" style={{ padding: '40px 0' }}>
                      <div className="empty-state-icon"><Wallet size={28} /></div>
                      <h3>Hakuna matumizi kipindi hiki</h3>
                    </div>
                  </td>
                </tr>
              ) : pageRows(expenses, page).map(e => (
                <tr key={e.id}>
                  <td style={{ fontSize: '0.8125rem' }}>{formatDate(e.expense_date)}</td>
                  <td><span className="badge badge-info">{e.category}</span></td>
                  <td style={{ fontSize: '0.8125rem', color: 'var(--color-text-muted)' }}>{e.description ?? '—'}</td>
                  <td style={{ fontSize: '0.8125rem' }}>
                    {e.payment_method === 'CASH' ? 'Taslimu' : e.payment_method === 'MPESA' ? 'M-Pesa' : 'Benki'}
                  </td>
                  <td style={{ fontWeight: 700, fontFamily: 'var(--font-heading)', color: 'var(--color-danger)' }}>
                    {formatTZS(e.amount)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!loading && <ListPager page={page} total={expenses.length} onPage={setPage} />}
        </div>

        {/* Summary by Category */}
        <div className="card">
          <h3 style={{ fontSize: '0.9rem', marginBottom: 12 }}>Muhtasari kwa Kategoria</h3>
          {Object.entries(byCategory)
            .sort((a, b) => b[1] - a[1])
            .map(([cat, amt]) => (
              <div key={cat} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid var(--color-border)', fontSize: '0.8125rem' }}>
                <span>{cat}</span>
                <span style={{ fontWeight: 700, fontFamily: 'var(--font-heading)' }}>{formatTZS(amt)}</span>
              </div>
            ))}
          {Object.keys(byCategory).length === 0 && (
            <p style={{ color: 'var(--color-text-muted)', fontSize: '0.875rem' }}>Hakuna data</p>
          )}
          {Object.keys(byCategory).length > 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 0', fontWeight: 800, fontFamily: 'var(--font-heading)', borderTop: '2px solid var(--color-border)', marginTop: 4 }}>
              <span>JUMLA</span>
              <span style={{ color: 'var(--color-danger)' }}>{formatTZS(total)}</span>
            </div>
          )}
        </div>
      </div>

      {/* Add Modal */}
      {modalOpen && (
        <div className="modal-overlay">
          <div className="modal" style={{ maxWidth: 420 }}>
            <div className="modal-header">
              <h2 style={{ fontSize: '1.125rem' }}>Rekodi Matumizi</h2>
              <button className="btn btn-ghost btn-icon" onClick={() => setModalOpen(false)}><X size={20} /></button>
            </div>
            <form onSubmit={handleSubmit(onSubmit)}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div className="form-group">
                  <label className="form-label">Kategoria *</label>
                  <select className="form-control" {...register('category', { required: 'Inahitajika' })}>
                    <option value="">-- Chagua --</option>
                    {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                  {errors.category && <span className="form-error">{errors.category.message}</span>}
                </div>
                <div className="form-group">
                  <label className="form-label">Maelezo</label>
                  <input className="form-control" placeholder="Maelezo mafupi..." {...register('description')} />
                </div>
                <div className="grid-2">
                  <div className="form-group">
                    <label className="form-label">Kiasi (TZS) *</label>
                    <input className="form-control" type="number" min={1} step="any"
                      {...register('amount', { required: 'Inahitajika', valueAsNumber: true, min: 1 })} />
                    {errors.amount && <span className="form-error">{errors.amount.message}</span>}
                  </div>
                  <div className="form-group">
                    <label className="form-label">Njia ya Malipo</label>
                    <select className="form-control" {...register('payment_method')}>
                      <option value="CASH">Taslimu</option>
                      <option value="MPESA">M-Pesa</option>
                      <option value="BENKI">Benki</option>
                    </select>
                  </div>
                </div>
                <div className="form-group">
                  <label className="form-label">Tarehe</label>
                  <input className="form-control" type="date" {...register('expense_date')} />
                </div>
                <p className="text-sm text-muted">Faida ya mwezi iliyobaki: <strong>{formatTZS(Math.max(0, monthProfit))}</strong>. Matumizi hayawezi kuzidi kiasi hiki.</p>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>Ghairi</button>
                <button type="submit" className="btn btn-primary" disabled={isSubmitting}>
                  {isSubmitting ? 'Inahifadhi...' : 'Hifadhi Matumizi'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
