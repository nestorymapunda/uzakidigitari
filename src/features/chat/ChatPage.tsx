import { useEffect, useState, type FormEvent } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import { supabase } from '../../lib/supabase'
import { formatDateTime } from '../../lib/utils'
import { MessageCircle, Send, Trash2 } from 'lucide-react'
import toast from 'react-hot-toast'

interface Person {
  user_id: string
  role: string
  name: string
}

interface StaffMessage {
  id: string
  sender_id: string
  recipient_id: string
  body: string
  created_at: string
}

export function ChatPage() {
  const { user, activeBusiness, profile } = useAuth()
  const [people, setPeople] = useState<Person[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [messages, setMessages] = useState<StaffMessage[]>([])
  const [draft, setDraft] = useState('')
  const [loadingPeople, setLoadingPeople] = useState(true)
  const [sending, setSending] = useState(false)

  const me = user?.id ?? ''
  const selected = people.find(person => person.user_id === selectedId) ?? null

  useEffect(() => {
    if (!activeBusiness || !me) return
    let cancelled = false
    setLoadingPeople(true)
    supabase
      .from('business_members')
      .select('user_id, role, profiles(full_name)')
      .eq('business_id', activeBusiness.id)
      .eq('is_active', true)
      .then(({ data, error }) => {
        if (cancelled) return
        if (error) toast.error('Imeshindwa kupakia watu wa mazungumzo')
        const list = (data ?? [])
          .filter((row: { user_id: string }) => row.user_id !== me)
          .map((row: { user_id: string; role: string; profiles?: { full_name?: string | null } | { full_name?: string | null }[] | null }) => {
            const profileRow = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles
            return {
              user_id: row.user_id,
              role: row.role,
              name: profileRow?.full_name || 'Mtumiaji',
            }
          })
        setPeople(list)
        setLoadingPeople(false)
      })
    return () => { cancelled = true }
  }, [activeBusiness?.id, me])

  useEffect(() => {
    if (!activeBusiness || !me || !selectedId) {
      setMessages([])
      return
    }
    let cancelled = false
    async function loadThread() {
      const [{ data, error }, { data: hidden }] = await Promise.all([
        supabase
          .from('staff_messages')
          .select('id, sender_id, recipient_id, body, created_at')
          .eq('business_id', activeBusiness!.id)
          .or(`and(sender_id.eq.${me},recipient_id.eq.${selectedId}),and(sender_id.eq.${selectedId},recipient_id.eq.${me})`)
          .order('created_at', { ascending: true })
          .limit(300),
        supabase.from('staff_message_hides').select('message_id').eq('user_id', me),
      ])
      if (cancelled) return
      if (error) {
        toast.error('Mazungumzo hayajajiandaa bado. Endesha sasisho la hifadhidata.')
        setMessages([])
        return
      }
      const hiddenIds = new Set((hidden ?? []).map((row: { message_id: string }) => row.message_id))
      setMessages((data ?? []).filter(row => !hiddenIds.has(row.id)))
    }
    void loadThread()
    const channel = supabase
      .channel(`staff-chat-${activeBusiness.id}-${me}-${selectedId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'staff_messages', filter: `business_id=eq.${activeBusiness.id}` }, payload => {
        const row = payload.new as StaffMessage
        const mine = row.sender_id === me && row.recipient_id === selectedId
        const theirs = row.sender_id === selectedId && row.recipient_id === me
        if (!mine && !theirs) return
        setMessages(current => current.some(item => item.id === row.id) ? current : [...current, row])
      })
      .subscribe()
    return () => {
      cancelled = true
      void supabase.removeChannel(channel)
    }
  }, [activeBusiness?.id, me, selectedId])

  async function sendMessage(event: FormEvent) {
    event.preventDefault()
    const body = draft.trim()
    if (!body || !activeBusiness || !me || !selectedId) return
    setSending(true)
    const { data, error } = await supabase
      .from('staff_messages')
      .insert({ business_id: activeBusiness.id, sender_id: me, recipient_id: selectedId, body })
      .select('id, sender_id, recipient_id, body, created_at')
      .single()
    setSending(false)
    if (error) {
      toast.error('Ujumbe haujatumwa')
      return
    }
    setDraft('')
    setMessages(current => current.some(item => item.id === data.id) ? current : [...current, data])
  }

  async function hideMessage(id: string) {
    const { error } = await supabase.from('staff_message_hides').insert({ message_id: id, user_id: me })
    if (error) toast.error('Imeshindwa kufuta ujumbe')
    else setMessages(current => current.filter(item => item.id !== id))
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Mazungumzo</h1>
          <p className="page-subtitle">Mmiliki na wafanyakazi wa {activeBusiness?.name ?? 'biashara'}</p>
        </div>
      </div>
      <div className={`message-shell ${selected ? 'message-open' : ''}`}>
        <div className="message-list">
          {loadingPeople ? (
            <div className="message-placeholder">Inapakia...</div>
          ) : people.length === 0 ? (
            <div className="message-placeholder">Hakuna mfanyakazi mwingine wa kuzungumza naye</div>
          ) : people.map(person => (
            <button
              key={person.user_id}
              type="button"
              className={`message-person ${person.user_id === selectedId ? 'active' : ''}`}
              onClick={() => setSelectedId(person.user_id)}
            >
              <span className="message-avatar">{person.name.charAt(0).toUpperCase()}</span>
              <span>
                <strong>{person.name}</strong>
                <small>{person.role === 'OWNER_ADMIN' ? 'Mmiliki' : 'Mfanyakazi'}</small>
              </span>
            </button>
          ))}
        </div>
        <div className="chat-thread">
          {selected ? (
            <>
              <div className="chat-thread-head">
                <button type="button" className="message-back" onClick={() => setSelectedId(null)}>Rudi</button>
                <div>
                  <strong>{selected.name}</strong>
                  <small>{selected.role === 'OWNER_ADMIN' ? 'Mmiliki wa biashara' : 'Mfanyakazi'}</small>
                </div>
              </div>
              <div className="chat-bubbles">
                {messages.length === 0 ? (
                  <div className="message-placeholder">Anza mazungumzo na {selected.name}</div>
                ) : messages.map(message => {
                  const mine = message.sender_id === me
                  return (
                    <div key={message.id} className={`bubble ${mine ? 'bubble-mine' : 'bubble-theirs'}`}>
                      <p>{message.body}</p>
                      <span>{formatDateTime(message.created_at)}</span>
                      <button type="button" className="bubble-delete" title="Futa kwenye akaunti yako" onClick={() => hideMessage(message.id)}>
                        <Trash2 size={13} />
                      </button>
                    </div>
                  )
                })}
              </div>
              <form className="chat-compose" onSubmit={sendMessage}>
                <input
                  className="form-control"
                  placeholder={`Andika ujumbe kwa ${selected.name}`}
                  value={draft}
                  onChange={event => setDraft(event.target.value)}
                />
                <button type="submit" className="btn btn-primary" disabled={sending || !draft.trim()}>
                  <Send size={16} /> Tuma
                </button>
              </form>
            </>
          ) : (
            <div className="message-placeholder">
              <MessageCircle size={28} />
              <p>Chagua mtu ili kufungua mazungumzo</p>
              {profile?.full_name ? <small>Umeingia kama {profile.full_name}</small> : null}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
