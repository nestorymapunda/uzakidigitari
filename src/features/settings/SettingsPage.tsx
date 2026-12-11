import { useEffect, useState } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import { supabase } from '../../lib/supabase'
import { BUSINESS_TYPE_LABELS } from '../../lib/utils'
import { Settings, Building2, Save } from 'lucide-react'
import { useForm } from 'react-hook-form'
import toast from 'react-hot-toast'

interface SettingsForm {
  name: string
  business_type: string
  phone: string
  address: string
}

interface ProfileForm {
  full_name: string
  phone: string
}

export function SettingsPage() {
  const { activeBusiness, user, profile, refreshBusinesses } = useAuth()
  const [activeTab, setActiveTab] = useState<'biashara' | 'akaunti'>('biashara')

  const bizForm = useForm<SettingsForm>()
  const profileForm = useForm<ProfileForm>()

  useEffect(() => {
    if (activeBusiness) {
      bizForm.reset({
        name: activeBusiness.name,
        business_type: activeBusiness.business_type,
        phone: activeBusiness.phone ?? '',
        address: activeBusiness.address ?? '',
      })
    }
  }, [activeBusiness?.id])

  useEffect(() => {
    if (profile) {
      profileForm.reset({
        full_name: profile.full_name ?? '',
        phone: profile.phone ?? '',
      })
    }
  }, [profile?.id])

  async function saveBusiness(data: SettingsForm) {
    const { error } = await supabase
      .from('businesses')
      .update({ ...data, updated_at: new Date().toISOString() })
      .eq('id', activeBusiness!.id)
    if (error) toast.error('Hitilafu ya kuhifadhi')
    else { toast.success('Mipangilio imehifadhiwa'); refreshBusinesses() }
  }

  async function saveProfile(data: ProfileForm) {
    const { error } = await supabase
      .from('profiles')
      .update({ ...data, updated_at: new Date().toISOString() })
      .eq('id', user!.id)
    if (error) toast.error('Hitilafu ya kuhifadhi')
    else toast.success('Maelezo yako yamehifadhiwa')
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Mipangilio</h1>
          <p className="page-subtitle">Simamia mipangilio ya biashara na akaunti yako</p>
        </div>
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: 4, marginBottom: 24, borderBottom: '1.5px solid var(--color-border)', paddingBottom: 0 }}>
        {[
          { key: 'biashara', label: 'Biashara', icon: <Building2 size={15} /> },
          { key: 'akaunti', label: 'Akaunti Yangu', icon: <Settings size={15} /> },
        ].map(tab => (
          <button key={tab.key}
            onClick={() => setActiveTab(tab.key as any)}
            style={{
              display: 'flex', alignItems: 'center', gap: 6, padding: '10px 16px',
              background: 'transparent', border: 'none',
              borderBottom: activeTab === tab.key ? '2px solid var(--color-brand)' : '2px solid transparent',
              cursor: 'pointer', fontWeight: activeTab === tab.key ? 700 : 400,
              color: activeTab === tab.key ? 'var(--color-brand)' : 'var(--color-text-muted)',
              fontSize: '0.9rem', transition: 'all 0.12s',
            }}>
            {tab.icon} {tab.label}
          </button>
        ))}
      </div>

      {activeTab === 'biashara' && activeBusiness && (
        <div style={{ maxWidth: 560 }}>
          <div className="card">
            <h2 style={{ fontSize: '1rem', marginBottom: 20 }}>Taarifa za Biashara</h2>
            <form onSubmit={bizForm.handleSubmit(saveBusiness)} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div className="form-group">
                <label className="form-label">Jina la Biashara *</label>
                <input className="form-control" {...bizForm.register('name', { required: true })} />
              </div>
              <div className="form-group">
                <label className="form-label">Aina ya Biashara</label>
                <select className="form-control" {...bizForm.register('business_type')}>
                  {Object.entries(BUSINESS_TYPE_LABELS).map(([v, l]) => (
                    <option key={v} value={v}>{l}</option>
                  ))}
                </select>
              </div>
              <div className="grid-2">
                <div className="form-group">
                  <label className="form-label">Namba ya Simu</label>
                  <input className="form-control" {...bizForm.register('phone')} />
                </div>
                <div className="form-group">
                  <label className="form-label">Anwani</label>
                  <input className="form-control" {...bizForm.register('address')} />
                </div>
              </div>

              {/* Plan badge */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: 12, background: 'var(--color-bg)', borderRadius: 8 }}>
                <span style={{ fontSize: '0.8125rem', color: 'var(--color-text-muted)' }}>Mpango wa Sasa:</span>
                <span style={{ fontWeight: 700, color: 'var(--color-brand)', fontFamily: 'var(--font-heading)' }}>
                  {activeBusiness.subscription_plan}
                </span>
                <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
                  · Uboreshaji wa mpango utapatikana hivi karibuni
                </span>
              </div>

              <button type="submit" className="btn btn-primary" style={{ alignSelf: 'flex-start' }}
                disabled={bizForm.formState.isSubmitting}>
                <Save size={15} /> {bizForm.formState.isSubmitting ? 'Inahifadhi...' : 'Hifadhi Mabadiliko'}
              </button>
            </form>
          </div>
        </div>
      )}

      {activeTab === 'akaunti' && (
        <div style={{ maxWidth: 560 }}>
          <div className="card">
            <h2 style={{ fontSize: '1rem', marginBottom: 20 }}>Akaunti Yangu</h2>
            <div style={{ marginBottom: 16, padding: 12, background: 'var(--color-bg)', borderRadius: 8, fontSize: '0.875rem' }}>
              <span style={{ color: 'var(--color-text-muted)' }}>Barua Pepe: </span>
              <span style={{ fontWeight: 600 }}>{user?.email}</span>
            </div>
            <form onSubmit={profileForm.handleSubmit(saveProfile)} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div className="form-group">
                <label className="form-label">Jina Kamili</label>
                <input className="form-control" {...profileForm.register('full_name')} />
              </div>
              <div className="form-group">
                <label className="form-label">Namba ya Simu</label>
                <input className="form-control" {...profileForm.register('phone')} />
              </div>
              <button type="submit" className="btn btn-primary" style={{ alignSelf: 'flex-start' }}
                disabled={profileForm.formState.isSubmitting}>
                <Save size={15} /> {profileForm.formState.isSubmitting ? 'Inahifadhi...' : 'Hifadhi'}
              </button>
            </form>
          </div>

          {/* Change Password */}
          <div className="card" style={{ marginTop: 16 }}>
            <h2 style={{ fontSize: '1rem', marginBottom: 12 }}>Nywila</h2>
            <p style={{ fontSize: '0.875rem', color: 'var(--color-text-muted)', marginBottom: 12 }}>
              Kutaka kubadilisha nywila? Tutakutumia barua pepe ya kubadilisha.
            </p>
            <button className="btn btn-secondary" onClick={async () => {
              if (!user?.email) return
              const { error } = await supabase.auth.resetPasswordForEmail(user.email)
              if (error) toast.error('Hitilafu imetokea')
              else toast.success('Barua pepe ya kubadilisha nywila imetumwa')
            }}>
              Tuma Barua Pepe ya Kubadilisha Nywila
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
