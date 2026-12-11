import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import { supabase } from '../../lib/supabase'
import { formatTZS, formatDateTime } from '../../lib/utils'
import { ShoppingCart } from 'lucide-react'

interface SaleRow {
  id: string
  product_name: string
  quantity: number
  line_total: number
  created_at: string
  receipt_id: string
  receipt_number: string
}

export function SalesPage() {
  const { activeBusiness, activeBranch } = useAuth()
  const [rows, setRows] = useState<SaleRow[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (activeBusiness) loadSales()
  }, [activeBusiness?.id, activeBranch?.id])

  async function loadSales() {
    setLoading(true)
    let query = supabase
      .from('receipts')
      .select('id, receipt_number, created_at, items:receipt_items(id, product_name, quantity, line_total)')
      .eq('business_id', activeBusiness!.id)
      .eq('status', 'COMPLETED')
      .order('created_at', { ascending: false })
      .limit(150)

    if (activeBranch) query = query.eq('branch_id', activeBranch.id)

    const { data, error } = await query
    if (error) console.error(error)
    const lines: SaleRow[] = []
    for (const receipt of data ?? []) {
      for (const item of (receipt as any).items ?? []) {
        lines.push({
          id: item.id,
          product_name: item.product_name,
          quantity: item.quantity,
          line_total: item.line_total,
          created_at: receipt.created_at,
          receipt_id: receipt.id,
          receipt_number: receipt.receipt_number,
        })
      }
    }
    setRows(lines)
    setLoading(false)
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Mauzo</h1>
          <p className="page-subtitle">Bidhaa zote zilizouzwa, moja kwa moja kutoka kwenye risiti</p>
        </div>
      </div>

      <div className="table-wrapper">
        <table>
          <thead>
            <tr>
              <th>Tarehe</th>
              <th>Bidhaa</th>
              <th>Idadi</th>
              <th>Kiasi</th>
              <th>Risiti</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              [...Array(6)].map((_, i) => (
                <tr key={i}>
                  {[...Array(5)].map((_, j) => (
                    <td key={j}><div className="skeleton skeleton-text" /></td>
                  ))}
                </tr>
              ))
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={5}>
                  <div className="empty-state" style={{ padding: '40px 0' }}>
                    <div className="empty-state-icon"><ShoppingCart size={28} /></div>
                    <h3>Hakuna mauzo</h3>
                    <p>Bidhaa zitakazoouzwa zitaonekana hapa peke yake</p>
                  </div>
                </td>
              </tr>
            ) : rows.map(row => (
              <tr key={row.id}>
                <td style={{ fontSize: '0.8125rem' }}>{formatDateTime(row.created_at)}</td>
                <td style={{ fontWeight: 650 }}>{row.product_name}</td>
                <td>{row.quantity}</td>
                <td style={{ fontWeight: 700 }}>{formatTZS(row.line_total)}</td>
                <td>
                  <Link to={`/risiti/${row.receipt_id}`} style={{ fontFamily: 'monospace', fontWeight: 700, color: 'var(--color-brand)' }}>
                    {row.receipt_number}
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
