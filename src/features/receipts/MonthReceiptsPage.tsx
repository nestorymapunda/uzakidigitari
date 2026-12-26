import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import { supabase } from '../../lib/supabase'
import { formatDateTime, formatTZS } from '../../lib/utils'
import { ExternalLink, Percent, Receipt } from 'lucide-react'
import { ListPager, pageRows } from '../../components/ListPager'

type Kind = 'deni' | 'punguzo'

interface Row {
  id: string
  receipt_number: string
  created_at: string
  total: number
  discount: number
  deni_amount: number
  deni_paid: number
  payment_method: string
  customer?: { name: string } | null
  items?: { product_name: string; quantity: number; line_total: number }[]
}

function monthBounds(month: string) {
  const start = new Date(`${month}-01T00:00:00`)
  const end = new Date(start.getFullYear(), start.getMonth() + 1, 1)
  return { start: start.toISOString(), end: end.toISOString() }
}

export function MonthReceiptsPage({ kind }: { kind: Kind }) {
  const { activeBusiness, activeBranch } = useAuth()
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7))
  const [rows, setRows] = useState<Row[]>([])
  const [loading, setLoading] = useState(true)
  const [page, setPage] = useState(0)

  const isDeni = kind === 'deni'
  const title = isDeni ? 'Risiti za deni' : 'Risiti za punguzo'

  useEffect(() => {
    if (activeBusiness) {
      setPage(0)
      void load()
    }
  }, [activeBusiness?.id, activeBranch?.id, month, kind])

  async function load() {
    setLoading(true)
    const { start, end } = monthBounds(month)
    let query = supabase
      .from('receipts')
      .select('id, receipt_number, created_at, total, discount, deni_amount, deni_paid, payment_method, customer:customers(name), items:receipt_items(product_name, quantity, line_total)')
      .eq('business_id', activeBusiness!.id)
      .eq('status', 'COMPLETED')
      .gte('created_at', start)
      .lt('created_at', end)
      .order('created_at', { ascending: false })

    if (activeBranch) query = query.eq('branch_id', activeBranch.id)
    if (isDeni) query = query.or('payment_method.eq.DENI,deni_amount.gt.0')
    else query = query.neq('discount', 0)

    const { data } = await query
    setRows((data ?? []) as unknown as Row[])
    setLoading(false)
  }

  const receiptTotal = rows.reduce((sum, row) => sum + Number(row.total || 0), 0)
  const deniTotal = rows.reduce((sum, row) => sum + Number(row.deni_amount || (row.payment_method === 'DENI' ? row.total : 0)), 0)
  const discountTotal = rows.reduce((sum, row) => sum + Number(row.discount || 0), 0)
  const productTotal = rows.reduce((sum, row) => sum + (row.items ?? []).reduce((lineSum, item) => lineSum + Number(item.line_total || 0), 0), 0)

  function deniDue(row: Row) {
    return Number(row.deni_amount || (row.payment_method === 'DENI' ? row.total : 0))
  }

  function deniStatus(row: Row) {
    const due = deniDue(row)
    const paid = Number(row.deni_paid || 0)
    if (due > 0 && paid >= due) return { label: 'Imelipwa', tone: 'badge-success' }
    if (paid > 0) return { label: 'Imelipwa sehemu', tone: 'badge-warning' }
    return { label: 'Haijalipwa', tone: 'badge-danger' }
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">{title}</h1>
          <p className="page-subtitle">{activeBranch?.name ?? 'Tawi'} · risiti za mwezi uliochaguliwa</p>
        </div>
        <label className="month-picker">
          Mwezi
          <input className="form-control" type="month" value={month} onChange={event => setMonth(event.target.value)} />
        </label>
      </div>

      <div className={`receipt-month-card ${isDeni ? 'is-deni' : 'is-discount'}`}>
        <div>
          <div className="receipt-month-kicker">{isDeni ? 'Jumla ya deni' : 'Jumla ya punguzo'}</div>
          <div className="receipt-month-value">{loading ? '—' : formatTZS(isDeni ? deniTotal : discountTotal)}</div>
        </div>
        <div>
          <div className="receipt-month-kicker">Jumla ya risiti</div>
          <div className="receipt-month-side">{loading ? '—' : formatTZS(receiptTotal)}</div>
        </div>
        <div>
          <div className="receipt-month-kicker">Bidhaa zilizouzwa</div>
          <div className="receipt-month-side">{loading ? '—' : formatTZS(productTotal)}</div>
        </div>
        <div>
          <div className="receipt-month-kicker">Idadi ya risiti</div>
          <div className="receipt-month-side">{loading ? '—' : rows.length}</div>
        </div>
      </div>

      <div className="table-wrapper">
        <table>
          <thead>
            <tr>
              <th>Tarehe</th>
              <th>Risiti</th>
              <th>Mteja</th>
              <th>Bidhaa</th>
              <th>{isDeni ? 'Deni' : 'Punguzo'}</th>
              {isDeni && <th>Hali</th>}
              <th>Jumla ya risiti</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              [...Array(4)].map((_, i) => (
                <tr key={i}>{[...Array(isDeni ? 8 : 7)].map((_, j) => <td key={j}><div className="skeleton skeleton-text" /></td>)}</tr>
              ))
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={isDeni ? 8 : 7}>
                  <div className="empty-state" style={{ padding: '36px 0' }}>
                    <div className="empty-state-icon">{isDeni ? <Receipt size={28} /> : <Percent size={28} />}</div>
                    <h3>Hakuna {title.toLowerCase()} mwezi huu</h3>
                  </div>
                </td>
              </tr>
            ) : pageRows(rows, page).map(row => (
              <tr key={row.id}>
                <td style={{ fontSize: '0.8125rem' }}>{formatDateTime(row.created_at)}</td>
                <td style={{ fontFamily: 'monospace', fontWeight: 700 }}>{row.receipt_number}</td>
                <td>{row.customer?.name ?? 'Mgeni'}</td>
                <td style={{ fontSize: '0.8125rem' }}>
                  {(row.items ?? []).map(item => `${item.product_name} · ${item.quantity}`).join(', ') || '—'}
                </td>
                <td style={{ fontWeight: 800, color: isDeni ? '#9A3412' : '#0F766E' }}>
                  {formatTZS(isDeni ? deniDue(row) : row.discount)}
                </td>
                {isDeni && (
                  <td>
                    <span className={`badge ${deniStatus(row).tone}`}>{deniStatus(row).label}</span>
                  </td>
                )}
                <td style={{ fontWeight: 700 }}>{formatTZS(row.total)}</td>
                <td>
                  <Link to={`/risiti/${row.id}`} className="btn btn-ghost btn-sm btn-icon" title="Tazama">
                    <ExternalLink size={15} />
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!loading && <ListPager page={page} total={rows.length} onPage={setPage} />}
    </div>
  )
}
