import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import { supabase } from '../../lib/supabase'
import { formatDateTime } from '../../lib/utils'
import { CornerUpLeft, Eraser, MessageCircle, Send, Trash2, X } from 'lucide-react'
import toast from 'react-hot-toast'

interface StaffMessage {
  id: string
  sender_id: string
  body: string
  created_at: string
  reply_to_id?: string | null
}

interface Person {
  user_id: string
  name: string
}

export function ChatPage() {
  const { user, activeBusiness, profile } = useAuth()
  const [messages, setMessages] = useState<StaffMessage[]>([])
  const [names, setNames] = useState<Record<string, string>>({})
  const [people, setPeople] = useState<Person[]>([])
  const [draft, setDraft] = useState('')
  const [replyTo, setReplyTo] = useState<StaffMessage | null>(null)
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const [clearing, setClearing] = useState(false)

  const me = user?.id ?? ''
  const mentionQuery = draft.match(/(^|\s)@([^\n@]*)$/)?.[2] ?? null
  const mentionMatches = useMemo(() => {
    if (mentionQuery === null) return []
    const query = mentionQuery.trim().toLowerCase()
    return people.filter(person => person.user_id !== me && person.name.toLowerCase().includes(query)).slice(0, 6)
  }, [mentionQuery, people, me])

  useEffect(() => {
    if (!activeBusiness || !me) return
    let cancelled = false

    async function loadPeople() {
      const { data } = await supabase
        .from('business_members')
        .select('user_id')
        .eq('business_id', activeBusiness!.id)
        .eq('is_active', true)
      const ids = (data ?? []).map(row => row.user_id).filter(Boolean)
      if (ids.length === 0 || cancelled) return
      const { data: profiles } = await supabase.from('profiles').select('id, full_name').in('id', ids)
      if (cancelled) return
      const map: Record<string, string> = {}
      const list: Person[] = []
      for (const person of profiles ?? []) {
        const name = person.full_name || 'Mtumiaji'
        map[person.id] = name
        list.push({ user_id: person.id, name })
      }
      setNames(current => ({ ...map, ...current }))
      setPeople(list.sort((a, b) => a.name.localeCompare(b.name)))
    }

    async function loadGroup() {
      setLoading(true)
      const [{ data, error }, { data: hidden }] = await Promise.all([
        supabase
          .from('staff_messages')
          .select('id, sender_id, body, created_at, reply_to_id')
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
      setMessages((data ?? []).filter(row => !hiddenIds.has(row.id)))
      if (!cancelled) setLoading(false)
    }

    void loadPeople()
    void loadGroup()
    void supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('business_id', activeBusiness.id)
      .eq('type', 'CHAT_MESSAGE')
      .eq('is_read', false)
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

  function senderName(id: string) {
    if (id === me && profile?.full_name) return profile.full_name
    return names[id] || 'Mtumiaji'
  }

  function chooseReply(message: StaffMessage) {
    const selected = window.getSelection()?.toString()
    if (selected) return
    setReplyTo(message)
  }

  function insertMention(name: string) {
    setDraft(current => current.replace(/(^|\s)@([^\n@]*)$/, `$1@${name} `))
  }

  async function sendMessage(event: FormEvent) {
    event.preventDefault()
    const body = draft.trim()
    if (!body || !activeBusiness || !me) return
    setSending(true)
    const { data, error } = await supabase
      .from('staff_messages')
      .insert({
        business_id: activeBusiness.id,
        sender_id: me,
        recipient_id: null,
        reply_to_id: replyTo?.id ?? null,
        body,
      })
      .select('id, sender_id, body, created_at, reply_to_id')
      .single()
    setSending(false)
    if (error) {
      toast.error('Ujumbe haujatumwa')
      return
    }
    setDraft('')
    setReplyTo(null)
    if (profile?.full_name) setNames(current => ({ ...current, [me]: profile.full_name! }))
    setMessages(current => current.some(item => item.id === data.id) ? current : [...current, data])
  }

  async function clearChats() {
    if (!activeBusiness) return
    if (!confirm('Futa mazungumzo yote ya biashara hii kwenye akaunti yako? Wengine wataendelea kuyaona.')) return
    setClearing(true)
    const { error } = await supabase.rpc('fn_clear_my_chats', { p_business_id: activeBusiness.id })
    setClearing(false)
    if (error) {
      toast.error('Imeshindwa kufuta mazungumzo')
      return
    }
    setMessages([])
    setReplyTo(null)
    toast.success('Mazungumzo yamefutwa kwenye akaunti yako')
  }

  async function hideMessage(id: string) {
    const { error } = await supabase.from('staff_message_hides').insert({ message_id: id, user_id: me })
    if (error) toast.error('Imeshindwa kufuta ujumbe')
    else {
      setMessages(current => current.filter(item => item.id !== id))
      if (replyTo?.id === id) setReplyTo(null)
    }
  }

  const byId = new Map(messages.map(message => [message.id, message]))

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Mazungumzo</h1>
          <p className="page-subtitle">Kikundi cha {activeBusiness?.name ?? 'biashara'} — gusa ujumbe ujibu, au andika @ kumtag mtu</p>
        </div>
        <button type="button" className="btn btn-secondary" onClick={() => void clearChats()} disabled={clearing || messages.length === 0}>
          <Eraser size={16} /> {clearing ? 'Inafuta...' : 'Futa mazungumzo'}
        </button>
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
              const quoted = message.reply_to_id ? byId.get(message.reply_to_id) : undefined
              return (
                <div
                  key={message.id}
                  className={`bubble ${mine ? 'bubble-mine' : 'bubble-theirs'} ${replyTo?.id === message.id ? 'is-selected' : ''}`}
                  onClick={() => chooseReply(message)}
                >
                  {!mine && <strong style={{ display: 'block', fontSize: '0.75rem', marginBottom: 4 }}>{senderName(message.sender_id)}</strong>}
                  {quoted && (
                    <div className="bubble-quote">
                      <strong>{senderName(quoted.sender_id)}</strong>
                      <p>{quoted.body}</p>
                    </div>
                  )}
                  <p>{renderMentions(message.body, people.map(person => person.name))}</p>
                  <span>{formatDateTime(message.created_at)}</span>
                  <button
                    type="button"
                    className="bubble-reply"
                    title="Jibu ujumbe huu"
                    onClick={event => { event.stopPropagation(); setReplyTo(message) }}
                  >
                    <CornerUpLeft size={13} />
                  </button>
                  <button type="button" className="bubble-delete" title="Ficha kwenye akaunti yako" onClick={event => { event.stopPropagation(); void hideMessage(message.id) }}>
                    <Trash2 size={13} />
                  </button>
                </div>
              )
            })}
          </div>
          {replyTo && (
            <div className="chat-reply-bar">
              <div style={{ minWidth: 0 }}>
                <strong style={{ color: '#0A5C45', fontSize: '0.78rem' }}>{senderName(replyTo.sender_id)}</strong>
                <p>{replyTo.body}</p>
              </div>
              <button type="button" title="Ghairi jibu" onClick={() => setReplyTo(null)}><X size={16} /></button>
            </div>
          )}
          <form className="chat-compose" onSubmit={sendMessage}>
            {mentionMatches.length > 0 && (
              <div className="chat-mentions">
                {mentionMatches.map(person => (
                  <button key={person.user_id} type="button" onClick={() => insertMention(person.name)}>
                    @{person.name}
                  </button>
                ))}
              </div>
            )}
            <input
              className="form-control"
              placeholder={replyTo ? 'Andika jibu...' : 'Andika ujumbe, au @ kumtag mtu'}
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

function renderMentions(body: string, names: string[]): ReactNode {
  const known = names.filter(Boolean).sort((a, b) => b.length - a.length)
  if (known.length === 0) return body
  const pattern = new RegExp(`@(${known.map(escapeRegExp).join('|')})`, 'gi')
  const nodes: ReactNode[] = []
  let last = 0
  for (const match of body.matchAll(pattern)) {
    const index = match.index ?? 0
    if (index > last) nodes.push(body.slice(last, index))
    nodes.push(<span key={`${index}-${match[0]}`} className="mention">{match[0]}</span>)
    last = index + match[0].length
  }
  if (last < body.length) nodes.push(body.slice(last))
  return nodes
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
