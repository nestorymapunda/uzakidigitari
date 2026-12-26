import { useEffect, useState, type FormEvent } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import { supabase } from '../../lib/supabase'
import { formatDate, formatDateTime } from '../../lib/utils'
import { BookMarked, Eye, EyeOff, Shield, Search, Trash2, X } from 'lucide-react'
import toast from 'react-hot-toast'
import { ListPager, pageRows } from '../../components/ListPager'

const ACTION_COLORS: Record<string, string> = {
  SALE_CREATED: '#0A5C45',
  RECEIPT_VOIDED: '#DC2626',
  TRANSFER_APPROVED: '#2563EB',
  TRANSFER_RECEIVED: '#0F766E',
  PRICE_CHANGED: '#D97706',
  PRODUCT_ADDED: '#059669',
  PRODUCT_DELETED: '#DC2626',
  EXPENSE_RECORDED: '#F59E0B',
}

interface OwnerNote {
  id: string
  note_date: string
  body: string
  is_hidden: boolean
  created_at: string
}

function localDay(value: string) {
  const date = new Date(value)
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function AuditPage() {
  const { activeBusiness, user, myMembership } = useAuth()
  const [logs, setLogs] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const [deleting, setDeleting] = useState(false)
  const [page, setPage] = useState(0)

  const [notesOpen, setNotesOpen] = useState(false)
  const [notes, setNotes] = useState<OwnerNote[]>([])
  const [notesLoading, setNotesLoading] = useState(false)
  const [showHidden, setShowHidden] = useState(false)
  const [noteDate, setNoteDate] = useState(() => localDay(new Date().toISOString()))
  const [noteBody, setNoteBody] = useState('')
  const [savingNote, setSavingNote] = useState(false)

  const isOwner = myMembership?.role === 'OWNER_ADMIN'

  const rangeReady = Boolean(fromDate && toDate && fromDate <= toDate)

  useEffect(() => {
    if (activeBusiness) loadLogs()
  }, [activeBusiness?.id, fromDate, toDate])

  async function loadLogs() {
    setLoading(true)
    let query = supabase
      .from('audit_logs')
      .select('*')
      .eq('business_id', activeBusiness!.id)
      .order('created_at', { ascending: false })
    if (fromDate && toDate && fromDate <= toDate) {
      const start = new Date(`${fromDate}T00:00:00`)
      const end = new Date(`${toDate}T23:59:59.999`)
      query = query.gte('created_at', start.toISOString()).lte('created_at', end.toISOString())
    } else {
      query = query.limit(100)
    }
    const { data, error } = await query
    if (error) {
      setLogs([])
      setLoading(false)
      return
    }
    const rows = data ?? []
    const userIds = [...new Set(rows.map(row => row.user_id).filter(Boolean))]
    const nameById: Record<string, string> = {}
    if (userIds.length > 0) {
      const { data: profiles } = await supabase.from('profiles').select('id, full_name').in('id', userIds)
      for (const person of profiles ?? []) nameById[person.id] = person.full_name || ''
    }
    setLogs(rows.map(row => ({ ...row, actor_name: row.new_data?.actor_name || nameById[row.user_id] || '' })))
    setLoading(false)
  }

  async function deleteSelectedRange() {
    if (!rangeReady || !activeBusiness || !isOwner) return
    if (!confirm(`Futa rekodi zote za ukaguzi kuanzia ${formatDate(fromDate)} hadi ${formatDate(toDate)}?`)) return
    setDeleting(true)
    const { data, error } = await supabase.rpc('fn_delete_audit_logs_for_range', {
      p_business_id: activeBusiness.id,
      p_from: fromDate,
      p_to: toDate,
    })
    setDeleting(false)
    if (error) {
      toast.error(error.message || 'Imeshindwa kufuta rekodi')
      return
    }
    toast.success(`${data ?? 0} rekodi zimefutwa`)
    loadLogs()
  }

  async function loadNotes() {
    if (!activeBusiness) return
    setNotesLoading(true)
    const { data, error } = await supabase
      .from('owner_notes')
      .select('id, note_date, body, is_hidden, created_at')
      .eq('business_id', activeBusiness.id)
      .order('note_date', { ascending: false })
      .order('created_at', { ascending: false })
    setNotesLoading(false)
    if (error) {
      toast.error('Imeshindwa kupakia kumbukumbu')
      return
    }
    setNotes(data ?? [])
  }

  function openNotes() {
    setNotesOpen(true)
    void loadNotes()
  }

  async function saveNote(event: FormEvent) {
    event.preventDefault()
    const body = noteBody.trim()
    if (!body || !noteDate || !activeBusiness || !user) return
    setSavingNote(true)
    const { error } = await supabase.from('owner_notes').insert({
      business_id: activeBusiness.id,
      note_date: noteDate,
      body,
      created_by: user.id,
    })
    setSavingNote(false)
    if (error) {
      toast.error('Kumbukumbu haijahifadhiwa')
      return
    }
    setNoteBody('')
    toast.success('Kumbukumbu imehifadhiwa')
    loadNotes()
  }

  async function toggleNote(note: OwnerNote) {
    const { error } = await supabase.from('owner_notes').update({ is_hidden: !note.is_hidden }).eq('id', note.id)
    if (error) toast.error('Imeshindwa kubadilisha kumbukumbu')
    else setNotes(current => current.map(item => item.id === note.id ? { ...item, is_hidden: !item.is_hidden } : item))
  }

  async function deleteNote(note: OwnerNote) {
    if (!confirm('Futa kumbukumbu hii?')) return
    const { error } = await supabase.from('owner_notes').delete().eq('id', note.id)
    if (error) toast.error('Imeshindwa kufuta kumbukumbu')
    else setNotes(current => current.filter(item => item.id !== note.id))
  }

  const filtered = logs.filter(l =>
    l.action.toLowerCase().includes(search.toLowerCase()) ||
    (l.actor_name ?? '').toLowerCase().includes(search.toLowerCase()) ||
    (l.new_data?.summary ?? '').toLowerCase().includes(search.toLowerCase()) ||
    (l.table_name ?? '').toLowerCase().includes(search.toLowerCase())
  )
  const visibleNotes = showHidden ? notes : notes.filter(note => !note.is_hidden)

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Ukaguzi wa Mfumo</h1>
          <p className="page-subtitle">
            {rangeReady ? `Rekodi kuanzia ${formatDate(fromDate)} hadi ${formatDate(toDate)}` : 'Rekodi ya vitendo vyote vya mfumo (100 vya hivi karibuni)'}
          </p>
        </div>
        {isOwner && (
          <button className="btn btn-primary" type="button" onClick={openNotes}>
            <BookMarked size={16} /> Kumbukumbu
          </button>
        )}
      </div>

      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 20 }}>
        <div style={{ position: 'relative', flex: '1 1 240px', maxWidth: 400 }}>
          <Search size={15} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--color-text-muted)' }} />
          <input className="form-control" placeholder="Tafuta kitendo, mtumiaji..." style={{ paddingLeft: 34 }}
            value={search} onChange={e => { setSearch(e.target.value); setPage(0) }} />
        </div>
        <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>
          Kuanzia
          <input className="form-control" type="date" value={fromDate} onChange={event => { setFromDate(event.target.value); setPage(0) }} aria-label="Tarehe ya kuanzia" style={{ width: 160 }} />
        </label>
        <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>
          Mpaka
          <input className="form-control" type="date" value={toDate} onChange={event => { setToDate(event.target.value); setPage(0) }} aria-label="Tarehe ya mwisho" style={{ width: 160 }} />
        </label>
        {(fromDate || toDate) && (
          <button className="btn btn-ghost" type="button" onClick={() => { setFromDate(''); setToDate('') }}>Ondoa kichujio</button>
        )}
        {rangeReady && isOwner && (
          <button className="btn btn-danger" type="button" disabled={deleting} onClick={deleteSelectedRange}>
            <Trash2 size={15} /> Futa rekodi za muda huu
          </button>
        )}
        {fromDate && toDate && fromDate > toDate && (
          <span style={{ color: 'var(--color-danger)', fontSize: '0.8rem' }}>Tarehe ya kuanzia iwe kabla ya tarehe ya mwisho</span>
        )}
      </div>

      <div className="table-wrapper">
        <table>
          <thead>
            <tr>
              <th>Tarehe</th>
              <th>Kitendo</th>
              <th>Mtumiaji</th>
              <th>Maelezo</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              [...Array(8)].map((_, i) => (
                <tr key={i}>{[...Array(4)].map((_, j) => <td key={j}><div className="skeleton skeleton-text" /></td>)}</tr>
              ))
            ) : filtered.length === 0 ? (
              <tr>
                <td colSpan={4}>
                  <div className="empty-state" style={{ padding: '40px 0' }}>
                    <div className="empty-state-icon"><Shield size={28} /></div>
                    <h3>Hakuna rekodi za ukaguzi</h3>
                    <p>{rangeReady ? 'Hakuna kitu kilichorekodiwa katika muda huu' : 'Vitendo vya mfumo vitaonekana hapa'}</p>
                  </div>
                </td>
              </tr>
            ) : pageRows(filtered, page).map(l => (
              <tr key={l.id}>
                <td style={{ fontSize: '0.8125rem', whiteSpace: 'nowrap' }}>{formatDateTime(l.created_at)}</td>
                <td>
                  <span style={{
                    padding: '2px 8px', borderRadius: 100, fontSize: '0.75rem', fontWeight: 600,
                    background: (ACTION_COLORS[l.action] ?? '#6B7280') + '20',
                    color: ACTION_COLORS[l.action] ?? '#6B7280',
                    fontFamily: 'monospace',
                  }}>
                    {l.action}
                  </span>
                </td>
                <td style={{ fontSize: '0.8125rem' }}>{l.actor_name || 'Mfumo'}</td>
                <td style={{ fontSize: '0.8125rem', maxWidth: 420 }}>{l.new_data?.summary || l.table_name || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!loading && <ListPager page={page} total={filtered.length} onPage={setPage} />}

      {notesOpen && (
        <div className="modal-overlay" onClick={() => setNotesOpen(false)}>
          <div className="modal" style={{ maxWidth: 560, maxHeight: '88vh', overflow: 'auto' }} onClick={event => event.stopPropagation()}>
            <div className="modal-header">
              <h2 style={{ fontSize: '1.1rem', display: 'flex', alignItems: 'center', gap: 8 }}>
                <BookMarked size={18} /> Kumbukumbu
              </h2>
              <button className="btn btn-ghost btn-icon" type="button" onClick={() => setNotesOpen(false)}><X size={18} /></button>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <form onSubmit={saveNote} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div className="form-group">
                  <label className="form-label">Tarehe</label>
                  <input className="form-control" type="date" required value={noteDate} onChange={event => setNoteDate(event.target.value)} />
                </div>
                <div className="form-group">
                  <label className="form-label">Maelezo</label>
                  <textarea className="form-control" rows={3} required maxLength={2000} placeholder="Andika kumbukumbu ya tarehe hii..." value={noteBody} onChange={event => setNoteBody(event.target.value)} />
                </div>
                <button className="btn btn-primary" type="submit" disabled={savingNote || !noteBody.trim()}>Hifadhi</button>
              </form>

              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.85rem' }}>
                <input type="checkbox" checked={showHidden} onChange={event => setShowHidden(event.target.checked)} />
                Onyesha zilizofichwa
              </label>

              {notesLoading ? (
                <p style={{ color: 'var(--color-text-muted)' }}>Inapakia...</p>
              ) : visibleNotes.length === 0 ? (
                <p style={{ color: 'var(--color-text-muted)' }}>Hakuna kumbukumbu bado</p>
              ) : visibleNotes.map(note => (
                <div key={note.id} className="card" style={{ padding: 12, opacity: note.is_hidden ? 0.55 : 1 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginBottom: 6 }}>
                    <strong>{formatDate(note.note_date)}</strong>
                    <span style={{ display: 'flex', gap: 6 }}>
                      <button className="btn btn-ghost btn-sm" type="button" onClick={() => toggleNote(note)}>
                        {note.is_hidden ? <><Eye size={14} /> Onyesha</> : <><EyeOff size={14} /> Ficha</>}
                      </button>
                      <button className="btn btn-ghost btn-sm" type="button" onClick={() => deleteNote(note)} style={{ color: 'var(--color-danger)' }}>
                        <Trash2 size={14} /> Futa
                      </button>
                    </span>
                  </div>
                  <p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{note.body}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
