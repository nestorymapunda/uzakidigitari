import { useEffect, useMemo, useState } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import { supabase } from '../../lib/supabase'
import { formatDate, formatDateTime, formatTZS } from '../../lib/utils'
import { ArrowLeft, ArrowRightLeft, PiggyBank, Plus, Printer, ShoppingBag, Trash2, Wallet, X } from 'lucide-react'
import toast from 'react-hot-toast'
import { ListPager, visibleRows } from '../../components/ListPager'
import { usePrintAll } from '../../hooks/usePrintAll'

type WalletKind = 'DEPOSIT' | 'ORDER' | 'FROM_SAVINGS' | 'DEBT_PAYMENT' | 'SODA_LOAN' | 'SODA_REPAY' | 'SODA_ORDER'
type SavingsKind = 'SAVE' | 'TO_WALLET' | 'WITHDRAW'
type Modal = 'deposit' | 'order' | 'save' | 'transfer' | 'withdraw' | null

interface WalletEntry {
  id: string
  kind: WalletKind
  amount: number
  description: string
  created_at: string
}

interface SavingsEntry {
  id: string
  kind: SavingsKind
  amount: number
  description: string
  created_at: string
}

interface OrderItem {
  id: string
  product_name: string
  quantity: number
  unit_price: number
  line_total: number
}

interface WalletOrder {
  id: string
  order_number: string
  total: number
  created_at: string
  items: OrderItem[]
}

interface OrderLine {
  product_name: string
  quantity: string
  unit_price: string
}

interface WalletLoan {
  id: string
  amount: number
  description: string
  loan_date: string
  is_paid: boolean
  paid_on: string | null
}

const WALLET_LABEL: Record<WalletKind, string> = {
  DEPOSIT: 'Deposit into wallet',
  ORDER: 'Oda',
  FROM_SAVINGS: 'Kutoka pesa zilizohifadhiwa',
  DEBT_PAYMENT: 'Lipa deni',
  SODA_LOAN: 'Mkopo wa vinywaji',
  SODA_REPAY: 'Rudisha mkopo wa vinywaji',
  SODA_ORDER: 'Oda ya vinywaji',
}

const SAVINGS_LABEL: Record<SavingsKind, string> = {
  SAVE: 'Save money',
  TO_WALLET: 'Hamishia kwenye wallet',
  WITHDRAW: 'Toa pesa',
}

function emptyLine(): OrderLine {
  return { product_name: '', quantity: '1', unit_price: '' }
}

const WALLET_PAGES = [
  { path: 'akiba', title: 'Pesa zilizohifadhiwa', note: 'Save money, hamisho, na kutoa pesa' },
  { path: 'miamala', title: 'Miamala ya wallet', note: 'Deposit, mauzo, oda, na mikopo' },
  { path: 'oda', title: 'Oda', note: 'Oda zilizolipwa kutoka wallet' },
  { path: 'kopa', title: 'Kopa kutoka wallet', note: 'Mkopo unaopunguza salio na pesa za mauzo' },
] as const

