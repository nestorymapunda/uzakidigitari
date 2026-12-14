import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../../../lib/supabase'
import toast from 'react-hot-toast'
import { AuthShowcase } from '../AuthShowcase'

export function ResetPasswordPage() {
  const navigate = useNavigate()
  const [password, setPassword] = useState('')
  const [saving, setSaving] = useState(false)

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    if (password.length < 8) {
      toast.error('Nenosiri liwe na herufi 8 au zaidi. Herufi, nambari, au mchanganyiko unakubalika.')
      return
    }
    setSaving(true)
    const { error } = await supabase.auth.updateUser({ password })
    setSaving(false)
    if (error) {
      toast.error('Imeshindwa kubadilisha nenosiri. Fungua kiungo kipya kutoka barua pepe.')
      return
    }
    toast.success('Nenosiri limebadilishwa')
    await supabase.auth.signOut()
    navigate('/ingia')
  }

  return (
    <div className="auth-shell">
      <AuthShowcase marquee />
      <section className="auth-panel">
        <div className="auth-panel-inner">
          <h1 className="page-title" style={{ marginBottom: 8 }}>Nenosiri jipya</h1>
          <p className="page-subtitle" style={{ marginBottom: 18 }}>Weka nenosiri utakalotumia kuingia.</p>
          <form onSubmit={onSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <input
              className="form-control"
              type="password"
              placeholder="Nenosiri jipya"
              value={password}
              onChange={e => setPassword(e.target.value)}
              autoComplete="new-password"
              required
            />
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Inahifadhi...' : 'Hifadhi nenosiri'}
            </button>
          </form>
        </div>
      </section>
    </div>
  )
}
