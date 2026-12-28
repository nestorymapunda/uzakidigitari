import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { supabase } from '../../../lib/supabase'
import toast from 'react-hot-toast'
import { Eye, EyeOff } from 'lucide-react'
import { homeForRole } from '../../../lib/access'
import { AuthShowcase } from '../AuthShowcase'

interface LoginForm {
  account: string
  password: string
}

const LOGIN_LOCK_KEY = 'uza_login_lock'
const LOGIN_MAX_ATTEMPTS = 3
const LOGIN_LOCK_MS = 3 * 60 * 1000

function readLoginLock(account: string) {
  try {
    const parsed = JSON.parse(localStorage.getItem(LOGIN_LOCK_KEY) || 'null') as {
      account?: string
      fails?: number
      lockedUntil?: number
    } | null
    if (!parsed || parsed.account !== account) return { fails: 0, lockedUntil: 0 }
    if ((parsed.lockedUntil ?? 0) > 0 && (parsed.lockedUntil ?? 0) <= Date.now()) {
      return { fails: 0, lockedUntil: 0 }
    }
    return { fails: parsed.fails ?? 0, lockedUntil: parsed.lockedUntil ?? 0 }
  } catch {
    return { fails: 0, lockedUntil: 0 }
  }
}

function loginIsLocked(account: string) {
  return readLoginLock(account).lockedUntil > Date.now()
}

function recordLoginFailure(account: string) {
  const current = readLoginLock(account)
  const fails = current.fails + 1
  if (fails >= LOGIN_MAX_ATTEMPTS) {
    localStorage.setItem(LOGIN_LOCK_KEY, JSON.stringify({
      account,
      fails: 0,
      lockedUntil: Date.now() + LOGIN_LOCK_MS,
    }))
    return true
  }
  localStorage.setItem(LOGIN_LOCK_KEY, JSON.stringify({ account, fails, lockedUntil: 0 }))
  return false
}

function clearLoginFailures(account: string) {
  const current = readLoginLock(account)
  if (current.fails > 0 || current.lockedUntil > 0) {
    localStorage.removeItem(LOGIN_LOCK_KEY)
  }
}

async function destinationAfterLogin(): Promise<string> {
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return '/ingia'

  const { data: memberships } = await supabase
    .from('business_members')
    .select('role')
    .eq('user_id', user.id)
    .eq('is_active', true)
    .limit(1)

  const role = memberships?.[0]?.role
  if (!role && user.user_metadata?.is_employee !== true) return '/onboarding'
  return homeForRole(role)
}

export function LoginPage() {
  const navigate = useNavigate()
  const [loading, setLoading] = useState(false)
  const [showPw, setShowPw] = useState(false)
  const [resetOpen, setResetOpen] = useState(false)
  const [resetEmail, setResetEmail] = useState('')
  const [sendingReset, setSendingReset] = useState(false)
  const { register, handleSubmit, formState: { errors } } = useForm<LoginForm>()

  async function onSubmit(data: LoginForm) {
    const account = data.account.trim()
    const isEmail = account.includes('@')
    const accountKey = account.toLowerCase()

    if (loginIsLocked(accountKey)) return

    setLoading(true)
    try {
      let email = account.toLowerCase()

      if (!isEmail) {
        const { data: emailData, error: resolveErr } = await supabase.rpc('fn_resolve_employee_email', {
          p_username: account.toLowerCase(),
          p_business_identifier: '',
        })
        if (resolveErr) throw new Error('Hitilafu ya uthibitisho: ' + resolveErr.message)
        email = emailData as string
        if (!email) throw new Error('Akaunti haikupatikana')
      }

      const { error: signInErr } = await supabase.auth.signInWithPassword({
        email,
        password: data.password,
      })

      if (signInErr) {
        throw new Error(
          signInErr.message === 'Invalid login credentials'
            ? 'Akaunti au nenosiri si sahihi'
            : signInErr.message
        )
      }

      clearLoginFailures(accountKey)
      await supabase.rpc('fn_record_login')

      const { data: { user } } = await supabase.auth.getUser()
      if (user?.user_metadata?.is_employee === true) {
        const { data: bizData } = await supabase.rpc('fn_get_employee_business', {
          p_user_id: user.id,
        })
        if (!bizData?.found || !bizData.is_active) {
          await supabase.auth.signOut()
          throw new Error('Akaunti yako imezimwa. Wasiliana na msimamizi.')
        }
      }

      navigate(await destinationAfterLogin())
    } catch (err: any) {
      if (!recordLoginFailure(accountKey)) {
        toast.error(err.message ?? 'Hitilafu imetokea')
      }
    } finally {
      setLoading(false)
    }
  }

  async function sendReset(event: FormEvent) {
    event.preventDefault()
    const email = resetEmail.trim().toLowerCase()
    if (!email.includes('@')) {
      toast.error('Andika barua pepe iliyosajiliwa')
      return
    }
    setSendingReset(true)
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/badilisha-nenosiri`,
    })
    setSendingReset(false)
    if (error) toast.error('Imeshindwa kutuma kiungo. Jaribu tena.')
    else toast.success('Kiungo cha kubadilisha nenosiri kimetumwa kwenye barua pepe')
  }

  return (
    <div className="auth-shell">
      <AuthShowcase marquee />
      <section className="auth-panel">
        <div className="auth-panel-inner">
          <form onSubmit={handleSubmit(onSubmit)} style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            <div className="form-group">
              <label className="form-label">Akaunti</label>
              <input
                className="form-control"
                type="text"
                placeholder="Barua pepe au username"
                autoComplete="username"
                autoCapitalize="none"
                {...register('account', { required: 'Akaunti inahitajika' })}
              />
              {errors.account && <span className="form-error">{errors.account.message}</span>}
            </div>

            <div className="form-group">
              <label className="form-label">Nenosiri</label>
              <div className="input-affix">
                <input
                  className="form-control"
                  type={showPw ? 'text' : 'password'}
                  placeholder="Nenosiri lako"
                  autoComplete="current-password"
                  {...register('password', { required: 'Nenosiri linahitajika' })}
                />
                <button type="button" className="input-affix-btn" onClick={() => setShowPw(!showPw)} aria-label="Toggle password">
                  {showPw ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
              {errors.password && <span className="form-error">{errors.password.message}</span>}
            </div>

            <button type="submit" className="btn btn-primary" disabled={loading} style={{ width: '100%' }}>
              {loading ? 'Inaingia...' : 'Ingia'}
            </button>
          </form>

          <p className="auth-foot" style={{ marginBottom: 8 }}>
            Forgot password?{' '}
            <button type="button" className="text-link" onClick={() => setResetOpen(open => !open)}>
              Click Here?
            </button>
          </p>

          {resetOpen && (
            <form onSubmit={sendReset} style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 8 }}>
              <input
                className="form-control"
                type="email"
                placeholder="Barua pepe iliyosajiliwa"
                value={resetEmail}
                onChange={e => setResetEmail(e.target.value)}
                required
              />
              <button type="submit" className="btn btn-secondary" disabled={sendingReset}>
                {sendingReset ? 'Inatuma...' : 'Tuma kiungo'}
              </button>
            </form>
          )}

          <p className="auth-foot">
            Huna akaunti?{' '}
            <Link to="/jisajili" style={{ color: 'var(--color-brand)', fontWeight: 700 }}>
              Jisajili hapa
            </Link>
          </p>
          <p className="auth-copy">© {new Date().getFullYear()} UZA KIDIGITALI. Haki zote zimehifadhiwa.</p>
        </div>
      </section>
    </div>
  )
}
