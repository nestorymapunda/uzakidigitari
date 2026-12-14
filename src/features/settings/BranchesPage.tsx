import { useEffect, useState } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import { supabase } from '../../lib/supabase'
import { GitBranch, Plus, Edit2, X, ToggleLeft, ToggleRight, Trash2 } from 'lucide-react'
import { useForm } from 'react-hook-form'
import toast from 'react-hot-toast'
import type { Branch } from '../../lib/types'

interface BranchForm {
  name: string
  location: string
}

export function BranchesPage() {
  const { activeBusiness, refreshBusinesses, myMembership } = useAuth()
  const [branches, setBranches] = useState<Branch[]>([])
  const [loading, setLoading] = useState(true)
  const [modalOpen, setModalOpen] = useState(false)
  const [editBranch, setEditBranch] = useState<Branch | null>(null)

  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<BranchForm>()

  const isAdmin = myMembership?.role === 'OWNER_ADMIN'

  useEffect(() => {
    if (activeBusiness) loadBranches()
  }, [activeBusiness?.id])

  async function loadBranches() {
    setLoading(true)
    const { data } = await supabase
      .from('branches')
      .select('*')
      .eq('business_id', activeBusiness!.id)
      .order('name')
    setBranches(data ?? [])
    setLoading(false)
  }

  function openAdd() {
    setEditBranch(null)
    reset({ name: '', location: '' })
    setModalOpen(true)
  }

  function openEdit(b: Branch) {
    setEditBranch(b)
    reset({ name: b.name, location: b.location ?? '' })
    setModalOpen(true)
  }

  async function onSubmit(data: BranchForm) {
    try {
      if (editBranch) {
        const { error } = await supabase.from('branches')
          .update({ ...data, updated_at: new Date().toISOString() })
          .eq('id', editBranch.id)
        if (error) throw error
        toast.success('Tawi limesasishwa')
      } else {
        const { error } = await supabase.from('branches').insert({
          ...data,
          business_id: activeBusiness!.id,
        })
        if (error) throw error
        toast.success('Tawi jipya limeongezwa')
      }
      setModalOpen(false)
      loadBranches()
      refreshBusinesses()
    } catch (err: any) {
      toast.error(err.message ?? 'Hitilafu imetokea')
    }
  }

  async function removeBranch(b: Branch) {
    const activeCount = branches.filter(branch => branch.is_active).length
    if (b.is_active && activeCount <= 1) {
      toast.error('Biashara lazima ibaki na tawi moja angalau')
      return
    }
    if (!confirm(`Ondoa tawi "${b.name}" kwenye mfumo?`)) return
    const [{ count: sales }, { count: transfers }] = await Promise.all([
      supabase.from('receipts').select('id', { count: 'exact', head: true }).eq('branch_id', b.id),
      supabase.from('stock_transfers').select('id', { count: 'exact', head: true }).or(`from_branch_id.eq.${b.id},to_branch_id.eq.${b.id}`),
    ])
    if ((sales ?? 0) > 0 || (transfers ?? 0) > 0) {
      toast.error('Tawi hili lina mauzo au uhamisho, haliwezi kuondolewa')
      return
    }
    await supabase.from('inventory').delete().eq('branch_id', b.id)
    const { error } = await supabase.from('branches').delete().eq('id', b.id)
    if (error) toast.error('Imeshindwa kuondoa tawi')
    else {
      toast.success('Tawi limeondolewa')
      loadBranches()
      refreshBusinesses()
    }
  }

  async function toggleBranch(b: Branch) {
    const { error } = await supabase.from('branches')
      .update({ is_active: !b.is_active }).eq('id', b.id)
    if (error) toast.error('Hitilafu imetokea')
    else {
      toast.success(b.is_active ? 'Tawi limezimwa' : 'Tawi limewezeshwa')
      loadBranches()
    }
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Matawi</h1>
          <p className="page-subtitle">{branches.length} matawi · {activeBusiness?.name}</p>
        </div>
        {isAdmin && (
          <button className="btn btn-primary" onClick={openAdd}><Plus size={16} /> Ongeza Tawi</button>
        )}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 16 }}>
        {loading ? (
          [...Array(3)].map((_, i) => (
            <div key={i} className="skeleton" style={{ height: 120, borderRadius: 'var(--radius-md)' }} />
          ))
        ) : branches.map(b => (
          <div key={b.id} className="card" style={{ opacity: b.is_active ? 1 : 0.6 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div style={{
                  width: 40, height: 40, borderRadius: 'var(--radius-md)', background: 'var(--color-brand-alpha)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-brand)',
                }}>
                  <GitBranch size={18} />
                </div>
                <div>
                  <div style={{ fontWeight: 700, fontFamily: 'var(--font-heading)' }}>{b.name}</div>
                  <div style={{ fontSize: '0.8125rem', color: 'var(--color-text-muted)' }}>
                    {b.location ?? 'Mahali haijabainishwa'}
                  </div>
                </div>
              </div>
              <span className={`badge ${b.is_active ? 'badge-success' : 'badge-danger'}`}>
                {b.is_active ? 'Inafanya Kazi' : 'Imezimwa'}
              </span>
            </div>

            {isAdmin && (
              <div style={{ display: 'flex', gap: 8, marginTop: 16, paddingTop: 12, borderTop: '1px solid var(--color-border)' }}>
                <button className="btn btn-secondary btn-sm" onClick={() => openEdit(b)}>
                  <Edit2 size={13} /> Hariri
                </button>
                <button className="btn btn-ghost btn-sm"
                  onClick={() => toggleBranch(b)}
                  style={{ color: b.is_active ? 'var(--color-danger)' : 'var(--color-success)' }}>
                  {b.is_active ? <><ToggleRight size={14} /> Zimia</> : <><ToggleLeft size={14} /> Wezesha</>}
                </button>
                <button className="btn btn-ghost btn-sm" onClick={() => removeBranch(b)} style={{ color: 'var(--color-danger)' }}>
                  <Trash2 size={14} /> Ondoa
                </button>
              </div>
            )}
          </div>
        ))}
      </div>

      {branches.length === 0 && !loading && (
        <div className="empty-state" style={{ padding: '60px 0' }}>
          <div className="empty-state-icon"><GitBranch size={32} /></div>
          <h3>Hakuna matawi</h3>
          <p>Ongeza tawi la kwanza la biashara yako</p>
        </div>
      )}

      {modalOpen && (
        <div className="modal-overlay">
          <div className="modal" style={{ maxWidth: 400 }}>
            <div className="modal-header">
              <h2 style={{ fontSize: '1.125rem' }}>{editBranch ? 'Hariri Tawi' : 'Ongeza Tawi Jipya'}</h2>
              <button className="btn btn-ghost btn-icon" onClick={() => setModalOpen(false)}><X size={20} /></button>
            </div>
            <form onSubmit={handleSubmit(onSubmit)}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div className="form-group">
                  <label className="form-label">Jina la Tawi *</label>
                  <input className="form-control" placeholder="Mfano: Tawi Kuu - Kariakoo"
                    {...register('name', { required: 'Jina linahitajika' })} />
                  {errors.name && <span className="form-error">{errors.name.message}</span>}
                </div>
                <div className="form-group">
                  <label className="form-label">Mahali / Anwani</label>
                  <input className="form-control" placeholder="Mfano: Kariakoo, Dar es Salaam"
                    {...register('location')} />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>Ghairi</button>
                <button type="submit" className="btn btn-primary" disabled={isSubmitting}>
                  {isSubmitting ? 'Inahifadhi...' : editBranch ? 'Hifadhi' : 'Ongeza Tawi'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
