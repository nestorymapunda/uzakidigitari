import { useEffect, useMemo, useState } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import { supabase } from '../../lib/supabase'
import { formatDate, formatTZS } from '../../lib/utils'
import { ListPager, pageRows, visibleRows } from '../../components/ListPager'
import { usePrintAll } from '../../hooks/usePrintAll'
import { ArrowLeft, ChevronDown, ChevronUp, CupSoda, Plus, Printer, ShoppingBag, Wallet, X } from 'lucide-react'
import toast from 'react-hot-toast'

type Category = 'SODA' | 'WATER_LARGE' | 'WATER_SMALL' | 'TAKEAWAY_SMALL' | 'TAKEAWAY_LARGE' | 'OTHER'
type PackKind = 'CRETE' | 'CARTON' | 'ONE'
type Modal = 'stock' | 'sale' | 'wallet' | 'order' | null
type StockAction = 'add' | 'remove'

interface StockRow {
  id: string
  category: Category
  product_name: string
  pack_kind: PackKind
  pack_count: number
  pieces: number
  buy_total: number
  sell_each: number
  occurred_on: string
}

interface SaleRow {
  id: string
  category: Category
  product_name: string
  pieces: number
  amount: number
  sold_on: string
}

interface RemovalRow {
  id: string
  category: Category
  product_name: string
  pack_kind: PackKind
  pack_count: number
  pieces: number
  removed_on: string
}

interface DeniRow {
  id: string
  customer_name: string
  amount: number
  sold_on: string
  is_paid: boolean
  paid_on: string | null
}

interface ProfitWithdrawalRow {
  id: string
  profit_month: string
  amount: number
  description: string
  created_at: string
}

interface DrinkLoanRow {
  id: string
  amount: number
  description: string
  loan_date: string
  is_paid: boolean
  paid_on: string | null
}

interface DamageRow {
  id: string
  category: Category
  product_name: string
  pieces: number
  sell_each: number
  amount: number
  damaged_on: string
}

interface WalletRow {
  id: string
  kind: 'DEPOSIT' | 'SALE' | 'LOAN_IN' | 'ORDER' | 'LOAN_OUT' | 'DAMAGE' | 'PROFIT_OUT'
  amount: number
  description: string
  created_at: string
}

interface OrderRow {
  id: string
  order_number: string
  product_name: string
  pack_kind: 'CRETE' | 'CARTON'
  pack_count: number
  pieces: number
  total: number
  created_at: string
}

const CATEGORIES: { key: Category; label: string; pack: PackKind; packLabel: string; size: number }[] = [
  { key: 'SODA', label: 'Soda', pack: 'CRETE', packLabel: 'Crete', size: 24 },
  { key: 'WATER_LARGE', label: 'Maji makubwa', pack: 'CARTON', packLabel: 'Carton', size: 12 },
  { key: 'WATER_SMALL', label: 'Maji madogo', pack: 'CARTON', packLabel: 'Carton', size: 12 },
  { key: 'TAKEAWAY_SMALL', label: 'Take away ndogo', pack: 'CARTON', packLabel: 'Carton', size: 12 },
  { key: 'TAKEAWAY_LARGE', label: 'Take away kubwa', pack: 'CARTON', packLabel: 'Carton', size: 12 },
  { key: 'OTHER', label: 'Others', pack: 'CARTON', packLabel: 'Carton', size: 12 },
]

const WALLET_LABEL: Record<WalletRow['kind'], string> = {
  DEPOSIT: 'Deposit',
  SALE: 'Mauzo',
  LOAN_IN: 'Mkopo kutoka wallet',
  ORDER: 'Oda',
  LOAN_OUT: 'Rudisha mkopo',
  DAMAGE: 'Vilivyoharibika',
  PROFIT_OUT: 'Faida iliyotolewa',
}

const RECORD_PAGES = [
  { path: 'jedwali', title: 'Jedwali la vinywaji', note: 'Vipande vilivyoongezwa kwa siku' },
  { path: 'kuongeza-stock', title: 'Rekodi za kuongeza stock', note: 'Stock iliyoongezwa mwezi huu' },
  { path: 'kuondoa-stock', title: 'Rekodi za kuondoa stock', note: 'Stock iliyoondolewa mwezi huu' },
  { path: 'mauzo', title: 'Mauzo ya kila siku', note: 'Mauzo ya taslimu na deni lililolipwa' },
  { path: 'oda', title: 'Oda za vinywaji', note: 'Oda zilizolipwa mwezi huu' },
  { path: 'deni', title: 'Deni la vinywaji', note: 'Deni na malipo' },
  { path: 'vilivyoharibika', title: 'Vinywaji vilivyoharibika', note: 'Hasara inayopunguzwa kwenye faida ya mwezi ya vinywaji' },
  { path: 'faida', title: 'Withdraw faida ya vinywaji', note: 'Toa faida ya mwezi kutoka wallet ya vinywaji' },
  { path: 'kopa', title: 'Weka pesa au kopa kutoka vinywaji', note: 'Weka pesa kwenye wallet au kopa kutoka vinywaji' },
] as const

function monthNow() {
  return new Date().toISOString().slice(0, 7)
}

function inMonth(date: string, month: string) {
  return date.slice(0, 7) === month
}

function productKey(category: string, name: string) {
  return `${category}::${name.trim().toLowerCase()}`
}

