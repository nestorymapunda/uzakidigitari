import { useState } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import { supabase } from '../../lib/supabase'
import { formatTZS, formatDate } from '../../lib/utils'
import {
  BarChart2, Printer, TrendingUp, BarChart3,
  Wallet, Package, Users, Truck, CreditCard, Smartphone, UserCheck,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

const REPORT_TYPES: { key: string; label: string; icon: LucideIcon; color: string }[] = [
  { key: 'mauzo_ya_siku', label: 'Ripoti ya Mauzo ya Siku', icon: TrendingUp, color: '#0A5C45' },
  { key: 'mauzo_ya_wiki', label: 'Ripoti ya Mauzo ya Wiki', icon: BarChart3, color: '#2563EB' },
  { key: 'faida_hasara', label: 'Faida na Hasara', icon: Wallet, color: '#059669' },
  { key: 'inventory', label: 'Hali ya Stock', icon: Package, color: '#0F766E' },
  { key: 'wateja_madeni', label: 'Madeni ya Wateja', icon: Users, color: '#DB2777' },
  { key: 'wauzaji_madeni', label: 'Tunalodaiwa Wauzaji', icon: Truck, color: '#D97706' },
  { key: 'matumizi', label: 'Ripoti ya Matumizi', icon: CreditCard, color: '#DC2626' },
  { key: 'mpesa', label: 'Muhtasari wa M-Pesa', icon: Smartphone, color: '#0891B2' },
  { key: 'wafanyakazi', label: 'Mauzo kwa Mfanyakazi', icon: UserCheck, color: '#65A30D' },
]

interface ReportData {
  rows: any[]
  columns: string[]
  title: string
  summary?: string
}

export function ReportsPage() {
  const { activeBusiness, activeBranch } = useAuth()
  const [selectedReport, setSelectedReport] = useState<string | null>(null)
  const [dateFrom, setDateFrom] = useState(() => {
    const d = new Date(); d.setDate(1)
    return d.toISOString().split('T')[0]
  })
  const [dateTo, setDateTo] = useState(new Date().toISOString().split('T')[0])
  const [reportData, setReportData] = useState<ReportData | null>(null)
  const [loading, setLoading] = useState(false)

  async function runReport(reportKey: string) {
    if (!activeBusiness || !activeBranch) return
    setLoading(true)
    setSelectedReport(reportKey)
    setReportData(null)

    try {
      let data: ReportData = { rows: [], columns: [], title: '', summary: '' }

      if (reportKey === 'mauzo_ya_siku' || reportKey === 'mauzo_ya_wiki') {
        const { data: receipts } = await supabase
          .from('receipts')
          .select('receipt_number, total, payment_method, created_at, status')
          .eq('branch_id', activeBranch.id)
          .eq('status', 'COMPLETED')
          .gte('created_at', dateFrom + 'T00:00:00')
          .lte('created_at', dateTo + 'T23:59:59')
          .order('created_at', { ascending: false })

        const total = (receipts ?? []).reduce((s, r) => s + Number(r.total), 0)
        data = {
          title: reportKey === 'mauzo_ya_siku' ? 'Ripoti ya Mauzo' : 'Ripoti ya Mauzo ya Wiki',
          summary: `Jumla ya mauzo: ${formatTZS(total)} | Risiti: ${receipts?.length ?? 0}`,
          columns: ['Nambari ya Risiti', 'Tarehe', 'Njia ya Malipo', 'Jumla'],
          rows: (receipts ?? []).map(r => ({
            'Nambari ya Risiti': r.receipt_number,
            'Tarehe': formatDate(r.created_at),
            'Njia ya Malipo': r.payment_method,
            'Jumla': formatTZS(r.total),
          })),
        }
      }

      else if (reportKey === 'faida_hasara') {
        const { data: receipts } = await supabase
          .from('receipts')
          .select('id, total, subtotal, discount')
          .eq('branch_id', activeBranch.id)
          .eq('status', 'COMPLETED')
          .gte('created_at', dateFrom + 'T00:00:00')
          .lte('created_at', dateTo + 'T23:59:59')

        const { data: expenses } = await supabase
          .from('expenses')
          .select('amount, category')
          .eq('branch_id', activeBranch.id)
          .gte('expense_date', dateFrom)
          .lte('expense_date', dateTo)

        const totalSales = (receipts ?? []).reduce((s, r) => s + Number(r.total), 0)
        const totalExpenses = (expenses ?? []).reduce((s, e) => s + Number(e.amount), 0)
        const profit = totalSales - totalExpenses

        data = {
          title: 'Ripoti ya Faida na Hasara',
          summary: `Faida halisi: ${formatTZS(profit)}`,
          columns: ['Kipengele', 'Kiasi'],
          rows: [
            { 'Kipengele': 'Mapato ya Mauzo', 'Kiasi': formatTZS(totalSales) },
            { 'Kipengele': 'Matumizi yote', 'Kiasi': formatTZS(totalExpenses) },
            { 'Kipengele': 'FAIDA HALISI', 'Kiasi': formatTZS(profit) },
          ],
        }
      }

      else if (reportKey === 'inventory') {
        const { data: inv } = await supabase
          .from('inventory')
          .select('quantity_on_hand, products(name, unit, cost_price, sale_price, reorder_level)')
          .eq('branch_id', activeBranch.id)
          .order('quantity_on_hand', { ascending: true })

        const totalValue = (inv ?? []).reduce((s: number, i: any) => s + i.quantity_on_hand * (i.products?.cost_price ?? 0), 0)
        data = {
          title: 'Hali ya Stock',
          summary: `Thamani ya stock: ${formatTZS(totalValue)}`,
          columns: ['Bidhaa', 'Kipimo', 'Kiasi', 'Kiwango cha Chini', 'Hali', 'Thamani'],
          rows: (inv ?? []).map((i: any) => {
            const qty = i.quantity_on_hand
            const reorder = i.products?.reorder_level ?? 0
            const status = qty <= 0 ? 'Imeisha' : reorder > 0 && qty <= reorder ? 'Karibu Kuisha' : 'Ipo Vizuri'
            return {
              'Bidhaa': i.products?.name ?? '—',
              'Kipimo': i.products?.unit ?? '—',
              'Kiasi': qty,
              'Kiwango cha Chini': reorder,
              'Hali': status,
              'Thamani': formatTZS(qty * (i.products?.cost_price ?? 0)),
            }
          }),
        }
      }

      else if (reportKey === 'wateja_madeni') {
        const { data: custs } = await supabase
          .from('customers')
          .select('name, phone, outstanding_debt, last_purchase_at')
          .eq('business_id', activeBusiness.id)
          .gt('outstanding_debt', 0)
          .order('outstanding_debt', { ascending: false })

        const total = (custs ?? []).reduce((s, c) => s + Number(c.outstanding_debt), 0)
        data = {
          title: 'Madeni ya Wateja',
          summary: `Jumla ya madeni: ${formatTZS(total)}`,
          columns: ['Mteja', 'Simu', 'Deni', 'Manunuzi ya Mwisho'],
          rows: (custs ?? []).map(c => ({
            'Mteja': c.name,
            'Simu': c.phone ?? '—',
            'Deni': formatTZS(c.outstanding_debt),
            'Manunuzi ya Mwisho': c.last_purchase_at ? formatDate(c.last_purchase_at) : '—',
          })),
        }
      }

      else if (reportKey === 'wauzaji_madeni') {
        const { data: sups } = await supabase
          .from('suppliers')
          .select('name, phone, amount_owed')
          .eq('business_id', activeBusiness.id)
          .gt('amount_owed', 0)
          .order('amount_owed', { ascending: false })

        const total = (sups ?? []).reduce((s, sup) => s + Number(sup.amount_owed), 0)
        data = {
          title: 'Tunalodaiwa Wauzaji',
          summary: `Jumla tunayodaiwa: ${formatTZS(total)}`,
          columns: ['Muuzaji', 'Simu', 'Tunalodaiwa'],
          rows: (sups ?? []).map(s => ({
            'Muuzaji': s.name,
            'Simu': s.phone ?? '—',
            'Tunalodaiwa': formatTZS(s.amount_owed),
          })),
        }
      }

      else if (reportKey === 'matumizi') {
        const { data: expenses } = await supabase
          .from('expenses')
          .select('category, amount, payment_method, expense_date, description')
          .eq('branch_id', activeBranch.id)
          .gte('expense_date', dateFrom)
          .lte('expense_date', dateTo)
          .order('expense_date', { ascending: false })

        const total = (expenses ?? []).reduce((s, e) => s + Number(e.amount), 0)
        data = {
          title: 'Ripoti ya Matumizi',
          summary: `Jumla ya matumizi: ${formatTZS(total)}`,
          columns: ['Tarehe', 'Kategoria', 'Maelezo', 'Njia ya Malipo', 'Kiasi'],
          rows: (expenses ?? []).map(e => ({
            'Tarehe': formatDate(e.expense_date),
            'Kategoria': e.category,
            'Maelezo': e.description ?? '—',
            'Njia ya Malipo': e.payment_method,
            'Kiasi': formatTZS(e.amount),
          })),
        }
      }

      else if (reportKey === 'mpesa') {
        const { data: txns } = await supabase
          .from('mpesa_transactions')
          .select('direction, amount, customer_phone, reference, created_at')
          .eq('branch_id', activeBranch.id)
          .gte('created_at', dateFrom + 'T00:00:00')
          .lte('created_at', dateTo + 'T23:59:59')
          .order('created_at', { ascending: false })

        const deposits = (txns ?? []).filter(t => t.direction === 'DEPOSIT').reduce((s, t) => s + Number(t.amount), 0)
        const withdrawals = (txns ?? []).filter(t => t.direction === 'WITHDRAWAL').reduce((s, t) => s + Number(t.amount), 0)
        data = {
          title: 'Muhtasari wa M-Pesa',
          summary: `Ziliwekwa: ${formatTZS(deposits)} | Ziliotolewa: ${formatTZS(withdrawals)} | Salio: ${formatTZS(deposits - withdrawals)}`,
          columns: ['Tarehe', 'Aina', 'Kiasi', 'Simu ya Mteja', 'Marejeo'],
          rows: (txns ?? []).map(t => ({
            'Tarehe': formatDate(t.created_at),
            'Aina': t.direction === 'DEPOSIT' ? 'Kuweka' : 'Kutoa',
            'Kiasi': formatTZS(t.amount),
            'Simu ya Mteja': t.customer_phone ?? '—',
            'Marejeo': t.reference ?? '—',
          })),
        }
      }

      else if (reportKey === 'wafanyakazi') {
        const { data: receipts } = await supabase
          .from('receipts')
          .select('served_by, total, profiles(full_name)')
          .eq('branch_id', activeBranch.id)
          .eq('status', 'COMPLETED')
          .gte('created_at', dateFrom + 'T00:00:00')
          .lte('created_at', dateTo + 'T23:59:59')

        const byEmployee: Record<string, { name: string, count: number, total: number }> = {}
        ;(receipts ?? []).forEach((r: any) => {
          const id = r.served_by
          if (!byEmployee[id]) byEmployee[id] = { name: r.profiles?.full_name ?? 'Mtumiaji', count: 0, total: 0 }
          byEmployee[id].count++
          byEmployee[id].total += Number(r.total)
        })

        data = {
          title: 'Mauzo kwa Mfanyakazi',
          summary: `Wafanyakazi ${Object.keys(byEmployee).length}`,
          columns: ['Mfanyakazi', 'Idadi ya Risiti', 'Jumla ya Mauzo'],
          rows: Object.values(byEmployee).sort((a, b) => b.total - a.total).map(e => ({
            'Mfanyakazi': e.name,
            'Idadi ya Risiti': e.count,
            'Jumla ya Mauzo': formatTZS(e.total),
          })),
        }
      }

      setReportData(data)
    } catch (err) {
      console.error(err)
    }
    setLoading(false)
  }

  function printReport() {
    window.print()
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Ripoti</h1>
          <p className="page-subtitle">Taarifa za biashara zako</p>
        </div>
        {reportData && (
          <button className="btn btn-secondary" onClick={printReport}>
            <Printer size={16} /> Chapisha
          </button>
        )}
      </div>

      {/* Date Range */}
      <div style={{ display: 'flex', gap: 10, marginBottom: 24, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <div className="form-group" style={{ marginBottom: 0 }}>
          <label className="form-label" style={{ marginBottom: 4 }}>Kuanzia</label>
          <input className="form-control" type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)} />
        </div>
        <div className="form-group" style={{ marginBottom: 0 }}>
          <label className="form-label" style={{ marginBottom: 4 }}>Hadi</label>
          <input className="form-control" type="date" value={dateTo} onChange={e => setDateTo(e.target.value)} />
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '260px 1fr', gap: 20 }}>
        {/* Report List */}
        <div>
          <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
            {REPORT_TYPES.map((r, i) => {
              const Icon = r.icon
              const isActive = selectedReport === r.key
              return (
                <button key={r.key} onClick={() => runReport(r.key)}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px', width: '100%',
                    background: isActive ? 'var(--color-brand-xlight)' : 'transparent',
                    border: 'none', borderBottom: i < REPORT_TYPES.length - 1 ? '1px solid var(--color-border)' : 'none',
                    cursor: 'pointer', textAlign: 'left',
                    borderLeft: isActive ? `3px solid ${r.color}` : '3px solid transparent',
                    transition: 'all 0.12s',
                  }}>
                  <div style={{
                    width: 30, height: 30, borderRadius: 8, flexShrink: 0,
                    background: r.color + '18',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                  }}>
                    <Icon size={15} color={r.color} />
                  </div>
                  <span style={{ fontSize: '0.875rem', fontWeight: isActive ? 700 : 400, color: isActive ? r.color : 'var(--color-text)' }}>
                    {r.label}
                  </span>
                </button>
              )
            })}
          </div>
        </div>

        {/* Report Output */}
        <div>
          {!selectedReport && (
            <div className="empty-state" style={{ padding: '60px 0' }}>
              <div className="empty-state-icon"><BarChart2 size={32} /></div>
              <h3>Chagua aina ya ripoti</h3>
              <p>Bonyeza ripoti upande wa kushoto kuona taarifa</p>
            </div>
          )}

          {loading && (
            <div className="card">
              <div className="skeleton" style={{ height: 24, width: 200, borderRadius: 6, marginBottom: 16 }} />
              {[...Array(5)].map((_, i) => <div key={i} className="skeleton skeleton-text" style={{ marginBottom: 8 }} />)}
            </div>
          )}

          {!loading && reportData && (
            <div className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 }}>
                <div>
                  <h2 style={{ fontFamily: 'var(--font-heading)', marginBottom: 4 }}>{reportData.title}</h2>
                  {reportData.summary && (
                    <p style={{ fontSize: '0.875rem', color: 'var(--color-brand)', fontWeight: 600 }}>{reportData.summary}</p>
                  )}
                  <p style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', marginTop: 2 }}>
                    {formatDate(dateFrom)} — {formatDate(dateTo)} · {activeBranch?.name}
                  </p>
                </div>
                <button className="btn btn-ghost btn-sm" onClick={printReport}><Printer size={14} /> Chapisha</button>
              </div>

              {reportData.rows.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '24px', color: 'var(--color-text-muted)' }}>
                  Hakuna data kwa kipindi hiki
                </div>
              ) : (
                <div style={{ overflowX: 'auto' }}>
                  <table>
                    <thead>
                      <tr>
                        {reportData.columns.map(col => <th key={col}>{col}</th>)}
                      </tr>
                    </thead>
                    <tbody>
                      {reportData.rows.map((row, i) => (
                        <tr key={i}>
                          {reportData.columns.map(col => (
                            <td key={col} style={{ fontSize: '0.8125rem' }}>{row[col]}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
