import { useEffect, useState, type FormEvent } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import { supabase } from '../../lib/supabase'
import { formatDateTime } from '../../lib/utils'
import { MessageCircle, Send, Trash2 } from 'lucide-react'
import toast from 'react-hot-toast'

interface StaffMessage {
  id: string
  sender_id: string
  body: string
  created_at: string
}

export function ChatPage() {
  const { user, activeBusiness, profile } = useAuth()
  const [messages, setMessages] = useState<StaffMessage[]>([])
  const [names, setNames] = useState<Record<string, string>>({})
  const [draft, setDraft] = useState('')
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)

  const me = user?.id ?? ''

  useEffect(() => {
    if (!activeBusiness || !me) return
    let cancelled = false

    async function loadGroup() {
      setLoading(true)
      const [{ data, error }, { data: hidden }] = await Promise.all([
        supabase
          .from('staff_messages')
          .select('id, sender_id, body, created_at')
          .eq('business_id', activeBusiness!.id)
          .order('created_at', { ascending: true })
          .limit(300),
        supabase.from('staff_message_hides').select('message_id').eq('user_id', me),
      ])
      if (cancelled) return
      if (error) {
        toast.error('Imeshindwa kupakia mazungumzo')
        setMessages([])
        setLoading(false)
        return
      }
      const hiddenIds = new Set((hidden ?? []).map((row: { message_id: string }) => row.message_id))
      const visible = (data ?? []).filter(row => !hiddenIds.has(row.id))
      setMessages(visible)
      const ids = [...new Set(visible.map(row => row.sender_id))]
      if (ids.length > 0) {
        const { data: profiles } = await supabase.from('profiles').select('id, full_name').in('id', ids)
        if (!cancelled) {
          const map: Record<string, string> = {}
          for (const person of profiles ?? []) map[person.id] = person.full_name || 'Mtumiaji'
          setNames(map)
        }
      }
      if (!cancelled) setLoading(false)
    }

    void loadGroup()
    const channel = supabase
      .channel(`staff-group-${activeBusiness.id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'staff_messages', filter: `business_id=eq.${activeBusiness.id}` }, payload => {
        const row = payload.new as StaffMessage
        setMessages(current => current.some(item => item.id === row.id) ? current : [...current, row])
      })
      .subscribe()

    return () => {
      cancelled = true
      void supabase.removeChannel(channel)
    }
  }, [activeBusiness?.id, me])

  async function sendMessage(event: FormEvent) {
    event.preventDefault()
    const body = draft.trim()
    if (!body || !activeBusiness || !me) return
    setSending(true)
    const { data, error } = await supabase
      .from('staff_messages')
      .insert({ business_id: activeBusiness.id, sender_id: me, recipient_id: null, body })
      .select('id, sender_id, body, created_at')
      .single()
    setSending(false)
    if (error) {
      toast.error('Ujumbe haujatumwa')
      return
    }
    setDraft('')
    if (profile?.full_name) setNames(current => ({ ...current, [me]: profile.full_name! }))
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
          <p className="page-subtitle">Kikundi cha {activeBusiness?.name ?? 'biashara'} — kila mtu anaona na anajibu</p>
        </div>
      </div>
      <div className="message-shell message-group message-open">
        <div className="chat-thread">
          <div className="chat-thread-head">
            <span className="message-avatar"><MessageCircle size={18} /></span>
            <div>
              <strong>Kikundi cha biashara</strong>
              <small>{profile?.full_name ? `Umeingia kama ${profile.full_name}` : 'Wafanyakazi wote'}</small>
            </div>
          </div>
          <div className="chat-bubbles">
            {loading ? (
              <div className="message-placeholder">Inapakia...</div>
            ) : messages.length === 0 ? (
              <div className="message-placeholder">
                <MessageCircle size={28} />
                <p>Anza mazungumzo. Ujumbe utaonekana kwa kila mfanyakazi.</p>
              </div>
            ) : messages.map(message => {
              const mine = message.sender_id === me
              const name = names[message.sender_id] || (mine ? profile?.full_name : '') || 'Mtumiaji'
              return (
                <div key={message.id} className={`bubble ${mine ? 'bubble-mine' : 'bubble-theirs'}`}>
                  {!mine && <strong style={{ display: 'block', fontSize: '0.75rem', marginBottom: 4 }}>{name}</strong>}
                  <p>{message.body}</p>
                  <span>{formatDateTime(message.created_at)}</span>
                  <button type="button" className="bubble-delete" title="Ficha kwenye akaunti yako" onClick={() => hideMessage(message.id)}>
                    <Trash2 size={13} />
                  </button>
                </div>
              )
            })}
          </div>
          <form className="chat-compose" onSubmit={sendMessage}>
            <input
              className="form-control"
              placeholder="Andika ujumbe kwa kikundi..."
              value={draft}
              onChange={event => setDraft(event.target.value)}
            />
            <button type="submit" className="btn btn-primary" disabled={sending || !draft.trim()}>
              <Send size={16} /> Tuma
            </button>
          </form>
        </div>
      </div>
    </div>
  )
}
