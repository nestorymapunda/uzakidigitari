import { useEffect, useState } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import { supabase } from '../../lib/supabase'
import { formatTZS, formatDate } from '../../lib/utils'
import {
  ArrowLeft, Printer, TrendingUp, BarChart3,
  Wallet, Package, Users, Truck, CreditCard, Smartphone, UserCheck,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { ListPager, pageRows } from '../../components/ListPager'

const REPORT_TYPES: { key: string; label: string; icon: LucideIcon; color: string }[] = [
  { key: 'mauzo_ya_siku', label: 'Ripoti ya Mauzo ya Siku', icon: TrendingUp, color: '#0A5C45' },
  { key: 'mauzo_ya_wiki', label: 'Ripoti ya Mauzo ya Wiki', icon: BarChart3, color: '#2563EB' },
  { key: 'faida_hasara', label: 'Faida na Hasara', icon: Wallet, color: '#059669' },
  { key: 'net_profit', label: 'Net Profit', icon: Wallet, color: '#0A5C45' },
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
  totals?: Record<string, string>
}

interface DayPoint { label: string; value: number }
interface FrequentProduct { name: string; quantity: number; amount: number }

function dayKey(value: string | Date) {
  const date = new Date(value)
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

function SalesBars({ points }: { points: DayPoint[] }) {
  const max = Math.max(...points.map(point => point.value), 1)
  return (
    <div className="sales-chart">
      {points.map(point => (
        <div key={point.label} className="sales-bar" title={formatTZS(point.value)}>
          <div className="sales-bar-track">
            <div className="sales-bar-fill" style={{ height: `${Math.max(4, (point.value / max) * 100)}%` }} />
          </div>
          <span>{point.label}</span>
        </div>
      ))}
    </div>
  )
}

export function ReportsPage() {
  const { activeBusiness, activeBranch } = useAuth()
  const navigate = useNavigate()
  const { reportKey } = useParams()
  const activeReport = REPORT_TYPES.find(item => item.key === reportKey)
  const [dateFrom, setDateFrom] = useState(() => {
    const d = new Date(); d.setDate(1)
    return d.toISOString().split('T')[0]
  })
  const [dateTo, setDateTo] = useState(new Date().toISOString().split('T')[0])
  const [reportData, setReportData] = useState<ReportData | null>(null)
  const [loading, setLoading] = useState(false)
  const [monthLoading, setMonthLoading] = useState(true)
  const [monthProfit, setMonthProfit] = useState(0)
  const [monthLoss, setMonthLoss] = useState(0)
  const [monthExpenses, setMonthExpenses] = useState(0)
  const [stockMoney, setStockMoney] = useState(0)
  const [weekPoints, setWeekPoints] = useState<DayPoint[]>([])
  const [monthPoints, setMonthPoints] = useState<DayPoint[]>([])
  const [frequent, setFrequent] = useState<FrequentProduct[]>([])
  const [reportPage, setReportPage] = useState(0)

  useEffect(() => {
    if (activeBusiness && activeBranch) loadMonthly()
  }, [activeBusiness?.id, activeBranch?.id])

  useEffect(() => {
    if (!reportKey) {
      setReportData(null)
      setLoading(false)
      return
    }
    if (activeReport && activeBusiness && activeBranch) void runReport(reportKey)
  }, [reportKey, dateFrom, dateTo, activeBusiness?.id, activeBranch?.id])

  async function loadMonthly() {
    if (!activeBusiness || !activeBranch) return
    setMonthLoading(true)
    const now = new Date()
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1)
    const weekStart = new Date(now)
    weekStart.setDate(now.getDate() - 6)
    weekStart.setHours(0, 0, 0, 0)
    const from = weekStart < monthStart ? weekStart : monthStart
    const monthDate = monthStart.toISOString().slice(0, 10)
    const today = now.toISOString().slice(0, 10)

    const [{ data: receipts }, { data: expenses }, { data: inventory }] = await Promise.all([
      supabase
        .from('receipts')
        .select('total, created_at, items:receipt_items(product_name, quantity, line_total, product:products(cost_price))')
        .eq('branch_id', activeBranch.id)
        .eq('status', 'COMPLETED')
        .gte('created_at', from.toISOString()),
      supabase
        .from('expenses')
        .select('amount')
        .eq('branch_id', activeBranch.id)
        .gte('expense_date', monthDate)
        .lte('expense_date', today),
      supabase
        .from('inventory')
        .select('quantity_on_hand, products(cost_price)')
        .eq('branch_id', activeBranch.id),
    ])

    const monthSales = new Map<string, number>()
    const weekSales = new Map<string, number>()
    const products = new Map<string, FrequentProduct>()
    let goodsProfit = 0

    for (let day = 0; day < 7; day += 1) {
      const date = new Date(weekStart)
      date.setDate(weekStart.getDate() + day)
      weekSales.set(dayKey(date), 0)
    }
    for (let day = 1; day <= now.getDate(); day += 1) {
      const date = new Date(now.getFullYear(), now.getMonth(), day)
      monthSales.set(dayKey(date), 0)
    }

    for (const receipt of receipts ?? []) {
      const key = dayKey(receipt.created_at)
      const total = Number(receipt.total)
      if (monthSales.has(key)) monthSales.set(key, (monthSales.get(key) ?? 0) + total)
      if (weekSales.has(key)) weekSales.set(key, (weekSales.get(key) ?? 0) + total)
      if (new Date(receipt.created_at) < monthStart) continue
      for (const item of (receipt as any).items ?? []) {
        const cost = Number(item.product?.cost_price ?? 0) * Number(item.quantity)
        goodsProfit += Number(item.line_total) - cost
        const current = products.get(item.product_name) ?? { name: item.product_name, quantity: 0, amount: 0 }
        current.quantity += Number(item.quantity)
        current.amount += Number(item.line_total)
        products.set(item.product_name, current)
      }
    }

    const expensesTotal = (expenses ?? []).reduce((sum, row) => sum + Number(row.amount), 0)
    const net = goodsProfit - expensesTotal
    const stock = (inventory ?? []).reduce((sum: number, row: any) => {
      return sum + Number(row.quantity_on_hand) * Number(row.products?.cost_price ?? 0)
    }, 0)

    setMonthProfit(net > 0 ? net : 0)
    setMonthLoss(net < 0 ? Math.abs(net) : 0)
    setMonthExpenses(expensesTotal)
    setStockMoney(stock)
    setWeekPoints([...weekSales.entries()].map(([key, value]) => ({ label: key.slice(8), value })))
    setMonthPoints([...monthSales.entries()].map(([key, value]) => ({ label: key.slice(8), value })))
    setFrequent(
      [...products.values()]
        .filter(item => item.quantity >= 5)
        .sort((a, b) => b.quantity - a.quantity)
        .slice(0, 5)
    )
    setMonthLoading(false)
  }

  async function runReport(reportKey: string) {
    if (!activeBusiness || !activeBranch) return
    setLoading(true)
    setReportData(null)
    setReportPage(0)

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
          totals: {
            'Nambari ya Risiti': 'Jumla',
            'Jumla': formatTZS(total),
          },
        }
      }

      else if (reportKey === 'net_profit') {
        const { data: receipts } = await supabase
          .from('receipts')
          .select('items:receipt_items(product_name, quantity, line_total, product:products(cost_price))')
          .eq('branch_id', activeBranch.id)
          .eq('status', 'COMPLETED')
          .gte('created_at', dateFrom + 'T00:00:00')
          .lte('created_at', dateTo + 'T23:59:59')

        const grouped = new Map<string, { name: string; quantity: number; sales: number; cost: number }>()
        for (const receipt of receipts ?? []) {
          for (const item of (receipt as any).items ?? []) {
            const name = item.product_name || '—'
            const current = grouped.get(name) ?? { name, quantity: 0, sales: 0, cost: 0 }
            const quantity = Number(item.quantity || 0)
            current.quantity += quantity
            current.sales += Number(item.line_total || 0)
            current.cost += quantity * Number(item.product?.cost_price || 0)
            grouped.set(name, current)
          }
        }
        const lines = [...grouped.values()].sort((a, b) => b.sales - a.sales)
        const salesTotal = lines.reduce((sum, line) => sum + line.sales, 0)
        const costTotal = lines.reduce((sum, line) => sum + line.cost, 0)
        const profitTotal = salesTotal - costTotal
        data = {
          title: 'Net Profit',
          summary: `Faida ya bidhaa zilizouzwa: ${formatTZS(profitTotal)}`,
          columns: ['Bidhaa', 'Idadi', 'Bei ya kuuza', 'Bei ya ununuzi', 'Faida'],
          rows: lines.map(line => ({
            'Bidhaa': line.name,
            'Idadi': line.quantity,
            'Bei ya kuuza': formatTZS(line.sales),
            'Bei ya ununuzi': formatTZS(line.cost),
            'Faida': formatTZS(line.sales - line.cost),
          })),
          totals: {
            'Bidhaa': 'Jumla',
            'Idadi': String(lines.reduce((sum, line) => sum + line.quantity, 0)),
            'Bei ya kuuza': formatTZS(salesTotal),
            'Bei ya ununuzi': formatTZS(costTotal),
            'Faida': formatTZS(profitTotal),
          },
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
          columns: ['Bidhaa', 'Kiasi', 'Hali', 'Thamani'],
          rows: (inv ?? []).map((i: any) => {
            const qty = i.quantity_on_hand
            const status = qty <= 0 ? 'Imeisha' : qty < 3 ? 'Karibu Kuisha' : 'Ipo Vizuri'
            return {
              'Bidhaa': i.products?.name ?? '—',
              'Kiasi': qty,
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
          .eq('branch_id', activeBranch.id)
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
          .eq('branch_id', activeBranch.id)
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

  if (reportKey && !activeReport) return <Navigate to="/ripoti" replace />

  return (
    <div>
      {activeReport && (
        <button type="button" className="btn btn-secondary drink-back" onClick={() => navigate('/ripoti')}>
          <ArrowLeft size={16} /> Rudi Ripoti
        </button>
      )}
      <div className="page-header">
        <div>
          <h1 className="page-title">{activeReport ? activeReport.label : 'Ripoti'}</h1>
          <p className="page-subtitle">{activeReport ? `${activeBranch?.name} · ripoti hii iko kwenye ukurasa wake` : `Ripoti ya mwezi huu inajengwa peke yake · ${activeBranch?.name}`}</p>
        </div>
        {activeReport && reportData && (
          <button className="btn btn-secondary" onClick={printReport}>
            <Printer size={16} /> Chapisha
          </button>
        )}
      </div>

      {!activeReport && (
      <div className="kpi-grid" style={{ marginBottom: 20 }}>
        {[
          { label: 'Faida ya mwezi', value: monthProfit, color: '#0A5C45' },
          { label: 'Hasara ya mwezi', value: monthLoss, color: '#BE3A4E' },
          { label: 'Matumizi', value: monthExpenses, color: '#B45309' },
          { label: 'Fedha kwenye stock', value: stockMoney, color: '#1D4ED8' },
        ].map(card => (
          <div key={card.label} className="kpi-card">
            <div className="kpi-label">{card.label}</div>
            <div className="kpi-value" style={{ color: card.color, marginTop: 8 }}>
              {monthLoading ? '...' : formatTZS(card.value)}
            </div>
          </div>
        ))}
      </div>
      )}

      {!activeReport && (
      <div className="dash-grid" style={{ marginBottom: 24 }}>
        <div className="card-panel">
          <div className="card-panel-header"><h2 style={{ fontSize: '0.95rem' }}>Mauzo ya wiki</h2></div>
          <div className="card-panel-body">{monthLoading ? 'Inapakia...' : <SalesBars points={weekPoints} />}</div>
        </div>
        <div className="card-panel">
          <div className="card-panel-header"><h2 style={{ fontSize: '0.95rem' }}>Mauzo ya mwezi</h2></div>
          <div className="card-panel-body">{monthLoading ? 'Inapakia...' : <SalesBars points={monthPoints} />}</div>
        </div>
        <div className="card-panel">
          <div className="card-panel-header"><h2 style={{ fontSize: '0.95rem' }}>Bidhaa zinazouzwa mara nyingi</h2></div>
          <div className="card-panel-body">
            {monthLoading ? 'Inapakia...' : frequent.length === 0 ? (
              <div className="text-sm text-muted">Hakuna bidhaa iliyouzwa mara 5 au zaidi mwezi huu</div>
            ) : frequent.map(item => (
              <div key={item.name} className="list-row">
                <div>
                  <div style={{ fontWeight: 650 }}>{item.name}</div>
                  <div className="text-xs text-muted">Idadi: {item.quantity}</div>
                </div>
                <span style={{ fontWeight: 700 }}>{formatTZS(item.amount)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
      )}

      {/* Date Range */}
      {activeReport && (
      <div className="report-dates">
        <div className="form-group" style={{ marginBottom: 0 }}>
          <label className="form-label" style={{ marginBottom: 4 }}>Kuanzia</label>
          <input className="form-control" type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)} />
        </div>
        <div className="form-group" style={{ marginBottom: 0 }}>
          <label className="form-label" style={{ marginBottom: 4 }}>Hadi</label>
          <input className="form-control" type="date" value={dateTo} onChange={e => setDateTo(e.target.value)} />
        </div>
      </div>
      )}

      {!activeReport && (
      <div className="report-picker">
        {REPORT_TYPES.map(r => {
          const Icon = r.icon
          return (
            <button
              key={r.key}
              type="button"
              className="report-pick"
              onClick={() => navigate(`/ripoti/${r.key}`)}
              style={{ ['--report-tone' as string]: r.color }}
            >
              <span className="report-pick-icon">
                <Icon size={16} color={r.color} />
              </span>
              <span>{r.label}</span>
            </button>
          )
        })}
      </div>
      )}

      {activeReport && (
      <div className="report-output">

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
                <>
                <div className="report-screen-table" style={{ overflowX: 'auto' }}>
                  <table>
                    <thead>
                      <tr>
                        {reportData.columns.map(col => <th key={col}>{col}</th>)}
                      </tr>
                    </thead>
                    <tbody>
                      {pageRows(reportData.rows, reportPage).map((row, i) => (
                        <tr key={i}>
                          {reportData.columns.map(col => (
                            <td key={col} style={{ fontSize: '0.8125rem' }}>{row[col]}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                    {reportData.totals && (
                      <tfoot>
                        <tr>
                          {reportData.columns.map(col => (
                            <td key={col} style={{ fontSize: '0.8125rem', fontWeight: 800 }}>{reportData.totals?.[col] ?? ''}</td>
                          ))}
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
                <div className="report-print-table">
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
                            <td key={col}>{row[col]}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                    {reportData.totals && (
                      <tfoot>
                        <tr>
                          {reportData.columns.map(col => (
                            <td key={col} style={{ fontWeight: 800 }}>{reportData.totals?.[col] ?? ''}</td>
                          ))}
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
                </>
              )}
              <ListPager page={reportPage} total={reportData.rows.length} onPage={setReportPage} />
            </div>
          )}
      </div>
      )}
    </div>
  )
}
