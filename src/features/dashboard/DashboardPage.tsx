import { useEffect, useState } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import { usePermissions } from '../../hooks/usePermissions'
import { canAccessPath, membershipRoles } from '../../lib/access'
import { supabase } from '../../lib/supabase'
import { formatTZS, formatDateTime, TRANSFER_STATUS_LABELS } from '../../lib/utils'
import {
  TrendingUp, Package, Smartphone, Wallet, ShoppingBag, ArrowUpRight, Zap,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import type { StockTransfer, Notification } from '../../lib/types'

interface KPIs {
  salesToday: number
  profitToday: number
  stockValue: number
  mpesaBalance: number
  expensesToday: number
  cashBalance: number
  lowStockCount: number
  totalDebt: number
}

interface LowStockItem {
  product_name: string
  quantity_on_hand: number
  reorder_level: number
  branch_name: string
}

const LIST_PAGE_SIZE = 10

function ListPager({ page, total, onPage }: { page: number; total: number; onPage: (page: number) => void }) {
  const pageCount = Math.max(1, Math.ceil(total / LIST_PAGE_SIZE))
  if (total === 0) return null
  return (
    <div className="sales-pager dash-pager">
      <button type="button" className="btn btn-secondary btn-sm" disabled={page === 0} onClick={() => onPage(Math.max(0, page - 1))}>
        Rudi
      </button>
      <span>Ukurasa {page + 1} kati ya {pageCount}</span>
      <button type="button" className="btn btn-secondary btn-sm" disabled={page + 1 >= pageCount} onClick={() => onPage(page + 1)}>
        Ifuatayo
      </button>
    </div>
  )
}

const QUICK_ACTIONS = [
  { label: 'Anza Mauzo', path: '/pos', tone: 'sale' },
  { label: 'Ongeza Bidhaa', path: '/bidhaa', tone: 'stock' },
  { label: 'Hamisha Bidhaa', path: '/uhamisho', tone: 'move' },
  { label: 'Hesabu M-Pesa', path: '/mpesa', tone: 'mpesa' },
  { label: 'Ripoti', path: '/ripoti', tone: 'report' },
  { label: 'Wateja', path: '/wateja', tone: 'people' },
]

export function DashboardPage() {
  const { activeBusiness, activeBranch, user, myMembership } = useAuth()
  const { hasPermission } = usePermissions()
  const canOpenTransfers = canAccessPath(membershipRoles(myMembership), '/uhamisho', hasPermission)
  const [quickOpen, setQuickOpen] = useState(false)
  const [kpis, setKpis] = useState<KPIs | null>(null)
  const [loading, setLoading] = useState(true)
  const [lowStock, setLowStock] = useState<LowStockItem[]>([])
  const [pendingTransfers, setPendingTransfers] = useState<StockTransfer[]>([])
  const [notifications, setNotifications] = useState<Notification[]>([])
  const [lowStockPage, setLowStockPage] = useState(0)
  const [transferPage, setTransferPage] = useState(0)
  const [noticePage, setNoticePage] = useState(0)
  const [salesPanel, setSalesPanel] = useState<'week' | 'month' | 'profit' | null>(null)
  const [rangeFrom, setRangeFrom] = useState('')
  const [rangeTo, setRangeTo] = useState('')
  const [rangeTotal, setRangeTotal] = useState(0)
  const [rangeLoading, setRangeLoading] = useState(false)
  const [saleStockValue, setSaleStockValue] = useState(0)
  const [stockCostValue, setStockCostValue] = useState(0)

  useEffect(() => {
    if (!activeBusiness || !activeBranch) return
    let cancelled = false
    Promise.all([
      supabase
        .from('products')
        .select('id, sale_price')
        .eq('business_id', activeBusiness.id)
        .eq('is_active', true),
      supabase
        .from('inventory')
        .select('product_id, quantity_on_hand, products(cost_price)')
        .eq('branch_id', activeBranch.id),
    ]).then(([productsResult, inventoryResult]) => {
      if (cancelled) return
      const quantities: Record<string, number> = {}
      let stockCost = 0
      for (const row of inventoryResult.data ?? []) {
        const quantity = Number(row.quantity_on_hand || 0)
        quantities[row.product_id] = quantity
        stockCost += quantity * Number((row as { products?: { cost_price?: number } }).products?.cost_price || 0)
      }
      const saleTotal = (productsResult.data ?? []).reduce((sum, product) => {
        return sum + (quantities[product.id] ?? 0) * Number(product.sale_price || 0)
      }, 0)
      setSaleStockValue(saleTotal)
      setStockCostValue(stockCost)
    })
    return () => { cancelled = true }
  }, [activeBusiness?.id, activeBranch?.id])

  function localDate(date: Date) {
    const month = String(date.getMonth() + 1).padStart(2, '0')
    const day = String(date.getDate()).padStart(2, '0')
    return `${date.getFullYear()}-${month}-${day}`
  }

  async function loadRange(from: string, to: string) {
    if (!activeBusiness || !from || !to) return
    setRangeLoading(true)
    let query = supabase
      .from('receipts')
      .select('total, items:receipt_items(line_total)')
      .eq('business_id', activeBusiness.id)
      .eq('status', 'COMPLETED')
      .gte('created_at', new Date(`${from}T00:00:00`).toISOString())
      .lte('created_at', new Date(`${to}T23:59:59.999`).toISOString())
    if (activeBranch) query = query.eq('branch_id', activeBranch.id)
    const { data } = await query
    const sum = (data ?? []).reduce((total, receipt: any) => {
      const lines = (receipt.items ?? []).reduce((lineSum: number, item: any) => lineSum + Number(item.line_total || 0), 0)
      return total + lines
    }, 0)
    setRangeTotal(sum)
    setRangeLoading(false)
  }

  function openSalesPanel(kind: 'week' | 'month') {
    const today = new Date()
    const start = new Date(today)
    if (kind === 'week') start.setDate(today.getDate() - 6)
    else start.setDate(1)
    const from = localDate(start)
    const to = localDate(today)
    setSalesPanel(kind)
    setRangeFrom(from)
    setRangeTo(to)
    void loadRange(from, to)
  }

  useEffect(() => {
    if (activeBusiness && activeBranch) {
      setLowStockPage(0)
      setTransferPage(0)
      setNoticePage(0)
      loadDashboard()
    }
  }, [activeBusiness?.id, activeBranch?.id])

  async function loadDashboard() {
    setLoading(true)
    const bizId = activeBusiness!.id
    const branchId = activeBranch!.id
    const today = new Date().toISOString().split('T')[0]

    await Promise.all([
      loadKPIs(bizId, branchId, today),
      loadLowStock(bizId, branchId),
      loadPendingTransfers(bizId, branchId),
      loadNotifications(bizId, branchId),
    ])
    setLoading(false)
  }

  async function loadKPIs(bizId: string, branchId: string, today: string) {
    const { data: receipts } = await supabase
      .from('receipts')
      .select('total, subtotal, discount, status, created_at')
      .eq('business_id', bizId)
      .eq('branch_id', branchId)
      .eq('status', 'COMPLETED')
      .gte('created_at', today + 'T00:00:00')
      .lte('created_at', today + 'T23:59:59')

    const salesToday = receipts?.reduce((sum, r) => sum + Number(r.total), 0) ?? 0

    const { data: receiptIds } = await supabase
      .from('receipts')
      .select('id')
      .eq('business_id', bizId)
      .eq('branch_id', branchId)
      .eq('status', 'COMPLETED')
      .gte('created_at', today + 'T00:00:00')

    let costToday = 0
    if (receiptIds && receiptIds.length > 0) {
      const ids = receiptIds.map((r: any) => r.id)
      const { data: items } = await supabase
        .from('receipt_items')
        .select('quantity, products(cost_price)')
        .in('receipt_id', ids)
      items?.forEach((item: any) => {
        costToday += item.quantity * (item.products?.cost_price ?? 0)
      })
    }

    const { data: inventory } = await supabase
      .from('inventory')
      .select('quantity_on_hand, products(cost_price)')
      .eq('branch_id', branchId)
    const stockValue = inventory?.reduce((sum: number, item: any) => {
      return sum + item.quantity_on_hand * (item.products?.cost_price ?? 0)
    }, 0) ?? 0

    const { data: expenses } = await supabase
      .from('expenses')
      .select('amount')
      .eq('branch_id', branchId)
      .eq('expense_date', today)
    const expensesToday = expenses?.reduce((sum, e) => sum + Number(e.amount), 0) ?? 0

    const { data: mpesa } = await supabase
      .from('mpesa_transactions')
      .select('direction, amount')
      .eq('branch_id', branchId)
      .gte('created_at', today + 'T00:00:00')
    const mpesaBalance = mpesa?.reduce((sum, t) => {
      return sum + (t.direction === 'DEPOSIT' ? Number(t.amount) : -Number(t.amount))
    }, 0) ?? 0

    const { data: customers } = await supabase
      .from('customers')
      .select('outstanding_debt')
      .eq('business_id', bizId)
      .eq('branch_id', branchId)
    const totalDebt = customers?.reduce((sum, c) => sum + Number(c.outstanding_debt), 0) ?? 0

    setKpis({
      salesToday,
      profitToday: salesToday - costToday,
      stockValue,
      mpesaBalance,
      expensesToday,
      cashBalance: salesToday - expensesToday,
      lowStockCount: 0,
      totalDebt,
    })
  }

  async function loadLowStock(_bizId: string, branchId: string) {
    const { data } = await supabase
      .from('inventory')
      .select('quantity_on_hand, products(name, reorder_level), branches(name)')
      .eq('branch_id', branchId)
      .not('products', 'is', null)

    const items: LowStockItem[] = (data ?? [])
      .filter((item: any) => Number(item.quantity_on_hand) < 3)
      .map((item: any) => ({
        product_name: item.products.name,
        quantity_on_hand: item.quantity_on_hand,
        reorder_level: item.products.reorder_level,
        branch_name: item.branches?.name ?? '',
      }))
    setLowStock(items)
  }

  async function loadPendingTransfers(bizId: string, branchId: string) {
    const { data } = await supabase
      .from('stock_transfers')
      .select('*, from_branch:branches!from_branch_id(name), to_branch:branches!to_branch_id(name)')
      .eq('business_id', bizId)
      .or(`from_branch_id.eq.${branchId},to_branch_id.eq.${branchId}`)
      .in('status', ['PENDING', 'APPROVED', 'IN_TRANSIT'])
      .order('created_at', { ascending: false })
      .limit(100)

    setPendingTransfers((data as any) ?? [])
  }

  async function loadNotifications(bizId: string, branchId: string) {
    const { data } = await supabase
      .from('notifications')
      .select('*')
      .eq('business_id', bizId)
      .eq('branch_id', branchId)
      .eq('is_read', false)
      .order('created_at', { ascending: false })
      .limit(100)
    setNotifications(data ?? [])
  }

  if (!activeBusiness || !activeBranch) {
    return (
      <div className="empty-state">
        <div className="empty-state-icon"><Package size={28} /></div>
        <h3>Hakuna biashara iliyochaguliwa</h3>
        <p>Tafadhali chagua biashara na tawi ili kuona dashibodi</p>
        {user?.user_metadata?.is_employee !== true && (
          <Link to="/onboarding" className="btn btn-primary">Unda Biashara →</Link>
        )}
      </div>
    )
  }

  const KpiCard = ({ icon: Icon, label, value, color }: any) => (
    <div className="kpi-card" style={{ ['--kpi-tint' as any]: color + '22' }}>
      <div className="flex items-center justify-between">
        <div className="kpi-icon" style={{ background: color }}><Icon size={18} /></div>
      </div>
      <div>
        <div className="kpi-label">{label}</div>
        <div className="kpi-value" style={{ marginTop: 6 }}>
          {loading ? <div className="skeleton skeleton-title" style={{ width: 120 }} /> : value}
        </div>
      </div>
    </div>
  )

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Dashibodi</h1>
          <p className="page-subtitle">{activeBusiness.name} · {activeBranch.name}</p>
        </div>
        <div className="dash-header-actions">
          <Link to="/pos" className="btn btn-primary">
            <ShoppingBag size={16} /> Anza Mauzo
          </Link>
          <div className="quick-menu">
            <button
              type="button"
              className="btn btn-quick"
              aria-expanded={quickOpen}
              onClick={() => setQuickOpen(open => !open)}
            >
              <Zap size={16} /> Quick Actions
            </button>
            {quickOpen && (
              <>
                <button type="button" className="quick-menu-backdrop" aria-label="Funga vitendo" onClick={() => setQuickOpen(false)} />
                <div className="quick-menu-panel">
                  {QUICK_ACTIONS.filter(action => canAccessPath(membershipRoles(myMembership), action.path, hasPermission)).map(action => (
                    <Link key={action.path} to={action.path} className={`quick-action tone-${action.tone}`} onClick={() => setQuickOpen(false)}>
                      {action.label}
                    </Link>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      <div className="dash-sales-actions">
        <button type="button" className="btn btn-secondary" onClick={() => openSalesPanel('week')}>
          Mauzo ya Wiki
        </button>
        <button type="button" className="btn btn-secondary" onClick={() => openSalesPanel('month')}>
          Mauzo ya Mwezi
        </button>
        <button type="button" className="btn btn-secondary" onClick={() => setSalesPanel('profit')}>
          Net profit {formatTZS(saleStockValue - stockCostValue)}
        </button>
      </div>

      {salesPanel && salesPanel !== 'profit' && (
        <div className="card-panel sales-range-panel">
          <div className="sales-filter">
            <label>
              Kuanzia
              <input className="form-control" type="date" value={rangeFrom} onChange={e => { setRangeFrom(e.target.value); void loadRange(e.target.value, rangeTo) }} />
            </label>
            <label>
              Hadi
              <input className="form-control" type="date" value={rangeTo} onChange={e => { setRangeTo(e.target.value); void loadRange(rangeFrom, e.target.value) }} />
            </label>
            <div className="sales-total">
              <span>{salesPanel === 'week' ? 'Jumla ya mauzo ya wiki' : 'Jumla ya mauzo ya mwezi'}</span>
              <strong>{rangeLoading ? '...' : formatTZS(rangeTotal)}</strong>
            </div>
          </div>
        </div>
      )}

      {salesPanel === 'profit' && (
        <div className="card-panel sales-range-panel">
          <div className="sales-total">
            <span>Idadi x Bei ya Kuuza ({formatTZS(saleStockValue)}) ukiondoa Thamani ya Stock ({formatTZS(stockCostValue)})</span>
            <strong>{formatTZS(saleStockValue - stockCostValue)}</strong>
          </div>
        </div>
      )}

      <div className="kpi-grid" style={{ marginBottom: 24 }}>
        <KpiCard icon={TrendingUp} label="Mauzo Leo" value={formatTZS(kpis?.salesToday ?? 0)} color="#0A5C45" />
        <KpiCard icon={TrendingUp} label="Faida Leo" value={formatTZS(kpis?.profitToday ?? 0)} color="#1D4ED8" />
        <KpiCard icon={Package} label="Thamani ya Stock" value={formatTZS(kpis?.stockValue ?? 0)} color="#0F766E" />
        <KpiCard icon={Smartphone} label="M-Pesa Leo" value={formatTZS(kpis?.mpesaBalance ?? 0)} color="#B86E2D" />
        <KpiCard icon={Wallet} label="Matumizi Leo" value={formatTZS(kpis?.expensesToday ?? 0)} color="#B45309" />
        <KpiCard icon={Wallet} label="Salio la Fedha" value={formatTZS(kpis?.cashBalance ?? 0)} color="#15803D" />
      </div>

      <div className="dash-grid">
        <div className="card-panel">
          <div className="card-panel-header">
            <h2 style={{ fontSize: '0.95rem' }}>Bidhaa Zinazokaribia Kuisha</h2>
            <Link to="/stock" className="btn btn-ghost btn-sm">
              Tazama <ArrowUpRight size={14} />
            </Link>
          </div>
          <div className="card-panel-body">
            {loading ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {[1, 2, 3].map(i => <div key={i} className="skeleton skeleton-text" />)}
              </div>
            ) : lowStock.length === 0 ? (
              <div className="text-sm text-muted" style={{ textAlign: 'center', padding: '20px 0' }}>
                Stock ipo vizuri kwenye tawi hili
              </div>
            ) : lowStock.slice(lowStockPage * LIST_PAGE_SIZE, lowStockPage * LIST_PAGE_SIZE + LIST_PAGE_SIZE).map((item, i) => (
              <div key={i} className="list-row">
                <div>
                  <div style={{ fontWeight: 650, fontSize: '0.875rem' }}>{item.product_name}</div>
                  <div className="text-xs text-muted">Chini ya 3</div>
                </div>
                <span className={`badge ${item.quantity_on_hand <= 0 ? 'badge-danger' : 'badge-warning'}`}>
                  {item.quantity_on_hand <= 0 ? 'Imeisha' : `Baki: ${item.quantity_on_hand}`}
                </span>
              </div>
            ))}
            {!loading && <ListPager page={lowStockPage} total={lowStock.length} onPage={setLowStockPage} />}
          </div>
        </div>

        <div className="card-panel">
          <div className="card-panel-header">
            <h2 style={{ fontSize: '0.95rem' }}>Uhamisho wa Bidhaa</h2>
            {canOpenTransfers && (
              <Link to="/uhamisho" className="btn btn-ghost btn-sm">
                Tazama <ArrowUpRight size={14} />
              </Link>
            )}
          </div>
          <div className="card-panel-body">
            {loading ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {[1, 2, 3].map(i => <div key={i} className="skeleton skeleton-text" />)}
              </div>
            ) : pendingTransfers.length === 0 ? (
              <div className="text-sm text-muted" style={{ textAlign: 'center', padding: '20px 0' }}>
                Hakuna uhamisho unaoendelea
              </div>
            ) : pendingTransfers.slice(transferPage * LIST_PAGE_SIZE, transferPage * LIST_PAGE_SIZE + LIST_PAGE_SIZE).map((t: any) => (
              <Link key={t.id} to={`/uhamisho/${t.id}`} className="list-row">
                <div>
                  <div style={{ fontWeight: 650, fontSize: '0.875rem' }}>
                    {t.from_branch?.name} → {t.to_branch?.name}
                  </div>
                  <div className="text-xs text-muted">{t.reason}</div>
                </div>
                <span className={`badge status-${t.status}`}>{TRANSFER_STATUS_LABELS[t.status]}</span>
              </Link>
            ))}
            {!loading && <ListPager page={transferPage} total={pendingTransfers.length} onPage={setTransferPage} />}
          </div>
        </div>

        <div className="card-panel">
          <div className="card-panel-header">
            <h2 style={{ fontSize: '0.95rem' }}>Arifa Mpya</h2>
            <Link to="/arifa" className="btn btn-ghost btn-sm">
              Tazama <ArrowUpRight size={14} />
            </Link>
          </div>
          <div className="card-panel-body">
            {notifications.length === 0 ? (
              <div className="text-sm text-muted" style={{ textAlign: 'center', padding: '20px 0' }}>
                Hakuna arifa mpya
              </div>
            ) : notifications.slice(noticePage * LIST_PAGE_SIZE, noticePage * LIST_PAGE_SIZE + LIST_PAGE_SIZE).map(n => (
              <div key={n.id} className="list-row" style={{ justifyContent: 'flex-start', gap: 12 }}>
                <div style={{
                  width: 8, height: 8, background: 'var(--color-brand)', borderRadius: '50%',
                  flexShrink: 0, marginTop: 4,
                }} />
                <div>
                  <div style={{ fontSize: '0.875rem' }}>{n.message}</div>
                  <div className="text-xs text-muted">{formatDateTime(n.created_at)}</div>
                </div>
              </div>
            ))}
            <ListPager page={noticePage} total={notifications.length} onPage={setNoticePage} />
          </div>
        </div>

      </div>
    </div>
  )
}