export function WalletPage() {
  const { activeBusiness, activeBranch } = useAuth()
  const navigate = useNavigate()
  const { section } = useParams()
  const walletPageInfo = WALLET_PAGES.find(item => item.path === section)
  const { printing, printAll } = usePrintAll()
  const [loading, setLoading] = useState(true)
  const [cashSales, setCashSales] = useState(0)
  const [walletBalance, setWalletBalance] = useState(0)
  const [savingsBalance, setSavingsBalance] = useState(0)
  const [walletEntries, setWalletEntries] = useState<WalletEntry[]>([])
  const [savingsEntries, setSavingsEntries] = useState<SavingsEntry[]>([])
  const [orders, setOrders] = useState<WalletOrder[]>([])
  const [loans, setLoans] = useState<WalletLoan[]>([])
  const [loanPage, setLoanPage] = useState(0)
  const [loanAmount, setLoanAmount] = useState('')
  const [loanNote, setLoanNote] = useState('')
  const [loanDate, setLoanDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [modal, setModal] = useState<Modal>(null)
  const [amount, setAmount] = useState('')
  const [description, setDescription] = useState('')
  const [lines, setLines] = useState<OrderLine[]>([emptyLine()])
  const [saving, setSaving] = useState(false)
  const [printOrder, setPrintOrder] = useState<WalletOrder | null>(null)
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7))
  const [catalog, setCatalog] = useState<{ id: string; name: string; sale_price: number }[]>([])
  const [openSearch, setOpenSearch] = useState<number | null>(null)
  const [savingsPage, setSavingsPage] = useState(0)
  const [walletPage, setWalletPage] = useState(0)
  const [orderPage, setOrderPage] = useState(0)

  useEffect(() => {
    if (activeBusiness && activeBranch) {
      setSavingsPage(0)
      setWalletPage(0)
      setOrderPage(0)
      setLoanPage(0)
      void load()
    }
  }, [activeBusiness?.id, activeBranch?.id])

  async function load() {
    if (!activeBranch) return
    setLoading(true)
    const [cash, wallet, savings, entries, saved, orderRows, loanRows] = await Promise.all([
      supabase.rpc('fn_branch_cash_sales', { p_branch_id: activeBranch.id }),
      supabase.rpc('fn_wallet_balance', { p_branch_id: activeBranch.id }),
      supabase.rpc('fn_savings_balance', { p_branch_id: activeBranch.id }),
      supabase.from('wallet_entries').select('id, kind, amount, description, created_at').eq('branch_id', activeBranch.id).order('created_at', { ascending: false }).limit(500),
      supabase.from('savings_entries').select('id, kind, amount, description, created_at').eq('branch_id', activeBranch.id).order('created_at', { ascending: false }).limit(500),
      supabase.from('wallet_orders').select('id, order_number, total, created_at, items:wallet_order_items(id, product_name, quantity, unit_price, line_total)').eq('branch_id', activeBranch.id).order('created_at', { ascending: false }).limit(500),
      supabase.from('wallet_loans').select('id, amount, description, loan_date, is_paid, paid_on').eq('branch_id', activeBranch.id).order('loan_date', { ascending: false }).limit(500),
    ])
    if (cash.error || wallet.error || savings.error || loanRows.error) {
      toast.error('Imeshindwa kupakia pochi')
    }
    setCashSales(Number(cash.data ?? 0))
    setWalletBalance(Number(wallet.data ?? 0))
    setSavingsBalance(Number(savings.data ?? 0))
    setWalletEntries((entries.data ?? []) as WalletEntry[])
    setSavingsEntries((saved.data ?? []) as SavingsEntry[])
    setOrders((orderRows.data ?? []) as WalletOrder[])
    setLoans((loanRows.data ?? []) as WalletLoan[])
    const { data: stock } = await supabase
      .from('inventory')
      .select('products(id, name, sale_price, is_active)')
      .eq('branch_id', activeBranch.id)
    const products = (stock ?? []).flatMap((row: any) => {
      const product = Array.isArray(row.products) ? row.products[0] : row.products
      return product && product.is_active !== false ? [{ id: product.id, name: product.name, sale_price: Number(product.sale_price) }] : []
    }).sort((a, b) => a.name.localeCompare(b.name))
    setCatalog(products)
    setLoading(false)
  }

  const orderTotal = useMemo(() => lines.reduce((sum, line) => {
    const qty = Number(line.quantity)
    const price = Number(line.unit_price)
    if (!Number.isFinite(qty) || !Number.isFinite(price)) return sum
    return sum + qty * price
  }, 0), [lines])

  const monthUses = useMemo(() => savingsEntries
    .filter(row => row.kind === 'WITHDRAW' && row.created_at.slice(0, 7) === month)
    .reduce((sum, row) => sum + Number(row.amount), 0), [savingsEntries, month])

  function open(next: Modal) {
    setAmount('')
    setDescription('')
    setLines([emptyLine()])
    setModal(next)
  }

  async function submitMoney() {
    if (!activeBusiness || !activeBranch || !modal || modal === 'order') return
    const value = Number(amount)
    if (!Number.isFinite(value) || value <= 0) {
      toast.error('Kiasi lazima kiwe zaidi ya sifuri')
      return
    }
    if ((modal === 'transfer' || modal === 'withdraw') && value > savingsBalance) {
      toast.error('Pesa zilizohifadhiwa hazitoshi. Hamisho limekataliwa.')
      return
    }
    if (!description.trim()) {
      toast.error('Andika maelezo')
      return
    }
    setSaving(true)
    const payload = {
      p_business_id: activeBusiness.id,
      p_branch_id: activeBranch.id,
      p_amount: value,
      p_description: description.trim(),
    }
    const call = modal === 'deposit'
      ? supabase.rpc('fn_wallet_deposit', payload)
      : modal === 'save'
        ? supabase.rpc('fn_savings_add', payload)
        : supabase.rpc('fn_savings_move', { ...payload, p_kind: modal === 'transfer' ? 'TO_WALLET' : 'WITHDRAW' })
    const { error } = await call
    setSaving(false)
    if (error) {
      toast.error(error.message.includes('hazitoshi') ? 'Pesa zilizohifadhiwa hazitoshi. Hamisho limekataliwa.' : error.message)
      return
    }
    toast.success(modal === 'deposit' ? 'Pesa zimeongezwa kwenye wallet' : modal === 'save' ? 'Pesa zimehifadhiwa' : modal === 'transfer' ? 'Pesa zimehamishwa kwenye wallet' : 'Pesa zimetolewa')
    setModal(null)
    void load()
  }

  async function submitOrder() {
    if (!activeBusiness || !activeBranch) return
    const items = lines.map(line => ({
      product_name: line.product_name.trim(),
      quantity: Number(line.quantity),
      unit_price: Number(line.unit_price),
    }))
    if (items.some(item => !item.product_name || !(item.quantity > 0) || !(item.unit_price >= 0) || Number.isNaN(item.unit_price))) {
      toast.error('Kila bidhaa iwe na jina, idadi, na bei')
      return
    }
    if (orderTotal > walletBalance) {
      toast.error('Pesa kwenye wallet hazitoshi. Weka pesa kwenye wallet au ghairi oda.')
      return
    }
    setSaving(true)
    const { data, error } = await supabase.rpc('fn_wallet_place_order', {
      p_business_id: activeBusiness.id,
      p_branch_id: activeBranch.id,
      p_items: items,
    })
    setSaving(false)
    if (error) {
      toast.error(error.message.includes('hazitoshi') ? 'Pesa kwenye wallet hazitoshi. Weka pesa kwenye wallet au ghairi oda.' : error.message)
      return
    }
    const placed = data as { order_number: string }
    toast.success(`Oda ${placed.order_number} imehifadhiwa`)
    setModal(null)
    void load()
  }

  function print(order: WalletOrder) {
    setPrintOrder(order)
    window.setTimeout(() => window.print(), 50)
  }

  function printList() {
    setPrintOrder(null)
    printAll()
  }

  const loanRoom = Math.max(0, Math.min(walletBalance, cashSales))
  const unpaidLoans = loans.filter(row => !row.is_paid).reduce((sum, row) => sum + Number(row.amount), 0)

  async function saveLoan() {
    if (!activeBranch) return
    const amount = Number(loanAmount)
    if (!amount || amount <= 0) {
      toast.error('Weka kiasi cha kukopa')
      return
    }
    if (!loanNote.trim()) {
      toast.error('Andika maelezo')
      return
    }
    if (amount > loanRoom) {
      toast.error(`Kiasi kinazidi salio linalopatikana. Unaweza kukopa hadi ${formatTZS(loanRoom)}.`)
      return
    }
    setSaving(true)
    const { error } = await supabase.rpc('fn_wallet_borrow', {
      p_branch_id: activeBranch.id,
      p_amount: amount,
      p_description: loanNote.trim(),
      p_loan_date: loanDate,
    })
    setSaving(false)
    if (error) {
      toast.error(error.message)
      return
    }
    toast.success('Mkopo umetolewa. Salio la wallet na pesa za mauzo zimepungua.')
    setLoanAmount('')
    setLoanNote('')
    void load()
  }

  async function payLoan(id: string) {
    setSaving(true)
    const { error } = await supabase.rpc('fn_wallet_pay_loan', {
      p_loan_id: id,
      p_paid_on: new Date().toISOString().slice(0, 10),
    })
    setSaving(false)
    if (error) {
      toast.error(error.message)
      return
    }
    toast.success('Deni limelipwa. Salio la wallet na pesa za mauzo zimeongezeka.')
    void load()
  }

  const modalTitle = modal === 'deposit' ? 'Deposit into wallet'
    : modal === 'save' ? 'Save money'
      : modal === 'transfer' ? 'Hamishia kwenye wallet'
        : modal === 'withdraw' ? 'Toa pesa'
          : 'Make order'

  if (section && !walletPageInfo) return <Navigate to="/wallet" replace />

  return (
    <div className={`wallet-page${printOrder ? ' wallet-order-print' : ''}`}>
      <div className="wallet-screen">
        {walletPageInfo && (
          <button type="button" className="btn btn-secondary drink-back no-print" onClick={() => navigate('/wallet')}>
            <ArrowLeft size={16} /> Rudi Wallet
          </button>
        )}
        <div className="page-header">
          <div>
            <h1 className="page-title">{walletPageInfo ? walletPageInfo.title : 'Wallet'}</h1>
            {walletPageInfo && <p className="page-subtitle">{activeBranch?.name ?? 'Tawi'} · {walletPageInfo.note}</p>}
          </div>
          {!walletPageInfo && (
          <div className="wallet-page-actions no-print">
            <button className="btn btn-primary" type="button" onClick={() => open('deposit')}><Plus size={16} /> Deposit into wallet</button>
            <button className="btn btn-secondary" type="button" onClick={() => open('order')}><ShoppingBag size={16} /> Make order</button>
            <button className="btn btn-secondary" type="button" onClick={() => open('save')}><PiggyBank size={16} /> Save money</button>
          </div>
          )}
          {walletPageInfo && (
            <button className="btn btn-secondary no-print" type="button" onClick={printList}>
              <Printer size={16} /> Chapisha
            </button>
          )}
        </div>

        {!walletPageInfo && (
        <div className="kpi-grid wallet-kpis no-print">
          <div className="kpi-card">
            <div className="kpi-icon" style={{ background: '#0A5C45' }}><Wallet size={20} /></div>
            <div className="kpi-label">Salio la wallet</div>
            <div className="kpi-value">{loading ? '—' : formatTZS(Math.max(0, walletBalance))}</div>
            <div className="kpi-change text-muted">Mauzo, deposit, oda, matumizi, na mikopo</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-icon" style={{ background: '#0F766E' }}><ShoppingBag size={20} /></div>
            <div className="kpi-label">Pesa za mauzo</div>
            <div className="kpi-value">{loading ? '—' : formatTZS(Math.max(0, cashSales))}</div>
            <div className="kpi-change text-muted">Mauzo yaliyolipwa, pungufu matumizi na mikopo</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-icon" style={{ background: '#1D4E89' }}><PiggyBank size={20} /></div>
            <div className="kpi-label">Pesa zilizohifadhiwa</div>
            <div className="kpi-value">{loading ? '—' : formatTZS(Math.max(0, savingsBalance))}</div>
            <div className="kpi-change text-muted">Save money, bila kuathiri faida</div>
          </div>
        </div>
        )}

        {!walletPageInfo && (
          <div className="wallet-records no-print">
            {WALLET_PAGES.map(item => (
              <button key={item.path} type="button" className={`wallet-record-btn wallet-tone-${item.path}`} onClick={() => navigate(`/wallet/${item.path}`)}>
                <span>{item.title}</span>
                <small>{item.note}</small>
              </button>
            ))}
          </div>
        )}

        {walletPageInfo?.path === 'akiba' && (
        <section className="wallet-panel">
          <div className="wallet-panel-head">
            <div>
              <h2>Pesa zilizohifadhiwa</h2>
              <p>Jumla iliyobaki: <strong>{formatTZS(Math.max(0, savingsBalance))}</strong> · {savingsEntries.length} miamala</p>
            </div>
          </div>
            <div className="wallet-panel-body">
              <div className="wallet-panel-tools">
                <label className="text-sm text-muted no-print">Matumizi ya mwezi
                  <input className="form-control" type="month" value={month} onChange={event => setMonth(event.target.value)} />
                </label>
                <span className="badge badge-warning">Matumizi ya {month}: {formatTZS(monthUses)}</span>
                <button className="btn btn-secondary btn-sm no-print" type="button" onClick={() => open('transfer')}><ArrowRightLeft size={14} /> Hamishia kwenye wallet</button>
                <button className="btn btn-secondary btn-sm no-print" type="button" onClick={() => open('withdraw')}>Toa pesa</button>
              </div>
              <div className="table-wrapper">
                <table>
                  <thead><tr><th>Tarehe</th><th>Aina</th><th>Maelezo</th><th>Kiasi</th></tr></thead>
                  <tbody>
                    {savingsEntries.length === 0 ? (
                      <tr><td colSpan={4}><div className="empty-state wallet-empty"><h3>Hakuna pesa zilizohifadhiwa</h3></div></td></tr>
                    ) : visibleRows(savingsEntries, savingsPage, printing).map(row => (
                      <tr key={row.id}>
                        <td>{formatDateTime(row.created_at)}</td>
                        <td>{SAVINGS_LABEL[row.kind]}</td>
                        <td>{row.description}</td>
                        <td style={{ fontWeight: 700, color: row.kind === 'SAVE' ? 'var(--color-success)' : 'var(--color-danger)' }}>
                          {formatTZS(Math.max(0, Number(row.amount)))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!printing && <ListPager page={savingsPage} total={savingsEntries.length} onPage={setSavingsPage} />}
            </div>
        </section>
        )}

        {walletPageInfo?.path === 'miamala' && (
          <section className="wallet-panel">
            <div className="wallet-panel-head">
              <div>
                <h2>Miamala ya wallet</h2>
                <p>{walletEntries.length} miamala</p>
              </div>
            </div>
              <div className="wallet-panel-body">
                <div className="table-wrapper">
                  <table>
                    <thead><tr><th>Tarehe</th><th>Aina</th><th>Maelezo</th><th>Kiasi</th></tr></thead>
                    <tbody>
                      {walletEntries.length === 0 ? (
                        <tr><td colSpan={4}><div className="empty-state wallet-empty"><h3>Hakuna muamala wa wallet bado</h3></div></td></tr>
                      ) : visibleRows(walletEntries, walletPage, printing).map(row => (
                        <tr key={row.id}>
                          <td>{formatDateTime(row.created_at)}</td>
                          <td>{WALLET_LABEL[row.kind]}</td>
                          <td>{row.description}</td>
                          <td style={{ fontWeight: 700, color: row.kind === 'ORDER' || row.kind === 'SODA_LOAN' || row.kind === 'SODA_ORDER' ? 'var(--color-danger)' : 'var(--color-success)' }}>
                            {formatTZS(Math.max(0, Number(row.amount)))}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {!printing && <ListPager page={walletPage} total={walletEntries.length} onPage={setWalletPage} />}
              </div>
          </section>
        )}

        {walletPageInfo?.path === 'oda' && (
          <section className="wallet-panel">
            <div className="wallet-panel-head">
              <div>
                <h2>Oda</h2>
                <p>{orders.length} oda</p>
              </div>
            </div>
              <div className="wallet-panel-body">
                <div className="table-wrapper">
                  <table>
                    <thead><tr><th>Oda</th><th>Jumla</th><th className="no-print"></th></tr></thead>
                    <tbody>
                      {orders.length === 0 ? (
                        <tr><td colSpan={3}><div className="empty-state wallet-empty"><h3>Hakuna oda bado</h3></div></td></tr>
                      ) : visibleRows(orders, orderPage, printing).map(order => (
                        <tr key={order.id}>
                          <td>
                            <div style={{ fontWeight: 700 }}>{order.order_number}</div>
                            <div className="text-sm text-muted">{formatDateTime(order.created_at)}</div>
                          </td>
                          <td style={{ fontWeight: 700 }}>{formatTZS(order.total)}</td>
                          <td className="no-print"><button className="btn btn-ghost btn-sm" type="button" onClick={() => print(order)}><Printer size={14} /> Chapisha</button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {!printing && <ListPager page={orderPage} total={orders.length} onPage={setOrderPage} />}
              </div>
          </section>
        )}

        {walletPageInfo?.path === 'kopa' && (
          <>
            <section className="wallet-panel no-print">
              <div className="wallet-panel-head">
                <div>
                  <h2>Kopa kutoka wallet</h2>
                  <p>Kiasi hakiwezi kuzidi salio la wallet na pesa za mauzo. Mkopo ukishalipwa, pesa zinarudi.</p>
                </div>
              </div>
              <div className="wallet-panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div className="form-group">
                  <label className="form-label">Kiasi</label>
                  <input className="form-control" type="number" min="1" value={loanAmount} onChange={event => setLoanAmount(event.target.value)} />
                </div>
                <div className="form-group">
                  <label className="form-label">Maelezo</label>
                  <input className="form-control" value={loanNote} onChange={event => setLoanNote(event.target.value)} placeholder="Andika maelezo" />
                </div>
                <div className="form-group">
                  <label className="form-label">Tarehe</label>
                  <input className="form-control" type="date" value={loanDate} onChange={event => setLoanDate(event.target.value)} />
                </div>
                <p className="text-sm text-muted">
                  Salio la wallet: <strong>{formatTZS(Math.max(0, walletBalance))}</strong>. Pesa za mauzo: <strong>{formatTZS(Math.max(0, cashSales))}</strong>. Unaweza kukopa hadi <strong>{formatTZS(loanRoom)}</strong>.
                </p>
                <button type="button" className="btn btn-primary" disabled={saving} onClick={() => void saveLoan()}>
                  {saving ? 'Inahifadhi...' : 'Kopa'}
                </button>
              </div>
            </section>

            <section className="wallet-panel">
              <div className="wallet-panel-head">
                <div>
                  <h2>Mikopo ya wallet</h2>
                  <p>Deni lisilolipwa: {formatTZS(unpaidLoans)}</p>
                </div>
              </div>
              <div className="wallet-panel-body">
                <div className="table-wrapper">
                  <table>
                    <thead>
                      <tr>
                        <th>Tarehe</th>
                        <th>Maelezo</th>
                        <th>Kiasi</th>
                        <th>Hali</th>
                        <th className="no-print">Lipa deni</th>
                      </tr>
                    </thead>
                    <tbody>
                      {loans.length === 0 ? (
                        <tr><td colSpan={5}><div className="empty-state wallet-empty"><h3>Hakuna mkopo bado</h3></div></td></tr>
                      ) : visibleRows(loans, loanPage, printing).map(row => (
                        <tr key={row.id}>
                          <td>{formatDate(row.loan_date)}</td>
                          <td>{row.description}</td>
                          <td style={{ fontWeight: 700 }}>{formatTZS(Number(row.amount))}</td>
                          <td>{row.is_paid ? `Limelipwa ${row.paid_on ? formatDate(row.paid_on) : ''}` : 'Halijalipwa'}</td>
                          <td className="no-print">
                            {row.is_paid ? '—' : (
                              <button type="button" className="btn btn-secondary btn-sm" disabled={saving} onClick={() => void payLoan(row.id)}>Lipa deni</button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {!printing && <ListPager page={loanPage} total={loans.length} onPage={setLoanPage} />}
              </div>
            </section>
          </>
        )}
      </div>

      {printOrder && (
        <div className="wallet-print">
          <h1>Oda {printOrder.order_number}</h1>
          <p>{activeBusiness?.name} · {activeBranch?.name}</p>
          <p>{formatDateTime(printOrder.created_at)}</p>
          <table>
            <thead><tr><th>Bidhaa</th><th>Idadi</th><th>Bei</th><th>Jumla</th></tr></thead>
            <tbody>
              {printOrder.items?.map(item => (
                <tr key={item.id}>
                  <td>{item.product_name}</td>
                  <td>{item.quantity}</td>
                  <td>{formatTZS(item.unit_price)}</td>
                  <td>{formatTZS(item.line_total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p style={{ fontWeight: 800 }}>Jumla: {formatTZS(printOrder.total)}</p>
        </div>
      )}

      {modal && (
        <div className="modal-overlay no-print" onClick={event => event.target === event.currentTarget && setModal(null)}>
          <div className="modal" style={{ maxWidth: modal === 'order' ? 640 : 440 }}>
            <div className="modal-header">
              <h2 style={{ fontSize: '1.05rem' }}>{modalTitle}</h2>
              <button className="btn btn-ghost btn-icon" type="button" onClick={() => setModal(null)}><X size={18} /></button>
            </div>
            {modal === 'order' ? (
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <p className="text-sm text-muted">Salio la wallet: <strong>{formatTZS(walletBalance)}</strong>. Oda haibadilishi faida ya mauzo.</p>
                {lines.map((line, index) => {
                  const query = line.product_name.trim().toLowerCase()
                  const matches = catalog.filter(product => product.name.toLowerCase().includes(query)).slice(0, 8)
                  return (
                    <div key={index} className="wallet-order-line">
                      <div className="wallet-order-search">
                        <input
                          className="form-control"
                          placeholder="Tafuta au andika bidhaa"
                          value={line.product_name}
                          onFocus={() => setOpenSearch(index)}
                          onChange={event => {
                            setOpenSearch(index)
                            setLines(rows => rows.map((row, i) => i === index ? { ...row, product_name: event.target.value } : row))
                          }}
                        />
                        {openSearch === index && matches.length > 0 && (
                          <div className="wallet-order-matches">
                            {matches.map(product => (
                              <button
                                key={product.id}
                                type="button"
                                onClick={() => {
                                  setLines(rows => rows.map((row, i) => i === index ? { ...row, product_name: product.name, unit_price: String(product.sale_price) } : row))
                                  setOpenSearch(null)
                                }}
                              >
                                <span>{product.name}</span>
                                <strong>{formatTZS(product.sale_price)}</strong>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                      <input className="form-control" type="number" min={0} step="any" placeholder="Idadi" value={line.quantity} onChange={event => setLines(rows => rows.map((row, i) => i === index ? { ...row, quantity: event.target.value } : row))} />
                      <input className="form-control" type="number" min={0} step="any" placeholder="Bei" value={line.unit_price} onChange={event => setLines(rows => rows.map((row, i) => i === index ? { ...row, unit_price: event.target.value } : row))} />
                      <button className="btn btn-ghost btn-icon" type="button" onClick={() => setLines(rows => rows.length === 1 ? rows : rows.filter((_, i) => i !== index))}><Trash2 size={15} /></button>
                    </div>
                  )
                })}
                <button className="btn btn-secondary btn-sm" type="button" onClick={() => setLines(rows => [...rows, emptyLine()])}><Plus size={14} /> Ongeza bidhaa</button>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800 }}>
                  <span>Jumla ya oda</span>
                  <span>{formatTZS(orderTotal)}</span>
                </div>
                {orderTotal > walletBalance && (
                  <p style={{ color: 'var(--color-danger)', margin: 0 }}>Pesa kwenye wallet hazitoshi. Weka pesa kwenye wallet au ghairi oda.</p>
                )}
              </div>
            ) : (
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div className="form-group">
                  <label className="form-label">Kiasi (TZS)</label>
                  <input
                    className="form-control"
                    type="number"
                    min={0}
                    step="any"
                    value={amount}
                    onChange={event => {
                      const next = event.target.value
                      if (next === '') {
                        setAmount('')
                        return
                      }
                      const parsed = Number(next)
                      setAmount(Number.isFinite(parsed) && parsed < 0 ? '0' : next)
                    }}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Maelezo</label>
                  <input className="form-control" value={description} onChange={event => setDescription(event.target.value)} placeholder="Andika maelezo" />
                </div>
              </div>
            )}
            <div className="modal-footer">
              <button className="btn btn-secondary" type="button" onClick={() => setModal(null)}>Ghairi</button>
              <button className="btn btn-primary" type="button" disabled={saving} onClick={() => modal === 'order' ? void submitOrder() : void submitMoney()}>
                {saving ? 'Inahifadhi...' : modal === 'order' ? 'Kamilisha oda' : 'Hifadhi'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