function PanelToggle({ open, label, onClick }: { open: boolean; label: string; onClick: () => void }) {
  return (
    <button
      className="btn btn-secondary btn-sm wallet-panel-toggle"
      type="button"
      aria-expanded={open}
      aria-label={`${open ? 'Ficha' : 'Onyesha'} ${label}`}
      onClick={onClick}
    >
      {open ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
      {open ? 'Ficha' : 'Onyesha'}
    </button>
  )
}

export function DrinksPage() {
  const { activeBusiness, activeBranch } = useAuth()
  const navigate = useNavigate()
  const { section } = useParams()
  const recordPage = RECORD_PAGES.find(item => item.path === section)
  const { printing, printAll } = usePrintAll()
  const [month, setMonth] = useState(monthNow)
  const [loading, setLoading] = useState(true)
  const [stock, setStock] = useState<StockRow[]>([])
  const [sales, setSales] = useState<SaleRow[]>([])
  const [removals, setRemovals] = useState<RemovalRow[]>([])
  const [deniRows, setDeniRows] = useState<DeniRow[]>([])
  const [damages, setDamages] = useState<DamageRow[]>([])
  const [withdrawals, setWithdrawals] = useState<ProfitWithdrawalRow[]>([])
  const [drinkLoans, setDrinkLoans] = useState<DrinkLoanRow[]>([])
  const [walletRows, setWalletRows] = useState<WalletRow[]>([])
  const [orders, setOrders] = useState<OrderRow[]>([])
  const [sodaBalance, setSodaBalance] = useState(0)
  const [mainBalance, setMainBalance] = useState(0)
  const [modal, setModal] = useState<Modal>(null)
  const [saving, setSaving] = useState(false)
  const [stockPage, setStockPage] = useState(0)
  const [salePage, setSalePage] = useState(0)
  const [removalPage, setRemovalPage] = useState(0)
  const [deniPage, setDeniPage] = useState(0)
  const [damagePage, setDamagePage] = useState(0)
  const [withdrawPage, setWithdrawPage] = useState(0)
  const [loanPage, setLoanPage] = useState(0)
  const [depositPage, setDepositPage] = useState(0)
  const [orderPage, setOrderPage] = useState(0)
  const [walletPage, setWalletPage] = useState(0)
  const [dayPage, setDayPage] = useState(0)
  const [walletTxOpen, setWalletTxOpen] = useState(true)

  const [category, setCategory] = useState<Category>('SODA')
  const [stockAction, setStockAction] = useState<StockAction>('add')
  const [otherName, setOtherName] = useState('')
  const [packKind, setPackKind] = useState<PackKind>('CRETE')
  const [packCount, setPackCount] = useState('1')
  const [buyTotal, setBuyTotal] = useState('')
  const [sellEach, setSellEach] = useState('')
  const [occurredOn, setOccurredOn] = useState(() => new Date().toISOString().slice(0, 10))

  const [saleAmount, setSaleAmount] = useState('')
  const [saleKind, setSaleKind] = useState<'cash' | 'deni'>('cash')
  const [deniName, setDeniName] = useState('')
  const [soldOn, setSoldOn] = useState(() => new Date().toISOString().slice(0, 10))

  const [walletAmount, setWalletAmount] = useState('')
  const [walletNote, setWalletNote] = useState('')
  const [walletAction, setWalletAction] = useState<'deposit' | 'borrow' | 'repay'>('deposit')

  const [orderName, setOrderName] = useState('')
  const [orderPack, setOrderPack] = useState<'CRETE' | 'CARTON'>('CRETE')
  const [orderCount, setOrderCount] = useState('1')
  const [orderHint, setOrderHint] = useState('')

  const [damageKey, setDamageKey] = useState('')
  const [damageQty, setDamageQty] = useState('1')
  const [damageOn, setDamageOn] = useState(() => new Date().toISOString().slice(0, 10))
  const [withdrawMonth, setWithdrawMonth] = useState(monthNow)
  const [withdrawAmount, setWithdrawAmount] = useState('')
  const [withdrawNote, setWithdrawNote] = useState('')
  const [loanAmount, setLoanAmount] = useState('')
  const [loanNote, setLoanNote] = useState('')
  const [loanDate, setLoanDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [kopaAction, setKopaAction] = useState<'deposit' | 'borrow'>('deposit')
  const [depositAmount, setDepositAmount] = useState('')
  const [depositNote, setDepositNote] = useState('')

  useEffect(() => {
    if (activeBusiness && activeBranch) {
      setStockPage(0)
      setSalePage(0)
      setRemovalPage(0)
      setDeniPage(0)
      setDamagePage(0)
      setWithdrawPage(0)
      setLoanPage(0)
      setDepositPage(0)
      setOrderPage(0)
      setWalletPage(0)
      setDayPage(0)
      void loadAll()
    }
  }, [activeBusiness?.id, activeBranch?.id])

  async function loadAll() {
    if (!activeBranch) return
    setLoading(true)
    const [stockRes, saleRes, removalRes, deniRes, damageRes, withdrawRes, loanRes, walletRes, orderRes, sodaRes, mainRes] = await Promise.all([
      supabase.from('drink_stock_entries').select('*').eq('branch_id', activeBranch.id).order('occurred_on', { ascending: false }).limit(500),
      supabase.from('drink_sales').select('*').eq('branch_id', activeBranch.id).order('sold_on', { ascending: false }).limit(500),
      supabase.from('drink_stock_removals').select('*').eq('branch_id', activeBranch.id).order('removed_on', { ascending: false }).limit(500),
      supabase.from('drink_deni').select('*').eq('branch_id', activeBranch.id).order('sold_on', { ascending: false }).limit(500),
      supabase.from('drink_damages').select('*').eq('branch_id', activeBranch.id).order('damaged_on', { ascending: false }).limit(500),
      supabase.from('drink_profit_withdrawals').select('*').eq('branch_id', activeBranch.id).order('created_at', { ascending: false }).limit(500),
      supabase.from('drink_loans').select('id, amount, description, loan_date, is_paid, paid_on').eq('branch_id', activeBranch.id).order('loan_date', { ascending: false }).limit(500),
      supabase.from('drink_wallet_entries').select('*').eq('branch_id', activeBranch.id).order('created_at', { ascending: false }).limit(500),
      supabase.from('drink_orders').select('*').eq('branch_id', activeBranch.id).order('created_at', { ascending: false }).limit(500),
      supabase.rpc('fn_drink_wallet_balance', { p_branch_id: activeBranch.id }),
      supabase.rpc('fn_wallet_balance', { p_branch_id: activeBranch.id }),
    ])
    if (stockRes.error || saleRes.error || removalRes.error || deniRes.error || damageRes.error || withdrawRes.error || loanRes.error) toast.error('Imeshindwa kupakia vinywaji')
    setStock((stockRes.data ?? []) as StockRow[])
    setSales((saleRes.data ?? []) as SaleRow[])
    setRemovals((removalRes.data ?? []) as RemovalRow[])
    setDeniRows((deniRes.data ?? []) as DeniRow[])
    setDamages((damageRes.data ?? []) as DamageRow[])
    setWithdrawals((withdrawRes.data ?? []) as ProfitWithdrawalRow[])
    setDrinkLoans((loanRes.data ?? []) as DrinkLoanRow[])
    setWalletRows((walletRes.data ?? []) as WalletRow[])
    setOrders((orderRes.data ?? []) as OrderRow[])
    setSodaBalance(Number(sodaRes.data ?? 0))
    setMainBalance(Number(mainRes.data ?? 0))
    setLoading(false)
  }

  const products = useMemo(() => {
    const map = new Map<string, { category: Category; name: string; remaining: number; sell: number; sellAvg: number; sellValue: number; cost: number; buy: number; pieces: number }>()
    for (const row of stock) {
      const key = productKey(row.category, row.product_name)
      const current = map.get(key) ?? { category: row.category, name: row.product_name, remaining: 0, sell: Number(row.sell_each), sellAvg: 0, sellValue: 0, cost: 0, buy: 0, pieces: 0 }
      current.remaining += Number(row.pieces)
      current.pieces += Number(row.pieces)
      current.buy += Number(row.buy_total)
      current.sellValue += Number(row.pieces) * Number(row.sell_each)
      current.sell = Number(row.sell_each)
      map.set(key, current)
    }
    for (const row of sales) {
      if (Number(row.pieces) <= 0) continue
      const key = productKey(row.category, row.product_name)
      const current = map.get(key)
      if (current) current.remaining -= Number(row.pieces)
    }
    for (const row of removals) {
      const key = productKey(row.category, row.product_name)
      const current = map.get(key)
      if (current) current.remaining -= Number(row.pieces)
    }
    for (const row of damages) {
      const key = productKey(row.category, row.product_name)
      const current = map.get(key)
      if (current) current.remaining -= Number(row.pieces)
    }
    return [...map.values()].map(item => ({
      ...item,
      cost: item.pieces > 0 ? item.buy / item.pieces : 0,
      sellAvg: item.pieces > 0 ? item.sellValue / item.pieces : item.sell,
    }))
  }, [stock, sales, removals, damages])

  const monthStock = stock.filter(row => inMonth(row.occurred_on, month))
  const monthSales = sales.filter(row => inMonth(row.sold_on, month) && Number(row.pieces) <= 0)
  const monthRemovals = removals.filter(row => inMonth(row.removed_on, month))
  const monthDeni = deniRows.filter(row => !row.is_paid || inMonth(row.sold_on, month) || (row.paid_on ? inMonth(row.paid_on, month) : false))
  const monthDamages = damages.filter(row => inMonth(row.damaged_on, month))
  const monthWithdrawals = withdrawals.filter(row => row.profit_month === month)
  const monthWithdrawn = monthWithdrawals.reduce((sum, row) => sum + Number(row.amount), 0)
  const formWithdrawals = withdrawals.filter(row => row.profit_month === withdrawMonth)
  const formWithdrawn = formWithdrawals.reduce((sum, row) => sum + Number(row.amount), 0)
  const monthDamageTotal = monthDamages.reduce((sum, row) => sum + Number(row.amount), 0)
  const monthOrders = orders.filter(row => inMonth(row.created_at, month))
  const monthWallet = walletRows.filter(row => inMonth(row.created_at, month))
  const monthDeposits = walletRows.filter(row => row.kind === 'DEPOSIT' && inMonth(row.created_at, month))
  const monthDepositTotal = monthDeposits.reduce((sum, row) => sum + Number(row.amount), 0)

  const dayRows = useMemo(() => {
    const days = new Map<string, Record<Category, number>>()
    for (const row of monthStock) {
      const current = days.get(row.occurred_on) ?? { SODA: 0, WATER_LARGE: 0, WATER_SMALL: 0, TAKEAWAY_SMALL: 0, TAKEAWAY_LARGE: 0, OTHER: 0 }
      current[row.category] += Number(row.pieces)
      days.set(row.occurred_on, current)
    }
    return [...days.entries()].sort((a, b) => b[0].localeCompare(a[0]))
  }, [monthStock])

  const thamani = products.reduce((sum, item) => sum + Math.max(0, item.remaining) * item.sell, 0)
  const monthSalesTotal = monthSales.reduce((sum, row) => sum + Number(row.amount), 0)
  const drinkPrice = (category: Category, name: string) => products.find(item => item.category === category && item.name.toLowerCase() === name.toLowerCase())
  const removalValue = (row: RemovalRow) => {
    const price = drinkPrice(row.category, row.product_name)
    const pieces = Number(row.pieces)
    const sell = Math.round(pieces * (price?.sellAvg ?? 0))
    const cost = Math.round(pieces * (price?.cost ?? 0))
    return { pieces, sell, cost, profit: sell - cost }
  }
  const monthRemovalSell = monthRemovals.reduce((sum, row) => sum + removalValue(row).sell, 0)
  const monthRemovalCost = monthRemovals.reduce((sum, row) => sum + removalValue(row).cost, 0)
  const monthProfit = monthRemovalSell - monthRemovalCost - monthDamageTotal - monthWithdrawn
  const withdrawProfitLeft = (() => {
    const rows = removals.filter(row => inMonth(row.removed_on, withdrawMonth))
    const damageRows = damages.filter(row => inMonth(row.damaged_on, withdrawMonth))
    const sell = rows.reduce((sum, row) => sum + removalValue(row).sell, 0)
    const cost = rows.reduce((sum, row) => sum + removalValue(row).cost, 0)
    const damageLoss = damageRows.reduce((sum, row) => sum + Number(row.amount), 0)
    const withdrawn = withdrawals.filter(row => row.profit_month === withdrawMonth).reduce((sum, row) => sum + Number(row.amount), 0)
    return sell - cost - damageLoss - withdrawn
  })()
  const withdrawRoom = Math.max(0, Math.min(withdrawProfitLeft, sodaBalance))
  const monthStockBuy = monthStock.reduce((sum, row) => sum + Number(row.buy_total), 0)
  const monthStockSell = Math.round(monthStock.reduce((sum, row) => sum + Number(row.pieces) * Number(row.sell_each), 0))
  const removalSellAll = removals.reduce((sum, row) => sum + removalValue(row).sell, 0)
  const recordedDrinkMoney = sales.reduce((sum, row) => sum + Number(row.amount), 0)
    + deniRows.filter(row => !row.is_paid).reduce((sum, row) => sum + Number(row.amount), 0)
  const saleRoom = Math.max(0, removalSellAll - recordedDrinkMoney)

  const selectedCategory = CATEGORIES.find(item => item.key === category)!
  const removeChoices = products.filter(item => item.category === category && item.remaining > 0)
  const categoryRemaining = products.filter(item => item.category === category).reduce((sum, item) => sum + Math.max(0, item.remaining), 0)
  const orderCost = products.find(item => item.name.toLowerCase() === orderName.trim().toLowerCase())?.cost ?? 0
  const orderPieces = Number(orderCount || 0) * (orderPack === 'CRETE' ? 24 : 12)
  const orderTotal = Math.round(orderPieces * orderCost)
  const damageChoices = products.filter(item => item.remaining > 0)
  const selectedDamage = damageChoices.find(item => productKey(item.category, item.name) === damageKey)
  const damageSell = selectedDamage?.sell ?? 0
  const damageAmount = Math.round(Number(damageQty || 0) * damageSell)

  function openStock(next: Category) {
    const meta = CATEGORIES.find(item => item.key === next)!
    setCategory(next)
    setStockAction('add')
    setPackKind(meta.pack)
    setPackCount('1')
    setOtherName('')
    setBuyTotal('')
    setSellEach('')
    setOccurredOn(new Date().toISOString().slice(0, 10))
    setModal('stock')
  }

  async function saveStock() {
    if (!activeBranch) return
    setSaving(true)
    const productName = category === 'OTHER' ? otherName : selectedCategory.label
    const { error } = stockAction === 'add'
      ? await supabase.rpc('fn_drink_add_stock', {
          p_branch_id: activeBranch.id,
          p_category: category,
          p_product_name: productName,
          p_pack_kind: packKind,
          p_pack_count: Number(packCount),
          p_buy_total: Number(buyTotal),
          p_sell_each: Number(sellEach),
          p_occurred_on: occurredOn,
        })
      : await supabase.rpc('fn_drink_remove_stock', {
          p_branch_id: activeBranch.id,
          p_category: category,
          p_product_name: productName,
          p_pack_kind: packKind,
          p_pack_count: Number(packCount),
          p_sold_on: occurredOn,
        })
    setSaving(false)
    if (error) {
      toast.error(error.message)
      return
    }
    toast.success(stockAction === 'add' ? 'Stock ya vinywaji imeongezwa' : 'Stock imeondolewa')
    setModal(null)
    void loadAll()
  }

  async function saveSale() {
    if (!activeBranch) return
    const amount = Number(saleAmount)
    if (!amount || amount <= 0) {
      toast.error('Weka kiasi cha mauzo')
      return
    }
    if (amount > saleRoom) {
      toast.error(`Pesa hizi zinazidi thamani ya stock iliyoondolewa. Unaweza kuweka hadi ${formatTZS(saleRoom)}.`)
      return
    }
    if (saleKind === 'deni' && !deniName.trim()) {
      toast.error('Andika jina la mteja')
      return
    }
    setSaving(true)
    const { error } = saleKind === 'deni'
      ? await supabase.rpc('fn_drink_record_deni', {
          p_branch_id: activeBranch.id,
          p_customer_name: deniName,
          p_amount: amount,
          p_sold_on: soldOn,
        })
      : await supabase.rpc('fn_drink_record_cash_sale', {
          p_branch_id: activeBranch.id,
          p_amount: amount,
          p_sold_on: soldOn,
        })
    setSaving(false)
    if (error) {
      toast.error(error.message)
      return
    }
    toast.success(saleKind === 'deni' ? 'Deni limehifadhiwa. Halitahesabiwa kwenye mauzo mpaka lilipwe.' : 'Mauzo ya siku yamehifadhiwa')
    setModal(null)
    setSaleAmount('')
    setDeniName('')
    void loadAll()
  }

  async function payDeni(id: string) {
    setSaving(true)
    const { error } = await supabase.rpc('fn_drink_pay_deni', {
      p_deni_id: id,
      p_paid_on: new Date().toISOString().slice(0, 10),
    })
    setSaving(false)
    if (error) {
      toast.error(error.message)
      return
    }
    toast.success('Deni limelipwa na limeingia kwenye mauzo')
    void loadAll()
  }

  async function saveWallet() {
    if (!activeBranch) return
    setSaving(true)
    const amount = Number(walletAmount)
    const rpc = walletAction === 'deposit' ? 'fn_drink_deposit' : walletAction === 'borrow' ? 'fn_drink_borrow' : 'fn_drink_repay'
    const payload = walletAction === 'repay'
      ? { p_branch_id: activeBranch.id, p_amount: amount }
      : { p_branch_id: activeBranch.id, p_amount: amount, p_description: walletNote }
    const { error } = await supabase.rpc(rpc, payload)
    setSaving(false)
    if (error) {
      toast.error(error.message)
      return
    }
    toast.success(walletAction === 'deposit' ? 'Pesa zimewekwa kwenye wallet ya vinywaji' : walletAction === 'borrow' ? 'Mkopo umeingia kwenye wallet ya vinywaji' : 'Mkopo umerudishwa kwenye wallet')
    setWalletAmount('')
    setWalletNote('')
    void loadAll()
  }

  async function saveOrder() {
    if (!activeBranch) return
    setSaving(true)
    const { data, error } = await supabase.rpc('fn_drink_place_order', {
      p_branch_id: activeBranch.id,
      p_product_name: orderName,
      p_pack_kind: orderPack,
      p_pack_count: Number(orderCount),
    })
    setSaving(false)
    if (error) {
      toast.error(error.message)
      return
    }
    if (data?.needs_funds) {
      setOrderHint(data.message)
      toast.error(data.message)
      return
    }
    toast.success(`Oda ${data.order_number} imelipwa`)
    setModal(null)
    setOrderHint('')
    void loadAll()
  }

  async function saveDamage() {
    if (!activeBranch || !selectedDamage) {
      toast.error('Chagua kinywaji kilichosajiliwa')
      return
    }
    const pieces = Number(damageQty)
    if (!pieces || pieces <= 0) {
      toast.error('Andika idadi')
      return
    }
    setSaving(true)
    const { error } = await supabase.rpc('fn_drink_record_damage', {
      p_branch_id: activeBranch.id,
      p_category: selectedDamage.category,
      p_product_name: selectedDamage.name,
      p_pieces: pieces,
      p_damaged_on: damageOn,
    })
    setSaving(false)
    if (error) {
      toast.error(error.message)
      return
    }
    toast.success('Vinywaji vilivyoharibika vimehifadhiwa. Hasara imepunguzwa kwenye faida ya mwezi ya vinywaji.')
    setDamageQty('1')
    void loadAll()
  }

  async function saveWithdraw() {
    if (!activeBranch) return
    const amount = Number(withdrawAmount)
    if (!withdrawMonth) {
      toast.error('Chagua mwezi')
      return
    }
    if (!amount || amount <= 0) {
      toast.error('Weka kiasi cha faida')
      return
    }
    if (!withdrawNote.trim()) {
      toast.error('Andika maelezo')
      return
    }
    if (amount > withdrawRoom) {
      toast.error(`Kiasi kinazidi faida au wallet ya vinywaji. Unaweza kutoa hadi ${formatTZS(withdrawRoom)}.`)
      return
    }
    setSaving(true)
    const { error } = await supabase.rpc('fn_drink_withdraw_profit', {
      p_branch_id: activeBranch.id,
      p_month: withdrawMonth,
      p_amount: amount,
      p_description: withdrawNote.trim(),
    })
    setSaving(false)
    if (error) {
      toast.error(error.message)
      return
    }
    toast.success('Faida ya vinywaji imetolewa. Faida ya mwezi na wallet ya vinywaji zimepungua.')
    setWithdrawAmount('')
    setWithdrawNote('')
    setMonth(withdrawMonth)
    void loadAll()
  }

  async function saveDrinkDeposit() {
    if (!activeBranch) return
    const amount = Number(depositAmount)
    if (!amount || amount <= 0) {
      toast.error('Weka kiasi cha kuweka')
      return
    }
    setSaving(true)
    const { error } = await supabase.rpc('fn_drink_deposit', {
      p_branch_id: activeBranch.id,
      p_amount: amount,
      p_description: depositNote.trim() || 'Pesa zilizowekwa kwenye wallet ya vinywaji',
    })
    setSaving(false)
    if (error) {
      toast.error(error.message)
      return
    }
    toast.success('Pesa zimewekwa kwenye wallet ya vinywaji')
    setDepositAmount('')
    setDepositNote('')
    void loadAll()
  }

  async function saveDrinkLoan() {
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
    if (amount > sodaBalance) {
      toast.error(`Wallet ya vinywaji haitoshi. Salio: ${formatTZS(Math.max(0, sodaBalance))}.`)
      return
    }
    setSaving(true)
    const { error } = await supabase.rpc('fn_drink_lend', {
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
    toast.success('Mkopo umetolewa. Wallet ya vinywaji imepungua.')
    setLoanAmount('')
    setLoanNote('')
    void loadAll()
  }

  async function payDrinkLoan(id: string) {
    setSaving(true)
    const { error } = await supabase.rpc('fn_drink_pay_loan', {
      p_loan_id: id,
      p_paid_on: new Date().toISOString().slice(0, 10),
    })
    setSaving(false)
    if (error) {
      toast.error(error.message)
      return
    }
    toast.success('Deni limelipwa. Wallet ya vinywaji imeongezeka.')
    void loadAll()
  }

  if (section && !recordPage) return <Navigate to="/vinywaji" replace />

  return (
    <div className="drink-page">
      {recordPage && (
        <button type="button" className="btn btn-secondary drink-back no-print" onClick={() => navigate('/vinywaji')}>
          <ArrowLeft size={16} /> Rudi Vinywaji
        </button>
      )}
      <div className="page-header">
        <div>
          <h1 className="page-title">{recordPage ? recordPage.title : 'Vinywaji'}</h1>
          <p className="page-subtitle">{activeBranch?.name ?? 'Tawi'}{recordPage ? ` · Mwezi ${month}` : ''} · {recordPage ? recordPage.note : 'stock, mauzo, na wallet ya vinywaji'}</p>
        </div>
        <div className="drink-actions">
          <label className="drink-month no-print">
            Mwezi
            <input className="form-control" type="month" value={month} onChange={event => { setMonth(event.target.value); setWithdrawMonth(event.target.value); setStockPage(0); setSalePage(0); setRemovalPage(0); setDeniPage(0); setDamagePage(0); setWithdrawPage(0); setLoanPage(0); setDepositPage(0); setOrderPage(0); setDayPage(0); setWalletPage(0) }} />
          </label>
          {recordPage && (
            <button type="button" className="btn btn-secondary no-print" onClick={printAll}>
              <Printer size={16} /> Chapisha
            </button>
          )}
          {!recordPage && (
            <>
              <button type="button" className="btn btn-secondary" onClick={() => { setSaleKind('cash'); setSaleAmount(''); setDeniName(''); setSoldOn(new Date().toISOString().slice(0, 10)); setModal('sale') }}>
                <ShoppingBag size={16} /> Mauzo ya siku
              </button>
              <button type="button" className="btn btn-secondary" onClick={() => { setWalletAction('deposit'); setWalletPage(0); setWalletTxOpen(true); setModal('wallet') }}>
                <Wallet size={16} /> Wallet ya vinywaji
              </button>
              <button type="button" className="btn btn-primary" onClick={() => { setOrderHint(''); setModal('order') }}>
                <Plus size={16} /> Oda ya vinywaji
              </button>
            </>
          )}
        </div>
      </div>

      {!recordPage && (
      <div className="drink-kpis">
        <article className="kpi-card">
          <div className="kpi-label">Thamani ya vinywaji</div>
          <div className="kpi-value">{formatTZS(thamani)}</div>
          <div className="kpi-change">Stock iliyobaki kwa bei ya kuuza</div>
        </article>
        <article className="kpi-card">
          <div className="kpi-label">Faida ya mwezi</div>
          <div className="kpi-value" style={{ color: monthProfit < 0 ? 'var(--color-danger)' : '#0A5C45' }}>{formatTZS(monthProfit)}</div>
          <div className="kpi-change">Bei ya kuuza {formatTZS(monthRemovalSell)} pungufu gharama {formatTZS(monthRemovalCost)}, hasara ya vilivyoharibika {formatTZS(monthDamageTotal)}, na faida iliyotolewa {formatTZS(monthWithdrawn)}</div>
        </article>
        <article className="kpi-card">
          <div className="kpi-label">Mauzo ya mwezi</div>
          <div className="kpi-value">{formatTZS(monthSalesTotal)}</div>
        </article>
        <article className="kpi-card">
          <div className="kpi-label">Wallet ya vinywaji</div>
          <div className="kpi-value">{formatTZS(sodaBalance)}</div>
          <div className="kpi-change">Wallet kuu: {formatTZS(mainBalance)}</div>
        </article>
      </div>
      )}

      {!recordPage && (
      <section className="drink-stock-box">
        <div className="drink-stock-box-head">
          <h2>Stock ya vinywaji</h2>
          <p>Fungua kadi kuongeza au kuondoa stock</p>
        </div>
        <div className="drink-cats">
          {CATEGORIES.map(item => {
            const remaining = products.filter(product => product.category === item.key).reduce((sum, product) => sum + Math.max(0, product.remaining), 0)
            return (
              <button key={item.key} type="button" className={`drink-cat drink-tone-${item.key.toLowerCase()}`} onClick={() => openStock(item.key)}>
                <span>{item.label}</span>
                <strong>{remaining} vipande</strong>
                <small>Fungua stock · ongeza au ondoa</small>
              </button>
            )
          })}
        </div>
      </section>
      )}

      {!recordPage && (
        <div className="drink-records">
          {RECORD_PAGES.map(item => (
            <button key={item.path} type="button" className={`drink-record-btn drink-tone-${item.path}`} onClick={() => navigate(`/vinywaji/${item.path}`)}>
              <span>{item.title}</span>
              <small>{item.note}</small>
            </button>
          ))}
        </div>
      )}

      {recordPage?.path === 'jedwali' && (
      <section className="wallet-panel">
        <div className="wallet-panel-head">
          <div>
            <h2>Jedwali la vinywaji</h2>
            <p>Vipande vilivyoongezwa kwa siku, mwezi, na mwaka</p>
          </div>
        </div>
        <div className="wallet-panel-body">
          <div className="table-wrapper">
            <table>
              <thead>
                <tr>
                  <th>Tarehe</th>
                  <th>Soda</th>
                  <th>Maji makubwa</th>
                  <th>Maji madogo</th>
                  <th>Take away ndogo</th>
                  <th>Take away kubwa</th>
                  <th>Others</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={7}>Inapakia...</td></tr>
                ) : dayRows.length === 0 ? (
                  <tr><td colSpan={7}><div className="empty-state wallet-empty"><CupSoda size={24} /><h3>Hakuna stock ya mwezi huu</h3></div></td></tr>
                ) : visibleRows(dayRows, dayPage, printing).map(([day, counts]) => (
                  <tr key={day}>
                    <td>{formatDate(day)}</td>
                    <td>{counts.SODA || '—'}</td>
                    <td>{counts.WATER_LARGE || '—'}</td>
                    <td>{counts.WATER_SMALL || '—'}</td>
                    <td>{counts.TAKEAWAY_SMALL || '—'}</td>
                    <td>{counts.TAKEAWAY_LARGE || '—'}</td>
                    <td>{counts.OTHER || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!printing && <ListPager page={dayPage} total={dayRows.length} onPage={setDayPage} />}
        </div>
      </section>
      )}

      {recordPage?.path === 'kuongeza-stock' && (
      <section className="wallet-panel">
        <div className="wallet-panel-head">
          <div>
            <h2>Rekodi za kuongeza stock</h2>
            <p>{monthStock.length} rekodi mwezi huu</p>
          </div>
        </div>
        <div className="wallet-panel-body">
          <div className="table-wrapper">
            <table>
              <thead>
                <tr>
                  <th>Tarehe</th>
                  <th>Aina</th>
                  <th>Jina</th>
                  <th>Kifurushi</th>
                  <th>Vipande</th>
                  <th>Bei ya ununuzi</th>
                  <th>Bei ya kuuza</th>
                </tr>
              </thead>
              <tbody>
                {monthStock.length === 0 ? (
                  <tr><td colSpan={7}><div className="empty-state wallet-empty"><h3>Hakuna rekodi</h3></div></td></tr>
                ) : visibleRows(monthStock, stockPage, printing).map(row => (
                  <tr key={row.id}>
                    <td>{formatDate(row.occurred_on)}</td>
                    <td>{CATEGORIES.find(item => item.key === row.category)?.label}</td>
                    <td>{row.product_name}</td>
                    <td>{row.pack_kind === 'ONE' ? 'Moja moja' : row.pack_kind === 'CRETE' ? 'Crete' : 'Carton'} · {row.pack_count}</td>
                    <td>{row.pieces}</td>
                    <td>{formatTZS(Number(row.buy_total))}</td>
                    <td>{formatTZS(Number(row.sell_each))}</td>
                  </tr>
                ))}
              </tbody>
              {monthStock.length > 0 && (
                <tfoot>
                  <tr>
                    <td colSpan={5}>Jumla</td>
                    <td>{formatTZS(monthStockBuy)}</td>
                    <td>{formatTZS(monthStockSell)}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
          {!printing && <ListPager page={stockPage} total={monthStock.length} onPage={setStockPage} />}
        </div>
      </section>
      )}

      {recordPage?.path === 'kuondoa-stock' && (
      <section className="wallet-panel">
        <div className="wallet-panel-head">
          <div>
            <h2>Rekodi za kuondoa stock</h2>
            <p>{monthRemovals.length} rekodi mwezi huu</p>
          </div>
        </div>
        <div className="wallet-panel-body">
          <div className="table-wrapper">
            <table>
              <thead>
                <tr>
                  <th>Tarehe</th>
                  <th>Aina</th>
                  <th>Jina</th>
                  <th>Kifurushi</th>
                  <th>Vipande</th>
                  <th>Bei ya kuuza</th>
                  <th>Gharama</th>
                  <th>Faida</th>
                </tr>
              </thead>
              <tbody>
                {monthRemovals.length === 0 ? (
                  <tr><td colSpan={8}><div className="empty-state wallet-empty"><h3>Hakuna stock iliyoondolewa mwezi huu</h3></div></td></tr>
                ) : visibleRows(monthRemovals, removalPage, printing).map(row => {
                  const value = removalValue(row)
                  return (
                  <tr key={row.id}>
                    <td>{formatDate(row.removed_on)}</td>
                    <td>{CATEGORIES.find(item => item.key === row.category)?.label}</td>
                    <td>{row.product_name}</td>
                    <td>{row.pack_kind === 'ONE' ? 'Moja moja' : row.pack_kind === 'CRETE' ? 'Crete' : 'Carton'} · {row.pack_count}</td>
                    <td>{row.pieces}</td>
                    <td>{formatTZS(value.sell)}</td>
                    <td>{formatTZS(value.cost)}</td>
                    <td style={{ fontWeight: 700, color: value.profit < 0 ? 'var(--color-danger)' : '#0A5C45' }}>{formatTZS(value.profit)}</td>
                  </tr>
                  )
                })}
              </tbody>
              {monthRemovals.length > 0 && (
                <tfoot>
                  <tr>
                    <td colSpan={5}>Jumla</td>
                    <td>{formatTZS(monthRemovalSell)}</td>
                    <td>{formatTZS(monthRemovalCost)}</td>
                    <td>{formatTZS(monthRemovalSell - monthRemovalCost)}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
          {!printing && <ListPager page={removalPage} total={monthRemovals.length} onPage={setRemovalPage} />}
        </div>
      </section>
      )}

      {recordPage?.path === 'mauzo' && (
        <section className="wallet-panel">
          <div className="wallet-panel-head">
            <div>
              <h2>Mauzo ya kila siku</h2>
              <p>Jumla ya mwezi: {formatTZS(monthSalesTotal)}</p>
            </div>
          </div>
          <div className="wallet-panel-body">
            <div className="table-wrapper">
              <table>
                <thead><tr><th>Tarehe</th><th>Aina</th><th>Kiasi</th></tr></thead>
                <tbody>
                  {monthSales.length === 0 ? (
                    <tr><td colSpan={3}><div className="empty-state wallet-empty"><h3>Hakuna mauzo mwezi huu</h3></div></td></tr>
                  ) : visibleRows(monthSales, salePage, printing).map(row => (
                    <tr key={row.id}>
                      <td>{formatDate(row.sold_on)}</td>
                      <td>{row.product_name.startsWith('Deni la ') ? row.product_name : 'Taslimu'}</td>
                      <td>{formatTZS(Number(row.amount))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!printing && <ListPager page={salePage} total={monthSales.length} onPage={setSalePage} />}
          </div>
        </section>
      )}

      {recordPage?.path === 'oda' && (
        <section className="wallet-panel">
          <div className="wallet-panel-head">
            <div>
              <h2>Oda za vinywaji</h2>
              <p>{monthOrders.length} oda mwezi huu</p>
            </div>
          </div>
          <div className="wallet-panel-body">
            <div className="table-wrapper">
              <table>
                <thead><tr><th>Tarehe</th><th>Oda</th><th>Kinywaji</th><th>Kiasi</th></tr></thead>
                <tbody>
                  {monthOrders.length === 0 ? (
                    <tr><td colSpan={4}><div className="empty-state wallet-empty"><h3>Hakuna oda mwezi huu</h3></div></td></tr>
                  ) : visibleRows(monthOrders, orderPage, printing).map(row => (
                    <tr key={row.id}>
                      <td>{formatDate(row.created_at)}</td>
                      <td>{row.order_number}</td>
                      <td>{row.product_name} · {row.pack_count} {row.pack_kind === 'CRETE' ? 'crete' : 'carton'}</td>
                      <td>{formatTZS(Number(row.total))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!printing && <ListPager page={orderPage} total={monthOrders.length} onPage={setOrderPage} />}
          </div>
        </section>
      )}

      {recordPage?.path === 'deni' && (
      <section className="wallet-panel">
        <div className="wallet-panel-head">
          <div>
            <h2>Deni la vinywaji</h2>
            <p>{deniRows.filter(row => !row.is_paid).length} deni halijalipwa · pesa haziingii mauzo mpaka lilipwe</p>
          </div>
        </div>
        <div className="wallet-panel-body">
          <div className="table-wrapper">
            <table>
              <thead><tr><th>Tarehe</th><th>Mteja</th><th>Kiasi</th><th>Hali</th><th className="no-print">Lipa</th></tr></thead>
              <tbody>
                {monthDeni.length === 0 ? (
                  <tr><td colSpan={5}><div className="empty-state wallet-empty"><h3>Hakuna deni mwezi huu</h3></div></td></tr>
                ) : visibleRows(monthDeni, deniPage, printing).map(row => (
                  <tr key={row.id}>
                    <td>{formatDate(row.sold_on)}</td>
                    <td>{row.customer_name}</td>
                    <td>{formatTZS(Number(row.amount))}</td>
                    <td>{row.is_paid ? `Limelipwa ${row.paid_on ? formatDate(row.paid_on) : ''}` : 'Halijalipwa'}</td>
                    <td className="no-print">
                      {row.is_paid ? '—' : (
                        <button type="button" className="btn btn-secondary btn-sm" disabled={saving} onClick={() => void payDeni(row.id)}>Lipa</button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!printing && <ListPager page={deniPage} total={monthDeni.length} onPage={setDeniPage} />}
        </div>
      </section>
      )}

      {recordPage?.path === 'vilivyoharibika' && (
        <>
          <section className="wallet-panel no-print">
            <div className="wallet-panel-head">
              <div>
                <h2>Ongeza vinywaji vilivyoharibika</h2>
                <p>Chagua kinywaji kilichosajiliwa. Bei ya kuuza inaonekana yenyewe. Hasara inapunguzwa kwenye faida ya vinywaji ya mwezi wa tarehe hii.</p>
              </div>
            </div>
            <div className="wallet-panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="form-group">
                <label className="form-label">Kinywaji</label>
                <select className="form-control" value={damageKey} onChange={event => setDamageKey(event.target.value)}>
                  <option value="">Chagua</option>
                  {damageChoices.map(item => (
                    <option key={productKey(item.category, item.name)} value={productKey(item.category, item.name)}>
                      {item.name} · {item.remaining} vimebaki
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Idadi</label>
                <input className="form-control" type="number" min="1" value={damageQty} onChange={event => setDamageQty(event.target.value)} />
              </div>
              <div className="form-group">
                <label className="form-label">Bei ya kuuza</label>
                <input className="form-control" value={selectedDamage ? formatTZS(damageSell) : ''} readOnly placeholder="Inaonekana baada ya kuchagua kinywaji" />
              </div>
              <div className="form-group">
                <label className="form-label">Jumla</label>
                <input className="form-control" value={selectedDamage ? formatTZS(damageAmount) : ''} readOnly />
              </div>
              <div className="form-group">
                <label className="form-label">Tarehe</label>
                <input className="form-control" type="date" value={damageOn} onChange={event => setDamageOn(event.target.value)} />
              </div>
              <button type="button" className="btn btn-primary" disabled={saving} onClick={() => void saveDamage()}>
                {saving ? 'Inahifadhi...' : 'Hifadhi vilivyoharibika'}
              </button>
            </div>
          </section>

          <section className="wallet-panel">
            <div className="wallet-panel-head">
              <div>
                <h2>Vinywaji vilivyoharibika</h2>
                <p>Jumla ya mwezi: {formatTZS(monthDamageTotal)} · hasara hii imepunguzwa kwenye faida ya vinywaji ya mwezi huu</p>
              </div>
            </div>
            <div className="wallet-panel-body">
              <div className="table-wrapper">
                <table>
                  <thead>
                    <tr>
                      <th>Tarehe</th>
                      <th>Kinywaji</th>
                      <th>Idadi</th>
                      <th>Bei ya kuuza</th>
                      <th>Jumla</th>
                    </tr>
                  </thead>
                  <tbody>
                    {monthDamages.length === 0 ? (
                      <tr><td colSpan={5}><div className="empty-state wallet-empty"><h3>Hakuna vinywaji vilivyoharibika mwezi huu</h3></div></td></tr>
                    ) : visibleRows(monthDamages, damagePage, printing).map(row => (
                      <tr key={row.id}>
                        <td>{formatDate(row.damaged_on)}</td>
                        <td>{row.product_name}</td>
                        <td>{row.pieces}</td>
                        <td>{formatTZS(Number(row.sell_each))}</td>
                        <td>{formatTZS(Number(row.amount))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!printing && <ListPager page={damagePage} total={monthDamages.length} onPage={setDamagePage} />}
            </div>
          </section>
        </>
      )}

      {recordPage?.path === 'faida' && (
        <>
          <section className="wallet-panel no-print">
            <div className="wallet-panel-head">
              <div>
                <h2>Withdraw faida ya vinywaji</h2>
                <p>Kiasi hakiwezi kuzidi faida ya mwezi uliochagua. Wallet ya vinywaji pia inapungua.</p>
              </div>
            </div>
            <div className="wallet-panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="form-group">
                <label className="form-label">Mwezi</label>
                <input className="form-control" type="month" value={withdrawMonth} onChange={event => { setWithdrawMonth(event.target.value); setMonth(event.target.value); setWithdrawPage(0) }} />
              </div>
              <div className="form-group">
                <label className="form-label">Kiasi</label>
                <input className="form-control" type="number" min="1" value={withdrawAmount} onChange={event => setWithdrawAmount(event.target.value)} />
              </div>
              <div className="form-group">
                <label className="form-label">Maelezo</label>
                <input className="form-control" value={withdrawNote} onChange={event => setWithdrawNote(event.target.value)} placeholder="Andika maelezo" />
              </div>
              <p className="drink-note">
                Faida ya mwezi iliyobaki: <strong>{formatTZS(Math.max(0, withdrawProfitLeft))}</strong>. Wallet ya vinywaji: <strong>{formatTZS(sodaBalance)}</strong>. Unaweza kutoa hadi <strong>{formatTZS(withdrawRoom)}</strong>.
              </p>
              <button type="button" className="btn btn-primary" disabled={saving} onClick={() => void saveWithdraw()}>
                {saving ? 'Inahifadhi...' : 'Toa faida'}
              </button>
            </div>
          </section>

          <section className="wallet-panel">
            <div className="wallet-panel-head">
              <div>
                <h2>Faida iliyotolewa</h2>
                <p>Jumla ya mwezi: {formatTZS(formWithdrawn)}</p>
              </div>
            </div>
            <div className="wallet-panel-body">
              <div className="table-wrapper">
                <table>
                  <thead>
                    <tr>
                      <th>Tarehe</th>
                      <th>Mwezi</th>
                      <th>Maelezo</th>
                      <th>Kiasi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {formWithdrawals.length === 0 ? (
                      <tr><td colSpan={4}><div className="empty-state wallet-empty"><h3>Hakuna faida iliyotolewa mwezi huu</h3></div></td></tr>
                    ) : visibleRows(formWithdrawals, withdrawPage, printing).map(row => (
                      <tr key={row.id}>
                        <td>{formatDate(row.created_at)}</td>
                        <td>{row.profit_month}</td>
                        <td>{row.description}</td>
                        <td style={{ fontWeight: 700 }}>{formatTZS(Number(row.amount))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!printing && <ListPager page={withdrawPage} total={formWithdrawals.length} onPage={setWithdrawPage} />}
            </div>
          </section>
        </>
      )}

      {recordPage?.path === 'kopa' && (
        <>
          <section className="wallet-panel no-print">
            <div className="wallet-panel-head">
              <div>
                <h2>Weka pesa au kopa kutoka vinywaji</h2>
                <p>Weka pesa ili kuongeza wallet ya vinywaji. Kopa kunapunguza wallet, na mkopo ukishalipwa pesa zinarudi.</p>
              </div>
            </div>
            <div className="wallet-panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="drink-wallet-tabs">
                <button type="button" className={`btn ${kopaAction === 'deposit' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setKopaAction('deposit')}>Weka pesa</button>
                <button type="button" className={`btn ${kopaAction === 'borrow' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setKopaAction('borrow')}>Kopa</button>
              </div>
              {kopaAction === 'deposit' ? (
                <>
                  <div className="form-group">
                    <label className="form-label">Kiasi</label>
                    <input className="form-control" type="number" min="1" value={depositAmount} onChange={event => setDepositAmount(event.target.value)} />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Maelezo</label>
                    <input className="form-control" value={depositNote} onChange={event => setDepositNote(event.target.value)} placeholder="Andika maelezo" />
                  </div>
                  <p className="drink-note">
                    Wallet ya vinywaji: <strong>{formatTZS(sodaBalance)}</strong>. Pesa unazoweka zitaongezwa kwenye wallet hii.
                  </p>
                  <button type="button" className="btn btn-primary" disabled={saving} onClick={() => void saveDrinkDeposit()}>
                    {saving ? 'Inahifadhi...' : 'Weka pesa'}
                  </button>
                </>
              ) : (
                <>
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
                  <p className="drink-note">
                    Wallet ya vinywaji: <strong>{formatTZS(Math.max(0, sodaBalance))}</strong>. Unaweza kukopa hadi <strong>{formatTZS(Math.max(0, sodaBalance))}</strong>.
                  </p>
                  <button type="button" className="btn btn-primary" disabled={saving} onClick={() => void saveDrinkLoan()}>
                    {saving ? 'Inahifadhi...' : 'Kopa'}
                  </button>
                </>
              )}
            </div>
          </section>

          <section className="wallet-panel">
            <div className="wallet-panel-head">
              <div>
                <h2>Pesa zilizowekwa</h2>
                <p>Jumla ya mwezi: {formatTZS(monthDepositTotal)}</p>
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
                    </tr>
                  </thead>
                  <tbody>
                    {monthDeposits.length === 0 ? (
                      <tr><td colSpan={3}><div className="empty-state wallet-empty"><h3>Hakuna pesa zilizowekwa mwezi huu</h3></div></td></tr>
                    ) : visibleRows(monthDeposits, depositPage, printing).map(row => (
                      <tr key={row.id}>
                        <td>{formatDate(row.created_at)}</td>
                        <td>{row.description}</td>
                        <td style={{ fontWeight: 700 }}>{formatTZS(Number(row.amount))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!printing && <ListPager page={depositPage} total={monthDeposits.length} onPage={setDepositPage} />}
            </div>
          </section>

          <section className="wallet-panel">
            <div className="wallet-panel-head">
              <div>
                <h2>Mikopo ya vinywaji</h2>
                <p>Deni lisilolipwa: {formatTZS(drinkLoans.filter(row => !row.is_paid).reduce((sum, row) => sum + Number(row.amount), 0))}</p>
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
                    {drinkLoans.length === 0 ? (
                      <tr><td colSpan={5}><div className="empty-state wallet-empty"><h3>Hakuna mkopo bado</h3></div></td></tr>
                    ) : visibleRows(drinkLoans, loanPage, printing).map(row => (
                      <tr key={row.id}>
                        <td>{formatDate(row.loan_date)}</td>
                        <td>{row.description}</td>
                        <td style={{ fontWeight: 700 }}>{formatTZS(Number(row.amount))}</td>
                        <td>{row.is_paid ? `Limelipwa ${row.paid_on ? formatDate(row.paid_on) : ''}` : 'Halijalipwa'}</td>
                        <td className="no-print">
                          {row.is_paid ? '—' : (
                            <button type="button" className="btn btn-secondary btn-sm" disabled={saving} onClick={() => void payDrinkLoan(row.id)}>Lipa deni</button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!printing && <ListPager page={loanPage} total={drinkLoans.length} onPage={setLoanPage} />}
            </div>
          </section>
        </>
      )}

      {modal && (
        <div className="modal-overlay no-print">
          <div className="modal" style={{ maxWidth: 520, maxHeight: '92vh', overflowY: 'auto' }}>
            <div className="modal-header">
              <h2 style={{ fontSize: '1.05rem' }}>
                {modal === 'stock' ? `Stock · ${selectedCategory.label}` : modal === 'sale' ? 'Mauzo ya kila siku' : modal === 'wallet' ? 'Wallet ya vinywaji' : 'Oda ya vinywaji'}
              </h2>
              <button className="btn btn-ghost btn-icon" onClick={() => setModal(null)}><X size={20} /></button>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {modal === 'stock' && (
                <>
                  <p className="drink-note">Stock iliyobaki: <strong>{categoryRemaining} vipande</strong></p>
                  <div className="drink-wallet-tabs">
                    <button type="button" className={`btn ${stockAction === 'add' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setStockAction('add')}>Ongeza stock</button>
                    <button type="button" className={`btn ${stockAction === 'remove' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setStockAction('remove')}>Ondoa stock</button>
                  </div>
                  {category === 'OTHER' && stockAction === 'add' && (
                    <div className="form-group">
                      <label className="form-label">Jina la bidhaa</label>
                      <input className="form-control" value={otherName} onChange={event => setOtherName(event.target.value)} placeholder="Andika jina" />
                    </div>
                  )}
                  {category === 'OTHER' && stockAction === 'remove' && (
                    <div className="form-group">
                      <label className="form-label">Bidhaa</label>
                      <select className="form-control" value={otherName} onChange={event => setOtherName(event.target.value)}>
                        <option value="">Chagua</option>
                        {removeChoices.map(item => (
                          <option key={productKey(item.category, item.name)} value={item.name}>{item.name} · {item.remaining} vimebaki</option>
                        ))}
                      </select>
                    </div>
                  )}
                  <div className="form-group">
                    <label className="form-label">{stockAction === 'add' ? 'Ongeza kwa' : 'Ondoa kwa'}</label>
                    <select className="form-control" value={packKind} onChange={event => setPackKind(event.target.value as PackKind)}>
                      <option value={selectedCategory.pack}>{selectedCategory.packLabel} · vipande {selectedCategory.size}</option>
                      <option value="ONE">Moja moja</option>
                    </select>
                  </div>
                  <div className="form-group">
                    <label className="form-label">{packKind === 'ONE' ? 'Idadi ya vipande' : `Idadi ya ${selectedCategory.packLabel.toLowerCase()}`}</label>
                    <input className="form-control" type="number" min="1" value={packCount} onChange={event => setPackCount(event.target.value)} />
                  </div>
                  {stockAction === 'add' && (
                    <>
                      <div className="form-group">
                        <label className="form-label">Bei ya ununuzi kwa vyote</label>
                        <input className="form-control" type="number" min="0" value={buyTotal} onChange={event => setBuyTotal(event.target.value)} />
                      </div>
                      <div className="form-group">
                        <label className="form-label">Bei ya kuuza kwa kila kimoja</label>
                        <input className="form-control" type="number" min="0" value={sellEach} onChange={event => setSellEach(event.target.value)} />
                      </div>
                    </>
                  )}
                  <div className="form-group">
                    <label className="form-label">Tarehe</label>
                    <input className="form-control" type="date" value={occurredOn} onChange={event => setOccurredOn(event.target.value)} />
                  </div>
                  {stockAction === 'remove' && (
                    <p className="drink-note">Kuondoa stock kunapunguza vipande vilivyobaki. Rekodi itaonekana kwenye rekodi za kuondoa stock. Pesa za mauzo zinaandikwa kwenye mauzo ya kila siku.</p>
                  )}
                </>
              )}

              {modal === 'sale' && (
                <>
                  <div className="drink-wallet-tabs">
                    <button type="button" className={`btn ${saleKind === 'cash' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setSaleKind('cash')}>Taslimu</button>
                    <button type="button" className={`btn ${saleKind === 'deni' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setSaleKind('deni')}>Deni</button>
                  </div>
                  {saleKind === 'deni' && (
                    <div className="form-group">
                      <label className="form-label">Jina la mteja</label>
                      <input className="form-control" value={deniName} onChange={event => setDeniName(event.target.value)} placeholder="Andika jina" />
                    </div>
                  )}
                  <div className="form-group">
                    <label className="form-label">{saleKind === 'deni' ? 'Kiasi cha deni' : 'Kiasi cha mauzo'}</label>
                    <input className="form-control" type="number" min="1" value={saleAmount} onChange={event => setSaleAmount(event.target.value)} placeholder="Weka pesa tu" />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Tarehe</label>
                    <input className="form-control" type="date" value={soldOn} onChange={event => setSoldOn(event.target.value)} />
                  </div>
                  <p className="drink-note">
                    Pesa zinazoruhusiwa sasa: <strong>{formatTZS(saleRoom)}</strong>. Kikomo ni thamani ya kuuza ya stock iliyoondolewa, pungufu mauzo na deni vilivyorekodiwa.
                  </p>
                  <p className="drink-note">
                    {saleKind === 'deni'
                      ? 'Deni halihifadhiwi kwenye mauzo ya mwezi mpaka mteja alipe.'
                      : 'Andika jumla ya pesa na tarehe. Stock inapunguzwa unapoondoa bidhaa kwenye kadi ya kinywaji.'}
                  </p>
                </>
              )}

              {modal === 'wallet' && (
                <>
                  <p className="drink-note">Salio la wallet ya vinywaji: <strong>{formatTZS(sodaBalance)}</strong>. Wallet kuu: <strong>{formatTZS(mainBalance)}</strong>.</p>
                  <div className="drink-wallet-tabs">
                    {(['deposit', 'borrow', 'repay'] as const).map(action => (
                      <button key={action} type="button" className={`btn ${walletAction === action ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setWalletAction(action)}>
                        {action === 'deposit' ? 'Weka pesa' : action === 'borrow' ? 'Kopa kutoka wallet' : 'Rudisha mkopo'}
                      </button>
                    ))}
                  </div>
                  <div className="form-group">
                    <label className="form-label">Kiasi</label>
                    <input className="form-control" type="number" min="1" value={walletAmount} onChange={event => setWalletAmount(event.target.value)} />
                  </div>
                  {walletAction !== 'repay' && (
                    <div className="form-group">
                      <label className="form-label">Maelezo</label>
                      <input className="form-control" value={walletNote} onChange={event => setWalletNote(event.target.value)} placeholder="Andika maelezo" />
                    </div>
                  )}
                  <div className="drink-wallet-tx-head">
                    <div>
                      <strong>Miamala</strong>
                      <p>{monthWallet.length} muamala mwezi huu · mistari 3</p>
                    </div>
                    <PanelToggle open={walletTxOpen} label="miamala ya wallet ya vinywaji" onClick={() => setWalletTxOpen(open => !open)} />
                  </div>
                  {walletTxOpen && (
                    <>
                      <div className="table-wrapper">
                        <table>
                          <thead><tr><th>Tarehe</th><th>Aina</th><th>Maelezo</th><th>Kiasi</th></tr></thead>
                          <tbody>
                            {monthWallet.length === 0 ? (
                              <tr><td colSpan={4}>Hakuna muamala mwezi huu</td></tr>
                            ) : pageRows(monthWallet, walletPage, 3).map(row => (
                              <tr key={row.id}>
                                <td>{formatDate(row.created_at)}</td>
                                <td>{WALLET_LABEL[row.kind]}</td>
                                <td>{row.description}</td>
                                <td>{formatTZS(Number(row.amount))}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      <ListPager page={walletPage} total={monthWallet.length} onPage={setWalletPage} size={3} />
                    </>
                  )}
                </>
              )}

              {modal === 'order' && (
                <>
                  <div className="form-group">
                    <label className="form-label">Jina la kinywaji</label>
                    <input className="form-control" value={orderName} onChange={event => setOrderName(event.target.value)} placeholder="Mfano: Soda" list="drink-names" />
                    <datalist id="drink-names">
                      {products.map(item => <option key={productKey(item.category, item.name)} value={item.name} />)}
                    </datalist>
                  </div>
                  <div className="form-group">
                    <label className="form-label">Kifurushi</label>
                    <select className="form-control" value={orderPack} onChange={event => setOrderPack(event.target.value as 'CRETE' | 'CARTON')}>
                      <option value="CRETE">Crete · vipande 24</option>
                      <option value="CARTON">Carton · vipande 12</option>
                    </select>
                  </div>
                  <div className="form-group">
                    <label className="form-label">Idadi</label>
                    <input className="form-control" type="number" min="1" value={orderCount} onChange={event => setOrderCount(event.target.value)} />
                  </div>
                  <p className="drink-note">
                    Vipande {orderPieces || 0} · gharama {formatTZS(orderTotal || 0)}. Wallet ya vinywaji ina {formatTZS(sodaBalance)}.
                  </p>
                  {orderHint && <p className="drink-warn">{orderHint} Unaweza kuweka pesa au kukopa kutoka wallet.</p>}
                </>
              )}
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-secondary" onClick={() => setModal(null)}>Funga</button>
              {modal === 'stock' && <button type="button" className="btn btn-primary" disabled={saving} onClick={() => void saveStock()}>{saving ? 'Inahifadhi...' : stockAction === 'add' ? 'Ongeza stock' : 'Ondoa stock'}</button>}
              {modal === 'sale' && <button type="button" className="btn btn-primary" disabled={saving} onClick={() => void saveSale()}>{saving ? 'Inahifadhi...' : saleKind === 'deni' ? 'Hifadhi deni' : 'Hifadhi mauzo'}</button>}
              {modal === 'wallet' && <button type="button" className="btn btn-primary" disabled={saving} onClick={() => void saveWallet()}>{saving ? 'Inahifadhi...' : 'Tekeleza'}</button>}
              {modal === 'order' && (
                <>
                  {orderHint && <button type="button" className="btn btn-secondary" onClick={() => { setWalletAction('borrow'); setWalletPage(0); setWalletTxOpen(true); setModal('wallet') }}>Kopa au weka pesa</button>}
                  <button type="button" className="btn btn-primary" disabled={saving} onClick={() => void saveOrder()}>{saving ? 'Inatuma...' : 'Lipa oda'}</button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
