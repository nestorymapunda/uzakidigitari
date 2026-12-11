import { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { supabase } from '../../../lib/supabase'
import { useAuth } from '../../../contexts/AuthContext'
import toast from 'react-hot-toast'
import { Building2, GitBranch, CheckCircle, Loader2, AlertCircle } from 'lucide-react'
import { BUSINESS_TYPE_LABELS } from '../../../lib/utils'
import { BrandMark } from '../../../components/BrandMark'

const STEPS = ['Biashara yako', 'Tawi la kwanza', 'Imekamilika']

interface BusinessForm {
  name: string
  business_type: string
  phone: string
  address: string
}

interface BranchForm {
  name: string
  location: string
}

export function OnboardingPage() {
  const navigate = useNavigate()

  // BUG FIX #2: Track both user AND authLoading.
  // After signUp(), the app navigates to /onboarding immediately, but
  // AuthContext fires onAuthStateChange asynchronously — user may be null
  // for a brief window. The original code had `if (!user) return` which
  // silently blocked every form submission during that window.
  const { user, loading: authLoading, refreshBusinesses } = useAuth()

  const [step, setStep] = useState(0)
  const [loading, setLoading] = useState(false)
  const [businessId, setBusinessId] = useState<string | null>(null)

  // BUG FIX #3: Track whether we've finished checking for an existing business
  // so we can prevent premature submissions and duplicate records.
  const [checkingExisting, setCheckingExisting] = useState(true)
  const hasChecked = useRef(false)

  const bizForm = useForm<BusinessForm>({
    defaultValues: { business_type: 'bidhaa_mbalimbali' }
  })
  const branchForm = useForm<BranchForm>({ defaultValues: { name: 'Tawi Kuu' } })

  // BUG FIX #2 + #3: Once auth loading completes, check whether this user
  // already started onboarding (business created but no branch yet, or both done).
  // This makes the flow resilient to page refresh between steps and prevents
  // duplicate business records.
  useEffect(() => {
    if (authLoading) return // Wait for auth to settle first
    if (!user) {
      setCheckingExisting(false)
      return
    }
    if (hasChecked.current) return
    hasChecked.current = true

    async function resumeOnboarding() {
      try {
        // Check if this user already has a business membership
        const { data: memberships, error: memErr } = await supabase
          .from('business_members')
          .select('business_id')
          .eq('user_id', user!.id)
          .eq('is_active', true)
          .limit(1)

        if (memErr) {
          console.error('resumeOnboarding: membership check error:', memErr)
          return // Let user attempt Step 1 fresh
        }

        if (!memberships || memberships.length === 0) {
          return // No existing business — stay on Step 0
        }

        const existingBizId = memberships[0].business_id

        // Business exists — check if a branch was already created
        const { data: branches, error: branchErr } = await supabase
          .from('branches')
          .select('id')
          .eq('business_id', existingBizId)
          .eq('is_active', true)
          .limit(1)

        if (branchErr) {
          console.error('resumeOnboarding: branch check error:', branchErr)
          // Assume Step 1 done, resume at Step 2
          setBusinessId(existingBizId)
          setStep(1)
          return
        }

        if (branches && branches.length > 0) {
          // Both business and branch exist — onboarding complete, go to dashboard
          await refreshBusinesses()
          navigate('/dashibodi', { replace: true })
        } else {
          // Business exists but no branch — resume at Step 2 (branch setup)
          setBusinessId(existingBizId)
          setStep(1)
          toast('Biashara yako ipo tayari. Weka tawi lako la kwanza.', { icon: 'ℹ️' })
        }
      } finally {
        setCheckingExisting(false)
      }
    }

    resumeOnboarding()
  }, [authLoading, user]) // eslint-disable-line react-hooks/exhaustive-deps

  async function submitBusiness(data: BusinessForm) {
    // BUG FIX #2: Guard against null user with a visible error
    if (authLoading || checkingExisting) {
      toast.error('Tafadhali subiri — mfumo bado unapakia...')
      return
    }
    if (!user) {
      toast.error('Hakuna mtumiaji aliyeingia. Tafadhali ingia tena.')
      console.error('submitBusiness: user is null after auth settled')
      return
    }
    // Prevent double-submission
    if (loading) return

    setLoading(true)
    try {
      // Insert business
      const { data: biz, error: bizErr } = await supabase
        .from('businesses')
        .insert({
          name: data.name.trim(),
          business_type: data.business_type,
          phone: data.phone?.trim() || null,
          address: data.address?.trim() || null,
          owner_id: user.id,
        })
        .select('id')
        .single()

      if (bizErr) {
        console.error('submitBusiness → businesses INSERT error:', bizErr)
        throw new Error(bizErr.message + (bizErr.code ? ` (${bizErr.code})` : ''))
      }
      if (!biz?.id) throw new Error('Biashara iliundwa lakini ID haikupatikana.')

      // Insert owner membership
      const { error: memErr } = await supabase
        .from('business_members')
        .insert({
          business_id: biz.id,
          user_id: user.id,
          role: 'OWNER_ADMIN',
          is_active: true,
        })

      if (memErr) {
        console.error('submitBusiness → business_members INSERT error:', memErr)
        // Business was created — preserve the ID so the user can resume at Step 2
        // without creating a duplicate if they retry.
        setBusinessId(biz.id)
        throw new Error(memErr.message + (memErr.code ? ` (${memErr.code})` : ''))
      }

      setBusinessId(biz.id)
      setStep(1)
      toast.success('Biashara imehifadhiwa!')
    } catch (err: any) {
      const msg = err?.message ?? 'Hitilafu imetokea. Jaribu tena.'
      toast.error(msg)
      console.error('submitBusiness failed:', err)
    } finally {
      setLoading(false)
    }
  }

  async function submitBranch(data: BranchForm) {
    if (!businessId) {
      toast.error('Kumbukumbu ya biashara imepotea. Anza upya.')
      console.error('submitBranch: businessId is null')
      return
    }
    if (loading) return

    setLoading(true)
    try {
      const { error } = await supabase
        .from('branches')
        .insert({
          name: data.name.trim(),
          location: data.location?.trim() || null,
          business_id: businessId,
          is_active: true,
        })

      if (error) {
        console.error('submitBranch → branches INSERT error:', error)
        throw new Error(error.message + (error.code ? ` (${error.code})` : ''))
      }

      await refreshBusinesses()
      setStep(2)
    } catch (err: any) {
      const msg = err?.message ?? 'Hitilafu imetokea. Jaribu tena.'
      toast.error(msg)
      console.error('submitBranch failed:', err)
    } finally {
      setLoading(false)
    }
  }

  // Show loading skeleton while auth session and existing-business check resolve
  const isInitializing = authLoading || checkingExisting
  if (isInitializing) {
    return (
      <div className="auth-page">
        <div className="auth-card" style={{ maxWidth: 520 }}>
          <div style={{
            display: 'flex', flexDirection: 'column', alignItems: 'center',
            gap: 16, padding: '48px 0',
          }}>
            <Loader2
              size={36}
              style={{ color: 'var(--color-brand)', animation: 'spin 1s linear infinite' }}
            />
            <p style={{ color: 'var(--color-text-muted)', fontSize: '0.9rem' }}>
              Inapakia akaunti yako...
            </p>
          </div>
        </div>
      </div>
    )
  }

  // Edge case: auth settled, not loading, but no user (session expired mid-flow)
  if (!user) {
    return (
      <div className="auth-page">
        <div className="auth-card" style={{ maxWidth: 520 }}>
          <div style={{
            display: 'flex', flexDirection: 'column', alignItems: 'center',
            gap: 16, padding: '48px 0', textAlign: 'center',
          }}>
            <AlertCircle size={36} style={{ color: 'var(--color-danger)' }} />
            <div>
              <h2 style={{ fontSize: '1.125rem', marginBottom: 8 }}>Kikao kimekwisha</h2>
              <p style={{ color: 'var(--color-text-muted)', fontSize: '0.875rem', marginBottom: 24 }}>
                Tafadhali ingia tena ili kuendelea na usajili wa biashara.
              </p>
              <button className="btn btn-primary" onClick={() => navigate('/ingia')}>
                Rudi Kuingia
              </button>
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="auth-page">
      <div className="auth-card" style={{ maxWidth: 540 }}>
        <div className="auth-logo">
          <div className="sidebar-logo-mark" style={{ width: 44, height: 44 }}><BrandMark size={24} /></div>
          <div>
            <div style={{ fontFamily: 'var(--font-heading)', fontWeight: 800, fontSize: '1.05rem', letterSpacing: '0.02em' }}>UZA KIDIGITALI</div>
            <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', fontWeight: 500 }}>Setup your business workspace</div>
          </div>
        </div>

        <div className="onboard-steps">
          {STEPS.map((s, i) => (
            <div key={s} className={`onboard-step ${i === step ? 'is-active' : ''} ${i < step ? 'is-done' : ''}`}>
              <div className="onboard-step-dot">{i + 1}</div>
              <div className="onboard-step-label">{s}</div>
            </div>
          ))}
        </div>

        {/* Step 0: Business setup */}
        {step === 0 && (
          <form onSubmit={bizForm.handleSubmit(submitBusiness)} style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 8 }}>
              <div style={{ width: 42, height: 42, background: 'var(--color-brand-light)', borderRadius: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-brand)' }}>
                <Building2 size={20} />
              </div>
              <div>
                <h2 style={{ fontSize: '1.125rem' }}>Habari za biashara yako</h2>
                <p style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>Weka maelezo ya msingi ya biashara</p>
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">Jina la biashara *</label>
              <input
                className="form-control"
                placeholder="Mfano: Duka la Mama Fatuma"
                disabled={loading}
                {...bizForm.register('name', { required: 'Jina la biashara linahitajika' })}
              />
              {bizForm.formState.errors.name && (
                <span className="form-error">{bizForm.formState.errors.name.message}</span>
              )}
            </div>

            <div className="form-group">
              <label className="form-label">Aina ya biashara *</label>
              <select
                className="form-control"
                disabled={loading}
                {...bizForm.register('business_type', { required: true })}
              >
                {Object.entries(BUSINESS_TYPE_LABELS).map(([val, label]) => (
                  <option key={val} value={val}>{label}</option>
                ))}
              </select>
            </div>

            <div className="grid-2">
              <div className="form-group">
                <label className="form-label">Simu</label>
                <input
                  className="form-control"
                  placeholder="+255 7XX XXX XXX"
                  disabled={loading}
                  {...bizForm.register('phone')}
                />
              </div>
              <div className="form-group">
                <label className="form-label">Anwani</label>
                <input
                  className="form-control"
                  placeholder="Mji / Mtaa"
                  disabled={loading}
                  {...bizForm.register('address')}
                />
              </div>
            </div>

            <button
              type="submit"
              className="btn btn-primary"
              disabled={loading}
              style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}
            >
              {loading ? (
                <>
                  <Loader2 size={16} style={{ animation: 'spin 1s linear infinite' }} />
                  Inahifadhi...
                </>
              ) : 'Endelea →'}
            </button>
          </form>
        )}

        {/* Step 1: Branch setup */}
        {step === 1 && (
          <form onSubmit={branchForm.handleSubmit(submitBranch)} style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 8 }}>
              <div style={{ width: 42, height: 42, background: 'var(--color-brand-light)', borderRadius: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-brand)' }}>
                <GitBranch size={20} />
              </div>
              <div>
                <h2 style={{ fontSize: '1.125rem' }}>Tawi la kwanza</h2>
                <p style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>Weka jina la duka/tawi lako la kwanza</p>
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">Jina la tawi *</label>
              <input
                className="form-control"
                placeholder="Mfano: Tawi Kuu, Duka la Mwanzo"
                disabled={loading}
                {...branchForm.register('name', { required: 'Jina la tawi linahitajika' })}
              />
              {branchForm.formState.errors.name && (
                <span className="form-error">{branchForm.formState.errors.name.message}</span>
              )}
            </div>

            <div className="form-group">
              <label className="form-label">Mahali (eneo)</label>
              <input
                className="form-control"
                placeholder="Mfano: Mwanza, Kariakoo"
                disabled={loading}
                {...branchForm.register('location')}
              />
            </div>

            <button
              type="submit"
              className="btn btn-primary"
              disabled={loading}
              style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}
            >
              {loading ? (
                <>
                  <Loader2 size={16} style={{ animation: 'spin 1s linear infinite' }} />
                  Inahifadhi...
                </>
              ) : 'Maliza Usanidi'}
            </button>
          </form>
        )}

        {/* Step 2: Done */}
        {step === 2 && (
          <div style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 24 }}>
            <div style={{
              width: 76, height: 76, background: 'var(--color-success-bg)', borderRadius: 20,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              border: '1px solid #BBF7D0',
            }}>
              <CheckCircle size={36} color="var(--color-success)" />
            </div>
            <div>
              <h2 style={{ fontSize: '1.35rem', marginBottom: 8 }}>Umefanikiwa!</h2>
              <p style={{ color: 'var(--color-text-muted)', lineHeight: 1.6 }}>
                Biashara yako imewekwa tayari. Karibu UZA KIDIGITALI — simamia biashara yako kidijitali leo.
              </p>
            </div>
            <button className="btn btn-primary btn-lg" style={{ width: '100%' }} onClick={() => navigate('/dashibodi')}>
              Nenda Dashibodi →
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
