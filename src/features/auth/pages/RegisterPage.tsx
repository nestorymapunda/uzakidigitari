import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { supabase } from '../../../lib/supabase'
import toast from 'react-hot-toast'
import { Eye, EyeOff } from 'lucide-react'
import { AuthShowcase } from '../AuthShowcase'

interface RegisterForm {
  full_name: string
  email: string
  password: string
  confirm_password: string
}

export function RegisterPage() {
  const navigate = useNavigate()
  const [loading, setLoading] = useState(false)
  const [showPw, setShowPw] = useState(false)
  const { register, handleSubmit, watch, formState: { errors } } = useForm<RegisterForm>()
  const pw = watch('password')

  async function onSubmit(data: RegisterForm) {
    setLoading(true)
    const { error } = await supabase.auth.signUp({
      email: data.email,
      password: data.password,
      options: {
        data: { full_name: data.full_name },
      },
    })
    setLoading(false)
    if (error) {
      toast.error(error.message)
    } else {
      toast.success('Akaunti imefunguliwa! Karibu UZA KIDIGITALI')
      navigate('/onboarding')
    }
  }

  return (
    <div className="auth-shell">
      <AuthShowcase />

      <section className="auth-panel">
        <div className="auth-panel-inner">
          <p className="auth-panel-kicker">Get started</p>
          <h1>Anza safari yako</h1>
          <p className="auth-panel-lead">Fungua akaunti bure ya UZA KIDIGITALI</p>

          <form onSubmit={handleSubmit(onSubmit)} style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            <div className="form-group">
              <label className="form-label">Jina kamili</label>
              <input
                className="form-control"
                placeholder="Jina lako kamili"
                {...register('full_name', { required: 'Jina linahitajika' })}
              />
              {errors.full_name && <span className="form-error">{errors.full_name.message}</span>}
            </div>

            <div className="form-group">
              <label className="form-label">Barua pepe</label>
              <input
                className="form-control"
                type="email"
                placeholder="wewe@mfano.com"
                {...register('email', { required: 'Barua pepe inahitajika' })}
              />
              {errors.email && <span className="form-error">{errors.email.message}</span>}
            </div>

            <div className="form-group">
              <label className="form-label">Nenosiri</label>
              <div className="input-affix">
                <input
                  className="form-control"
                  type={showPw ? 'text' : 'password'}
                  placeholder="Herufi, nambari, au mchanganyiko — angalau 8"
                  {...register('password', {
                    required: 'Nenosiri linahitajika',
                    minLength: { value: 8, message: 'Angalau herufi 8' },
                  })}
                />
                <button
                  type="button"
                  className="input-affix-btn"
                  onClick={() => setShowPw(!showPw)}
                  aria-label="Toggle password"
                >
                  {showPw ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
              {errors.password && <span className="form-error">{errors.password.message}</span>}
            </div>

            <div className="form-group">
              <label className="form-label">Thibitisha nenosiri</label>
              <input
                className="form-control"
                type={showPw ? 'text' : 'password'}
                placeholder="Rudia nenosiri"
                {...register('confirm_password', {
                  required: 'Thibitisha nenosiri',
                  validate: v => v === pw || 'Maneno ya siri hayafanani',
                })}
              />
              {errors.confirm_password && <span className="form-error">{errors.confirm_password.message}</span>}
            </div>

            <button type="submit" className="btn btn-primary" disabled={loading} style={{ width: '100%' }}>
              {loading ? 'Inafungua...' : 'Fungua Akaunti'}
            </button>
          </form>

          <p className="auth-foot">
            Una akaunti tayari?{' '}
            <Link to="/ingia" style={{ color: 'var(--color-brand)', fontWeight: 700 }}>Ingia hapa</Link>
          </p>
        </div>
      </section>
    </div>
  )
}
