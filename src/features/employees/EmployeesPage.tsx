import { useEffect, useState } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import { supabase } from '../../lib/supabase'
import { ROLE_LABELS } from '../../lib/utils'
import { formatDateTime } from '../../lib/utils'
import { usePermissions, ALL_PERMISSIONS, PERMISSION_GROUPS, DEFAULT_PERMISSIONS_BY_ROLE } from '../../hooks/usePermissions'
import {
  Plus, X, ToggleLeft, ToggleRight, Eye, EyeOff,
  Shield, Key, Pencil, UserCheck, AlertTriangle, Trash2,
  ChevronDown, ChevronUp, CheckSquare, Square,
  User, Phone, Briefcase, Lock, Activity,
} from 'lucide-react'
import { useForm } from 'react-hook-form'
import toast from 'react-hot-toast'

// ─── Types ─────────────────────────────────────────────────────────────────
interface MemberRow {
  id: string
  business_id: string
  branch_id: string | null
  user_id: string
  role: string
  extra_roles?: string[] | null
  is_active: boolean
  wadhifa: string | null
  username: string | null
  last_login_at: string | null
  created_at: string
  profiles: {
    full_name: string | null
    phone: string | null
    avatar_url: string | null
  } | null
  branches: { name: string } | null
  permissions?: string[]
}

interface CreateForm {
  full_name: string
  phone: string
  wadhifa: string
  username: string
  password: string
  confirm_password: string
  role: string
  branch_id: string
  is_active: boolean
}

interface EditForm {
  full_name: string
  phone: string
  wadhifa: string
  role: string
  branch_id: string
  is_active: boolean
}

interface PasswordForm {
  new_password: string
  confirm_password: string
}

// ─── Permission Picker Component ───────────────────────────────────────────
function PermissionPicker({
  selected,
  onChange,
}: {
  selected: string[]
  onChange: (perms: string[]) => void
  role?: string
}) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set(PERMISSION_GROUPS))

  function toggle(perm: string) {
    if (selected.includes(perm)) {
      onChange(selected.filter(p => p !== perm))
    } else {
      onChange([...selected, perm])
    }
  }

  function toggleGroup(group: string) {
    const groupPerms: string[] = ALL_PERMISSIONS.filter(p => p.group === group).map(p => p.key)
    const allSelected = groupPerms.every(p => selected.includes(p))
    if (allSelected) {
      onChange(selected.filter(p => !groupPerms.includes(p)))
    } else {
      const newSelected = [...new Set([...selected, ...groupPerms])]
      onChange(newSelected)
    }
  }

  return (
    <div style={{ border: '1px solid var(--color-border)', borderRadius: 'var(--radius-md)', overflow: 'hidden' }}>
      {PERMISSION_GROUPS.map(group => {
        const groupPerms = ALL_PERMISSIONS.filter(p => p.group === group)
        const selectedCount = groupPerms.filter(p => selected.includes(p.key)).length
        const allSelected = selectedCount === groupPerms.length
        const isExpanded = expanded.has(group)

        return (
          <div key={group} style={{ borderBottom: '1px solid var(--color-border)' }}>
            <div
              style={{
                display: 'flex', alignItems: 'center', gap: 8,
                padding: '8px 12px', cursor: 'pointer',
                background: selectedCount > 0 ? 'var(--color-brand-xlight)' : 'var(--color-surface)',
                userSelect: 'none',
              }}
              onClick={() => setExpanded(prev => {
                const next = new Set(prev)
                next.has(group) ? next.delete(group) : next.add(group)
                return next
              })}
            >
              <button
                type="button"
                onClick={e => { e.stopPropagation(); toggleGroup(group) }}
                style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, color: allSelected ? 'var(--color-brand)' : 'var(--color-text-muted)', display: 'flex' }}
              >
                {allSelected
                  ? <CheckSquare size={16} />
                  : selectedCount > 0
                    ? <CheckSquare size={16} style={{ opacity: 0.5 }} />
                    : <Square size={16} />}
              </button>
              <span style={{ flex: 1, fontWeight: 600, fontSize: '0.8125rem', color: 'var(--color-text)' }}>
                {group}
              </span>
              <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
                {selectedCount}/{groupPerms.length}
              </span>
              {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </div>
            {isExpanded && (
              <div style={{ padding: '4px 12px 8px 36px', display: 'flex', flexDirection: 'column', gap: 4, background: 'var(--color-bg)' }}>
                {groupPerms.map(perm => (
                  <label key={perm.key} style={{ display: 'flex', alignItems: 'flex-start', gap: 8, cursor: 'pointer', fontSize: '0.8125rem' }}>
                    <input
                      type="checkbox"
                      checked={selected.includes(perm.key)}
                      onChange={() => toggle(perm.key)}
                      style={{ cursor: 'pointer', marginTop: 2 }}
                    />
                    <span style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
                      <span style={{ color: 'var(--color-text)' }}>{perm.label}</span>
                      {perm.key === 'products.transfer' && (
                        <span style={{ color: 'var(--color-text-muted)', fontSize: '0.72rem' }}>
                          Ruhusu kuhamisha bidhaa kutoka tawi moja kwenda jingine
                        </span>
                      )}
                    </span>
                    <span style={{ color: 'var(--color-text-muted)', fontSize: '0.7rem', fontFamily: 'monospace', marginLeft: 'auto' }}>{perm.key}</span>
                  </label>
                ))}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

// ─── Role badge colors ─────────────────────────────────────────────────────
const roleColors: Record<string, string> = {
  OWNER_ADMIN: '#0F766E',
  MANAGER: '#2563EB',
  ACCOUNTANT: '#0891B2',
  CASHIER: '#0A5C45',
  STOREKEEPER: '#D97706',
  MPESA_AGENT: '#DB2777',
}

const STAFF_ROLES = ['MANAGER', 'ACCOUNTANT', 'CASHIER', 'STOREKEEPER', 'MPESA_AGENT']

function mergeRolePermissions(primary: string, extra: string[]) {
  return [...new Set([primary, ...extra].flatMap(role => DEFAULT_PERMISSIONS_BY_ROLE[role] ?? []))]
}

function ExtraRolePicker({
  primary,
  selected,
  onChange,
}: {
  primary: string
  selected: string[]
  onChange: (roles: string[]) => void
}) {
  return (
    <div className="form-group" style={{ gridColumn: '1 / -1' }}>
      <label className="form-label">Wadhifa wa ziada</label>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {STAFF_ROLES.filter(role => role !== primary).map(role => {
          const active = selected.includes(role)
          return (
            <button
              key={role}
              type="button"
              onClick={() => onChange(active ? selected.filter(item => item !== role) : [...selected, role])}
              style={{
                padding: '4px 10px', borderRadius: 100, fontSize: '0.75rem', fontWeight: 600, cursor: 'pointer',
                background: active ? roleColors[role] : roleColors[role] + '20',
                color: active ? '#fff' : roleColors[role],
                border: `1.5px solid ${roleColors[role]}`,
              }}
            >
              {ROLE_LABELS[role]}
            </button>
          )
        })}
      </div>
      <span style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)' }}>
        Unaweza kumpa mfanyakazi wadhifa zaidi ya mmoja, kwenye tawi moja au matawi yote.
      </span>
    </div>
  )
}

// ─── Activity Modal ────────────────────────────────────────────────────────
function ActivityModal({ member, onClose }: { member: MemberRow; onClose: () => void }) {
  const { activeBusiness } = useAuth()
  const [logs, setLogs] = useState<any[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    async function load() {
      setLoading(true)
      const { data } = await supabase
        .from('audit_logs')
        .select('*')
        .eq('business_id', activeBusiness!.id)
        .eq('user_id', member.user_id)
        .order('created_at', { ascending: false })
        .limit(50)
      setLogs(data ?? [])
      setLoading(false)
    }
    load()
  }, [member.user_id, activeBusiness?.id])

  const actionColors: Record<string, string> = {
    LOGIN: '#2563EB',
    EMPLOYEE_CREATED: '#0A5C45',
    EMPLOYEE_UPDATED: '#D97706',
    EMPLOYEE_ACTIVATED: '#059669',
    EMPLOYEE_DEACTIVATED: '#DC2626',
    EMPLOYEE_PASSWORD_RESET: '#0F766E',
    SALE_CREATED: '#0A5C45',
    RECEIPT_VOIDED: '#DC2626',
  }

  return (
    <div className="modal-overlay">
      <div className="modal" style={{ maxWidth: 560, maxHeight: '90vh', overflowY: 'auto' }}>
        <div className="modal-header" style={{ position: 'sticky', top: 0, background: 'var(--color-surface)', zIndex: 10 }}>
          <h2 style={{ fontSize: '1.125rem', display: 'flex', alignItems: 'center', gap: 8 }}>
            <Activity size={18} /> Historia ya Shughuli — {member.profiles?.full_name}
          </h2>
          <button className="btn btn-ghost btn-icon" onClick={onClose}><X size={20} /></button>
        </div>
        <div className="modal-body">
          {loading ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {[...Array(6)].map((_, i) => <div key={i} className="skeleton skeleton-text" style={{ height: 40 }} />)}
            </div>
          ) : logs.length === 0 ? (
            <div className="empty-state" style={{ padding: '30px 0' }}>
              <div className="empty-state-icon"><Activity size={24} /></div>
              <h3 style={{ fontSize: '0.9rem' }}>Hakuna shughuli zilizorekodiwa</h3>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {logs.map(log => (
                <div key={log.id} style={{
                  display: 'flex', alignItems: 'flex-start', gap: 10,
                  padding: '8px 10px', borderRadius: 'var(--radius-sm)',
                  background: 'var(--color-bg)', border: '1px solid var(--color-border)',
                  fontSize: '0.8125rem',
                }}>
                  <span style={{
                    padding: '2px 8px', borderRadius: 100, fontSize: '0.7rem', fontWeight: 600, flexShrink: 0,
                    background: (actionColors[log.action] ?? '#6B7280') + '20',
                    color: actionColors[log.action] ?? '#6B7280',
                    fontFamily: 'monospace',
                  }}>
                    {log.action}
                  </span>
                  <span style={{ color: 'var(--color-text-muted)', fontSize: '0.75rem', marginLeft: 'auto', whiteSpace: 'nowrap' }}>
                    {formatDateTime(log.created_at)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="modal-footer" style={{ position: 'sticky', bottom: 0, background: 'var(--color-surface)', zIndex: 10 }}>
          <button type="button" className="btn btn-secondary" onClick={onClose}>Funga</button>
        </div>
      </div>
    </div>
  )
}

// ─── Main Component ────────────────────────────────────────────────────────
export function EmployeesPage() {
  const { activeBusiness, activeBranch, branches } = useAuth()
  const { isAdmin } = usePermissions()

  const [members, setMembers] = useState<MemberRow[]>([])
  const [loading, setLoading] = useState(true)
  const [roleFilter, setRoleFilter] = useState<string | null>(null)

  // Modal state
  const [createModal, setCreateModal] = useState(false)
  const [editModal, setEditModal] = useState<MemberRow | null>(null)
  const [viewModal, setViewModal] = useState<MemberRow | null>(null)
  const [passwordModal, setPasswordModal] = useState<MemberRow | null>(null)
  const [permissionsModal, setPermissionsModal] = useState<MemberRow | null>(null)
  const [activityModal, setActivityModal] = useState<MemberRow | null>(null)
  const [deactivateConfirm, setDeactivateConfirm] = useState<MemberRow | null>(null)

  // Permission picker state
  const [createPermissions, setCreatePermissions] = useState<string[]>([])
  const [editPermissions, setEditPermissions] = useState<string[]>([])
  const [editOnlyPermissions, setEditOnlyPermissions] = useState<string[]>([])
  const [createExtraRoles, setCreateExtraRoles] = useState<string[]>([])
  const [editExtraRoles, setEditExtraRoles] = useState<string[]>([])

  const [showPw, setShowPw] = useState(false)
  const [showConfirmPw, setShowConfirmPw] = useState(false)
  // Forms
  const createForm = useForm<CreateForm>({ defaultValues: { role: 'CASHIER', is_active: true, branch_id: '' } })
  const [memberPage, setMemberPage] = useState(0)
  const editForm = useForm<EditForm>()
  const passwordForm = useForm<PasswordForm>()

  useEffect(() => {
    if (activeBusiness && activeBranch) {
      setMemberPage(0)
      loadMembers()
    }
  }, [activeBusiness?.id, activeBranch?.id])

  // When role changes in create form, set default permissions
  const watchCreateRole = createForm.watch('role')
  const watchEditRole = editForm.watch('role')
  useEffect(() => {
    setCreateExtraRoles(current => current.filter(role => role !== watchCreateRole))
    setCreatePermissions(mergeRolePermissions(watchCreateRole, createExtraRoles.filter(role => role !== watchCreateRole)))
  }, [watchCreateRole])

  async function loadMembers() {
    setLoading(true)
    const { data, error } = await supabase
      .from('business_members')
      .select('*, branches(name)')
      .eq('business_id', activeBusiness!.id)
      .order('created_at')

    if (error) { toast.error('Hitilafu ya kupakia wafanyakazi'); setLoading(false); return }

    const rows = data ?? []
    const userIds = rows.map(m => m.user_id).filter(Boolean)
    const profileMap: Record<string, MemberRow['profiles']> = {}
    if (userIds.length > 0) {
      const { data: profiles } = await supabase
        .from('profiles')
        .select('id, full_name, phone, avatar_url')
        .in('id', userIds)
      for (const profile of profiles ?? []) {
        profileMap[profile.id] = profile
      }
    }
    const memberIds = rows.filter(m => m.role !== 'OWNER_ADMIN').map(m => m.id)

    let permMap: Record<string, string[]> = {}
    if (memberIds.length > 0) {
      const { data: permsData } = await supabase
        .from('employee_permissions')
        .select('member_id, permission')
        .in('member_id', memberIds)

      for (const p of (permsData ?? [])) {
        if (!permMap[p.member_id]) permMap[p.member_id] = []
        permMap[p.member_id].push(p.permission)
      }
    }

    setMembers(rows.map(m => ({
      ...m,
      profiles: profileMap[m.user_id] ?? null,
      permissions: m.role === 'OWNER_ADMIN' ? ['all'] : (permMap[m.id] ?? []),
    })))
    setLoading(false)
  }

  // ─── Create Employee ─────────────────────────────────────────────────────
  async function onCreateEmployee(data: CreateForm) {
    if (data.password !== data.confirm_password) {
      createForm.setError('confirm_password', { message: 'Maneno ya siri hayafanani' })
      return
    }
    try {
      // Create employee using existing RPC (without PIN param)
      const { data: created, error } = await supabase.rpc('fn_create_employee', {
        p_business_id: activeBusiness!.id,
        p_branch_id: data.branch_id || '00000000-0000-0000-0000-000000000000',
        p_full_name: data.full_name,
        p_phone: data.phone,
        p_wadhifa: data.wadhifa,
        p_username: data.username,
        p_password: data.password,
        p_role: data.role,
        p_is_active: data.is_active,
        p_permissions: createPermissions,
      })
      if (error) throw error
      const memberId = created?.member_id as string | undefined
      if (memberId && createExtraRoles.length > 0) {
        const { error: roleError } = await supabase.rpc('fn_set_employee_roles', {
          p_member_id: memberId,
          p_extra_roles: createExtraRoles.filter(role => role !== data.role),
        })
        if (roleError) throw roleError
      }

      toast.success(`✓ Mfanyakazi ${data.full_name} ameundwa. Barua pepe: ${data.username}`)
      setCreateModal(false)
      createForm.reset({ role: 'CASHIER', is_active: true, branch_id: '' })
      setCreatePermissions(DEFAULT_PERMISSIONS_BY_ROLE['CASHIER'])
      setCreateExtraRoles([])
      loadMembers()
    } catch (err: any) {
      toast.error(err.message ?? 'Hitilafu imetokea')
    }
  }

  // ─── Edit Employee ───────────────────────────────────────────────────────
  function openEditModal(m: MemberRow) {
    editForm.reset({
      full_name: m.profiles?.full_name ?? '',
      phone: m.profiles?.phone ?? '',
      wadhifa: m.wadhifa ?? '',
      role: m.role,
      branch_id: m.branch_id ?? '',
      is_active: m.is_active,
    })
    setEditPermissions(m.permissions ?? [])
    setEditExtraRoles((m.extra_roles ?? []).filter(role => role !== m.role))
    setEditModal(m)
  }

  async function onEditEmployee(data: EditForm) {
    if (!editModal) return
    try {
      const { error } = await supabase.rpc('fn_update_employee', {
        p_member_id: editModal.id,
        p_full_name: data.full_name,
        p_phone: data.phone,
        p_wadhifa: data.wadhifa,
        p_role: data.role,
        p_branch_id: data.branch_id || '00000000-0000-0000-0000-000000000000',
        p_is_active: data.is_active,
        p_permissions: editPermissions,
      })
      if (error) throw error
      const { error: roleError } = await supabase.rpc('fn_set_employee_roles', {
        p_member_id: editModal.id,
        p_extra_roles: editExtraRoles.filter(role => role !== data.role),
      })
      if (roleError) throw roleError
      toast.success('✓ Taarifa za mfanyakazi zimesasishwa')
      setEditModal(null)
      loadMembers()
    } catch (err: any) {
      toast.error(err.message ?? 'Hitilafu imetokea')
    }
  }

  // ─── Toggle Active ───────────────────────────────────────────────────────
  async function removeEmployee(m: MemberRow) {
    if (m.role === 'OWNER_ADMIN') {
      toast.error('Mmiliki hawezi kuondolewa')
      return
    }
    const name = m.profiles?.full_name ?? m.username ?? 'mfanyakazi huyu'
    if (!confirm(`Ondoa ${name} kwenye mfumo? Hawezi kuingia tena.`)) return
    try {
      const { error } = await supabase.rpc('fn_delete_employee', { p_member_id: m.id })
      if (error) throw error
      toast.success(`${name} ameondolewa`)
      if (viewModal?.id === m.id) setViewModal(null)
      loadMembers()
    } catch (err: any) {
      toast.error(err.message ?? 'Imeshindwa kumwondoa mfanyakazi')
    }
  }

  async function confirmToggleActive(m: MemberRow) {
    if (m.is_active) {
      // Deactivating — show confirmation
      setDeactivateConfirm(m)
    } else {
      await doToggleActive(m, true)
    }
  }

  async function doToggleActive(m: MemberRow, newState: boolean) {
    try {
      const { error } = await supabase.rpc('fn_toggle_employee_status', {
        p_member_id: m.id,
        p_is_active: newState,
      })
      if (error) throw error
      toast.success(newState
        ? `✓ ${m.profiles?.full_name ?? 'Mfanyakazi'} amewezeshwa — Anaweza kuingia tena`
        : `✓ ${m.profiles?.full_name ?? 'Mfanyakazi'} amezimwa — Hawezi kuingia`)
      setDeactivateConfirm(null)
      loadMembers()
    } catch (err: any) {
      toast.error(err.message ?? 'Hitilafu imetokea')
    }
  }

  // ─── Reset Password ──────────────────────────────────────────────────────
  async function onResetPassword(data: PasswordForm) {
    if (!passwordModal) return
    if (data.new_password !== data.confirm_password) {
      passwordForm.setError('confirm_password', { message: 'Maneno ya siri hayafanani' })
      return
    }
    try {
      const { error } = await supabase.rpc('fn_reset_employee_password', {
        p_member_id: passwordModal.id,
        p_new_password: data.new_password,
      })
      if (error) throw error
      toast.success('✓ Nenosiri limebadilishwa')
      setPasswordModal(null)
      passwordForm.reset()
    } catch (err: any) {
      toast.error(err.message ?? 'Hitilafu imetokea')
    }
  }

  // ─── Permissions Only Edit ───────────────────────────────────────────────
  function openPermissionsModal(m: MemberRow) {
    setEditOnlyPermissions(m.permissions ?? [])
    setPermissionsModal(m)
  }

  async function onSavePermissions() {
    if (!permissionsModal) return
    try {
      const { error } = await supabase.rpc('fn_update_employee', {
        p_member_id: permissionsModal.id,
        p_full_name: permissionsModal.profiles?.full_name ?? '',
        p_phone: permissionsModal.profiles?.phone ?? '',
        p_wadhifa: permissionsModal.wadhifa ?? '',
        p_role: permissionsModal.role,
        p_branch_id: (permissionsModal as any).branch_id || '00000000-0000-0000-0000-000000000000',
        p_is_active: permissionsModal.is_active,
        p_permissions: editOnlyPermissions,
      })
      if (error) throw error
      toast.success('✓ Ruhusa zimesasishwa')
      setPermissionsModal(null)
      loadMembers()
    } catch (err: any) {
      toast.error(err.message ?? 'Hitilafu imetokea')
    }
  }

  // Count non-admin workers
  const branchMembers = members.filter(m => m.role === 'OWNER_ADMIN' || !m.branch_id || m.branch_id === activeBranch?.id)
  const workerCount = branchMembers.filter(m => m.role !== 'OWNER_ADMIN').length
  const visibleMembers = roleFilter
    ? branchMembers.filter(m => m.role === roleFilter || (m.extra_roles ?? []).includes(roleFilter))
    : branchMembers
  const memberPageSize = 10
  const memberPageCount = Math.max(1, Math.ceil(visibleMembers.length / memberPageSize))
  const pagedMembers = visibleMembers.slice(memberPage * memberPageSize, memberPage * memberPageSize + memberPageSize)

  // ─── Render ──────────────────────────────────────────────────────────────
  return (
    <div>
      {/* Page Header */}
      <div className="page-header">
        <div>
          <h1 className="page-title">Wafanyakazi</h1>
          <p className="page-subtitle">
            {loading ? '...' : `${activeBranch?.name ?? 'Tawi'} · ${workerCount} mfanyakazi${workerCount !== 1 ? '' : ''} (+ Mmiliki/Admin)`}
          </p>
        </div>
        {isAdmin && (
          <button className="btn btn-primary" onClick={() => { createForm.reset({ role: 'CASHIER', is_active: true, branch_id: activeBranch?.id ?? '' }); setCreateModal(true) }}>
            <Plus size={16} /> Ongeza Mfanyakazi
          </button>
        )}
      </div>

      {/* Security notice for non-admins */}
      {!isAdmin && (
        <div style={{
          background: 'var(--color-warning-light, #fffbeb)',
          border: '1px solid #fbbf24',
          borderRadius: 'var(--radius-md)',
          padding: '10px 14px',
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          marginBottom: 16,
          fontSize: '0.8125rem',
          color: '#92400e',
        }}>
          <AlertTriangle size={16} />
          Unaweza kuona wafanyakazi tu. Usimamizi wa akaunti unahitaji ruhusa ya Admin.
        </div>
      )}

      {/* Role Legend */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 20, flexWrap: 'wrap' }}>
        {Object.entries(ROLE_LABELS).map(([role, label]) => {
          const active = roleFilter === role
          const count = branchMembers.filter(m => m.role === role || (m.extra_roles ?? []).includes(role)).length
          return (
            <button
              key={role}
              type="button"
              onClick={() => { setRoleFilter(active ? null : role); setMemberPage(0) }}
              style={{
                padding: '4px 10px', borderRadius: 100, fontSize: '0.75rem', fontWeight: 600, cursor: 'pointer',
                background: active ? roleColors[role] : roleColors[role] + '20',
                color: active ? '#fff' : roleColors[role],
                border: `1.5px solid ${roleColors[role]}`,
              }}
            >
              {label} ({count})
            </button>
          )
        })}
      </div>

      {/* Members Table */}
      <div className="table-wrapper">
        <table>
          <thead>
            <tr>
              <th>Jina</th>
              <th>Simu</th>
              <th>Barua pepe</th>
              <th>Wadhifa</th>
              <th>Role</th>
              <th>Tawi</th>
              <th>Hali</th>
              <th>Mara ya Mwisho</th>
              <th>Vitendo</th>
              <th>Ondoa</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              [...Array(4)].map((_, i) => (
                <tr key={i}>{[...Array(10)].map((_, j) => <td key={j}><div className="skeleton skeleton-text" /></td>)}</tr>
              ))
            ) : visibleMembers.length === 0 ? (
              <tr>
                <td colSpan={10}>
                  <div className="empty-state" style={{ padding: '40px 0' }}>
                    <div className="empty-state-icon"><UserCheck size={28} /></div>
                    <h3>{roleFilter ? `Hakuna ${ROLE_LABELS[roleFilter] ?? 'wafanyakazi'}` : 'Hakuna wafanyakazi bado'}</h3>
                    {isAdmin && !roleFilter && <p>Bonyeza "+ Ongeza Mfanyakazi" kuanza</p>}
                  </div>
                </td>
              </tr>
            ) : pagedMembers.map(m => (
              <tr key={m.id} style={{ opacity: m.is_active ? 1 : 0.55 }}>
                <td>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <div style={{
                      width: 34, height: 34, borderRadius: '50%',
                      background: roleColors[m.role] + '30',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      fontWeight: 700, color: roleColors[m.role], fontSize: '0.875rem', flexShrink: 0,
                    }}>
                      {(m.profiles?.full_name ?? 'U').charAt(0).toUpperCase()}
                    </div>
                    <div style={{ fontWeight: 600, fontSize: '0.875rem' }}>{m.profiles?.full_name ?? 'Mtumiaji'}</div>
                  </div>
                </td>
                <td style={{ fontFamily: 'monospace', fontSize: '0.8125rem' }}>{m.profiles?.phone ?? '—'}</td>
                <td style={{ fontFamily: 'monospace', fontSize: '0.8125rem', color: 'var(--color-brand)' }}>
                  {m.username ?? '—'}
                </td>
                <td style={{ fontSize: '0.8125rem', color: 'var(--color-text-muted)' }}>{m.wadhifa ?? '—'}</td>
                <td>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                    <span style={{
                      padding: '3px 10px', borderRadius: 100, fontSize: '0.75rem', fontWeight: 600,
                      background: roleColors[m.role] + '20', color: roleColors[m.role],
                    }}>
                      {ROLE_LABELS[m.role] ?? m.role}
                    </span>
                    {(m.extra_roles ?? []).map(role => (
                      <span key={role} style={{
                        padding: '3px 10px', borderRadius: 100, fontSize: '0.75rem', fontWeight: 600,
                        background: roleColors[role] + '20', color: roleColors[role],
                      }}>
                        {ROLE_LABELS[role] ?? role}
                      </span>
                    ))}
                  </div>
                </td>
                <td style={{ fontSize: '0.8125rem' }}>
                  {m.role === 'OWNER_ADMIN' || !m.branch_id ? 'Matawi yote' : (m.branches?.name ?? 'Tawi')}
                </td>
                <td>
                  <span className={`badge ${m.is_active ? 'badge-success' : 'badge-danger'}`}>
                    {m.is_active ? 'Anafanya kazi' : 'Amesimamishwa'}
                  </span>
                </td>
                <td style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
                  {m.last_login_at ? formatDateTime(m.last_login_at) : 'Hajaingia'}
                </td>
                <td>
                  <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                    {/* View */}
                    {isAdmin && (
                      <button className="btn btn-ghost btn-sm btn-icon" onClick={() => setViewModal(m)} title="Angalia Taarifa">
                        <Eye size={15} />
                      </button>
                    )}

                    {m.role !== 'OWNER_ADMIN' && isAdmin && (
                      <>
                        {/* Edit */}
                        <button className="btn btn-ghost btn-sm btn-icon" onClick={() => openEditModal(m)} title="Hariri" style={{ color: 'var(--color-brand)' }}>
                          <Pencil size={15} />
                        </button>
                        {/* Permissions */}
                        <button className="btn btn-ghost btn-sm btn-icon" onClick={() => openPermissionsModal(m)} title="Badilisha Ruhusa" style={{ color: '#D97706' }}>
                          <Shield size={15} />
                        </button>
                        {/* Reset Password */}
                        <button className="btn btn-ghost btn-sm btn-icon" onClick={() => { setPasswordModal(m); passwordForm.reset() }} title="Reset Password" style={{ color: '#0F766E' }}>
                          <Key size={15} />
                        </button>
                        {/* View Activity */}
                        <button className="btn btn-ghost btn-sm btn-icon" onClick={() => setActivityModal(m)} title="Historia ya Shughuli" style={{ color: '#2563EB' }}>
                          <Activity size={15} />
                        </button>
                        {/* Toggle Active */}
                        <button
                          className="btn btn-ghost btn-sm btn-icon"
                          onClick={() => confirmToggleActive(m)}
                          title={m.is_active ? 'Zima Akaunti' : 'Washa Akaunti'}
                          style={{ color: m.is_active ? 'var(--color-danger)' : 'var(--color-success)' }}
                        >
                          {m.is_active ? <ToggleRight size={18} /> : <ToggleLeft size={18} />}
                        </button>
                      </>
                    )}

                    {/* Non-admin can view their own activity */}
                    {m.role === 'OWNER_ADMIN' && !isAdmin && (
                      <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>Mmiliki</span>
                    )}
                  </div>
                </td>
                <td>
                  {m.role !== 'OWNER_ADMIN' && isAdmin && (
                    <button
                      className="btn btn-ghost btn-sm"
                      onClick={() => removeEmployee(m)}
                      title="Ondoa kwenye mfumo"
                      style={{ color: 'var(--color-danger)' }}
                    >
                      <Trash2 size={14} /> Ondoa
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {!loading && visibleMembers.length > 0 && (
        <div className="sales-pager">
          <button type="button" className="btn btn-secondary" disabled={memberPage === 0} onClick={() => setMemberPage(current => Math.max(0, current - 1))}>
            Rudi
          </button>
          <span>Ukurasa {memberPage + 1} kati ya {memberPageCount} · mistari {visibleMembers.length}</span>
          <button type="button" className="btn btn-secondary" disabled={memberPage + 1 >= memberPageCount} onClick={() => setMemberPage(current => current + 1)}>
            Ifuatayo
          </button>
        </div>
      )}

      {/* ── CREATE EMPLOYEE MODAL ─────────────────────────────────────── */}
      {createModal && (
        <div className="modal-overlay">
          <div className="modal" style={{ maxWidth: 620, maxHeight: '92vh', overflowY: 'auto' }}>
            <div className="modal-header" style={{ position: 'sticky', top: 0, background: 'var(--color-surface)', zIndex: 10 }}>
              <h2 style={{ fontSize: '1.125rem', display: 'flex', alignItems: 'center', gap: 8 }}>
                <UserCheck size={18} /> Ongeza Mfanyakazi Mpya
              </h2>
              <button className="btn btn-ghost btn-icon" onClick={() => setCreateModal(false)}><X size={20} /></button>
            </div>
            <form onSubmit={createForm.handleSubmit(onCreateEmployee)}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>

                {/* Personal Info */}
                <div style={{ background: 'var(--color-bg)', borderRadius: 'var(--radius-md)', padding: 14 }}>
                  <div style={{ fontWeight: 600, fontSize: '0.8125rem', color: 'var(--color-text-muted)', marginBottom: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <User size={14} /> Taarifa za Kibinafsi
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                    <div className="form-group" style={{ gridColumn: '1 / -1' }}>
                      <label className="form-label">Jina Kamili *</label>
                      <input className="form-control" placeholder="mfano: John Mwangi"
                        {...createForm.register('full_name', { required: 'Inahitajika' })} />
                      {createForm.formState.errors.full_name && <span className="form-error">{createForm.formState.errors.full_name.message}</span>}
                    </div>
                    <div className="form-group">
                      <label className="form-label"><Phone size={12} style={{ display: 'inline', marginRight: 4 }} />Namba ya Simu</label>
                      <input className="form-control" placeholder="0712345678" {...createForm.register('phone')} />
                    </div>
                    <div className="form-group">
                      <label className="form-label"><Briefcase size={12} style={{ display: 'inline', marginRight: 4 }} />Wadhifa (Jina la Kazi)</label>
                      <input className="form-control" placeholder="mfano: Kaimu Duka" {...createForm.register('wadhifa')} />
                    </div>
                  </div>
                </div>

                {/* Login Info */}
                <div style={{ background: 'var(--color-bg)', borderRadius: 'var(--radius-md)', padding: 14 }}>
                  <div style={{ fontWeight: 600, fontSize: '0.8125rem', color: 'var(--color-text-muted)', marginBottom: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Lock size={14} /> Taarifa za Kuingia
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                    <div className="form-group" style={{ gridColumn: '1 / -1' }}>
                      <label className="form-label">Barua pepe *</label>
                      <input className="form-control" type="email" placeholder="mfano: john@duka.com"
                        {...createForm.register('username', {
                          required: 'Barua pepe inahitajika',
                          pattern: { value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/, message: 'Weka barua pepe halali' }
                        })} />
                      {createForm.formState.errors.username && <span className="form-error">{createForm.formState.errors.username.message}</span>}
                      <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>Hii ndiyo akaunti ya kuingia</span>
                    </div>
                    <div className="form-group">
                      <label className="form-label">Password *</label>
                      <div style={{ position: 'relative' }}>
                        <input className="form-control" type={showPw ? 'text' : 'password'} placeholder="Herufi, nambari, au mchanganyiko" style={{ paddingRight: 40 }}
                          {...createForm.register('password', { required: 'Inahitajika', minLength: { value: 8, message: 'Angalau herufi 8' } })} />
                        <button type="button" onClick={() => setShowPw(!showPw)} style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-text-muted)' }}>
                          {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
                        </button>
                      </div>
                      {createForm.formState.errors.password && <span className="form-error">{createForm.formState.errors.password.message}</span>}
                    </div>
                    <div className="form-group">
                      <label className="form-label">Thibitisha Password *</label>
                      <div style={{ position: 'relative' }}>
                        <input className="form-control" type={showConfirmPw ? 'text' : 'password'} placeholder="Rudia password" style={{ paddingRight: 40 }}
                          {...createForm.register('confirm_password', { required: 'Inahitajika' })} />
                        <button type="button" onClick={() => setShowConfirmPw(!showConfirmPw)} style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-text-muted)' }}>
                          {showConfirmPw ? <EyeOff size={16} /> : <Eye size={16} />}
                        </button>
                      </div>
                      {createForm.formState.errors.confirm_password && <span className="form-error">{createForm.formState.errors.confirm_password.message}</span>}
                    </div>
                  </div>
                </div>

                {/* Role & Status */}
                <div style={{ background: 'var(--color-bg)', borderRadius: 'var(--radius-md)', padding: 14 }}>
                  <div style={{ fontWeight: 600, fontSize: '0.8125rem', color: 'var(--color-text-muted)', marginBottom: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Shield size={14} /> Wadhifa & Hali
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
                    <div className="form-group" style={{ gridColumn: '1 / 2' }}>
                      <label className="form-label">Role/Wadhifa *</label>
                      <select className="form-control" {...createForm.register('role', { required: true })}>
                        {Object.entries(ROLE_LABELS).filter(([r]) => r !== 'OWNER_ADMIN').map(([role, label]) => (
                          <option key={role} value={role}>{label}</option>
                        ))}
                      </select>
                      <span style={{ fontSize: '0.7rem', color: roleColors[watchCreateRole] ?? 'var(--color-text-muted)', fontWeight: 600 }}>
                        {ROLE_LABELS[watchCreateRole] ?? ''}
                      </span>
                    </div>
                    <div className="form-group">
                      <label className="form-label">Tawi</label>
                      <select className="form-control" {...createForm.register('branch_id')}>
                        <option value="">Matawi yote</option>
                        {branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
                      </select>
                    </div>
                    <div className="form-group">
                      <label className="form-label">Hali</label>
                      <select className="form-control" {...createForm.register('is_active', { setValueAs: v => v === 'true' || v === true })}>
                        <option value="true">Active (Anafanya kazi)</option>
                        <option value="false">Inactive (Imesimamishwa)</option>
                      </select>
                    </div>
                    <ExtraRolePicker
                      primary={watchCreateRole}
                      selected={createExtraRoles}
                      onChange={roles => {
                        setCreateExtraRoles(roles)
                        setCreatePermissions(mergeRolePermissions(watchCreateRole, roles))
                      }}
                    />
                  </div>
                </div>

                {/* Permissions */}
                <div>
                  <div style={{ fontWeight: 600, fontSize: '0.875rem', marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Shield size={14} /> Ruhusa / Permissions
                    <span style={{ marginLeft: 'auto', fontSize: '0.75rem', color: 'var(--color-text-muted)', fontWeight: 400 }}>
                      {createPermissions.length} zimechaguliwa
                    </span>
                  </div>
                  <PermissionPicker selected={createPermissions} onChange={setCreatePermissions} role={watchCreateRole} />
                </div>
              </div>

              <div className="modal-footer" style={{ position: 'sticky', bottom: 0, background: 'var(--color-surface)', zIndex: 10 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setCreateModal(false)}>Ghairi</button>
                <button type="submit" className="btn btn-primary" disabled={createForm.formState.isSubmitting}>
                  {createForm.formState.isSubmitting ? 'Inaunda...' : 'Hifadhi Mfanyakazi'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── EDIT EMPLOYEE MODAL ───────────────────────────────────────── */}
      {editModal && (
        <div className="modal-overlay">
          <div className="modal" style={{ maxWidth: 560, maxHeight: '90vh', overflowY: 'auto' }}>
            <div className="modal-header" style={{ position: 'sticky', top: 0, background: 'var(--color-surface)', zIndex: 10 }}>
              <h2 style={{ fontSize: '1.125rem' }}>Hariri Mfanyakazi — {editModal.profiles?.full_name}</h2>
              <button className="btn btn-ghost btn-icon" onClick={() => setEditModal(null)}><X size={20} /></button>
            </div>
            <form onSubmit={editForm.handleSubmit(onEditEmployee)}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <div className="form-group" style={{ gridColumn: '1 / -1' }}>
                    <label className="form-label">Jina Kamili *</label>
                    <input className="form-control" {...editForm.register('full_name', { required: 'Inahitajika' })} />
                    {editForm.formState.errors.full_name && <span className="form-error">{editForm.formState.errors.full_name.message}</span>}
                  </div>
                  <div className="form-group">
                    <label className="form-label">Namba ya Simu</label>
                    <input className="form-control" {...editForm.register('phone')} />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Wadhifa</label>
                    <input className="form-control" {...editForm.register('wadhifa')} />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Role *</label>
                    <select className="form-control" {...editForm.register('role', { required: true })}>
                      {Object.entries(ROLE_LABELS).filter(([r]) => r !== 'OWNER_ADMIN').map(([role, label]) => (
                        <option key={role} value={role}>{label}</option>
                      ))}
                    </select>
                  </div>
                  <div className="form-group">
                    <label className="form-label">Tawi</label>
                    <select className="form-control" {...editForm.register('branch_id')}>
                      <option value="">Matawi yote</option>
                      {branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
                    </select>
                  </div>
                  <div className="form-group">
                    <label className="form-label">Hali</label>
                    <select className="form-control" {...editForm.register('is_active', { setValueAs: v => v === 'true' || v === true })}>
                      <option value="true">Active (Anafanya kazi)</option>
                      <option value="false">Inactive (Imesimamishwa)</option>
                    </select>
                  </div>
                  <ExtraRolePicker
                    primary={watchEditRole || editModal.role}
                    selected={editExtraRoles.filter(role => role !== (watchEditRole || editModal.role))}
                    onChange={roles => {
                      setEditExtraRoles(roles)
                      setEditPermissions(current => [...new Set([...current, ...mergeRolePermissions(watchEditRole || editModal.role, roles)])])
                    }}
                  />
                </div>

                <div>
                  <div style={{ fontWeight: 600, fontSize: '0.875rem', marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Shield size={14} /> Ruhusa
                    <span style={{ marginLeft: 'auto', fontSize: '0.75rem', color: 'var(--color-text-muted)', fontWeight: 400 }}>
                      {editPermissions.length} zimechaguliwa
                    </span>
                  </div>
                  <PermissionPicker selected={editPermissions} onChange={setEditPermissions} role={editModal.role} />
                </div>
              </div>
              <div className="modal-footer" style={{ position: 'sticky', bottom: 0, background: 'var(--color-surface)', zIndex: 10 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setEditModal(null)}>Ghairi</button>
                <button type="submit" className="btn btn-primary" disabled={editForm.formState.isSubmitting}>
                  {editForm.formState.isSubmitting ? 'Inasasisha...' : 'Hifadhi Mabadiliko'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── VIEW EMPLOYEE MODAL ───────────────────────────────────────── */}
      {viewModal && (
        <div className="modal-overlay">
          <div className="modal" style={{ maxWidth: 460 }}>
            <div className="modal-header">
              <h2 style={{ fontSize: '1.125rem' }}>Taarifa za Mfanyakazi</h2>
              <button className="btn btn-ghost btn-icon" onClick={() => setViewModal(null)}><X size={20} /></button>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {/* Avatar */}
              <div style={{ textAlign: 'center', padding: '12px 0' }}>
                <div style={{
                  width: 56, height: 56, borderRadius: '50%',
                  background: roleColors[viewModal.role] + '30',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  fontWeight: 700, color: roleColors[viewModal.role], fontSize: '1.5rem', margin: '0 auto 8px',
                }}>
                  {(viewModal.profiles?.full_name ?? 'U').charAt(0).toUpperCase()}
                </div>
                <div style={{ fontWeight: 700, fontSize: '1rem' }}>{viewModal.profiles?.full_name ?? 'Mtumiaji'}</div>
                <span style={{ padding: '3px 10px', borderRadius: 100, fontSize: '0.75rem', fontWeight: 600, background: roleColors[viewModal.role] + '20', color: roleColors[viewModal.role] }}>
                  {ROLE_LABELS[viewModal.role] ?? viewModal.role}
                </span>
              </div>

              {/* Info rows */}
              {[
                { label: 'Simu', value: viewModal.profiles?.phone ?? '—' },
                { label: 'Barua pepe', value: viewModal.username ?? '—' },
                { label: 'Wadhifa', value: viewModal.wadhifa ?? '—' },
                { label: 'Role', value: [viewModal.role, ...(viewModal.extra_roles ?? [])].map(role => ROLE_LABELS[role] ?? role).join(', ') },
                { label: 'Tawi', value: viewModal.role === 'OWNER_ADMIN' || !viewModal.branch_id ? 'Matawi yote' : (viewModal.branches?.name ?? 'Tawi') },
                { label: 'Hali', value: viewModal.is_active ? '✓ Anafanya kazi' : '✗ Amesimamishwa' },
                { label: 'Mara ya Mwisho', value: viewModal.last_login_at ? formatDateTime(viewModal.last_login_at) : 'Hajaingia' },
                { label: 'Amejiunga', value: viewModal.created_at ? formatDateTime(viewModal.created_at) : '—' },
              ].map(row => (
                <div key={row.label} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid var(--color-border)', fontSize: '0.875rem' }}>
                  <span style={{ color: 'var(--color-text-muted)', fontWeight: 500 }}>{row.label}</span>
                  <span style={{ fontWeight: 600 }}>{row.value}</span>
                </div>
              ))}

              {/* Permissions */}
              {viewModal.role !== 'OWNER_ADMIN' && (
                <div>
                  <div style={{ fontWeight: 600, fontSize: '0.8125rem', marginBottom: 8 }}>
                    Ruhusa ({viewModal.permissions?.length ?? 0})
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                    {(viewModal.permissions ?? []).map(p => (
                      <span key={p} style={{ padding: '2px 8px', borderRadius: 100, background: 'var(--color-brand-xlight)', color: 'var(--color-brand)', fontSize: '0.7rem' }}>
                        {ALL_PERMISSIONS.find(item => item.key === p)?.label ?? p}
                      </span>
                    ))}
                    {(viewModal.permissions?.length ?? 0) === 0 && <span style={{ fontSize: '0.8125rem', color: 'var(--color-text-muted)' }}>Hakuna ruhusa</span>}
                  </div>
                </div>
              )}
              {viewModal.role === 'OWNER_ADMIN' && (
                <div style={{ background: 'var(--color-brand-xlight)', borderRadius: 'var(--radius-md)', padding: 10, fontSize: '0.8125rem', color: 'var(--color-brand)' }}>
                  ✓ Ruhusa zote — Mmiliki / Admin
                </div>
              )}
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-secondary" onClick={() => setViewModal(null)}>Funga</button>
              {viewModal.role !== 'OWNER_ADMIN' && isAdmin && (
                <button type="button" className="btn btn-primary" onClick={() => { setViewModal(null); openEditModal(viewModal) }}>
                  <Pencil size={14} /> Hariri
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── PASSWORD RESET MODAL ──────────────────────────────────────── */}
      {passwordModal && (
        <div className="modal-overlay">
          <div className="modal" style={{ maxWidth: 400 }}>
            <div className="modal-header">
              <h2 style={{ fontSize: '1.125rem' }}>Reset Password — {passwordModal.profiles?.full_name}</h2>
              <button className="btn btn-ghost btn-icon" onClick={() => setPasswordModal(null)}><X size={20} /></button>
            </div>
            <form onSubmit={passwordForm.handleSubmit(onResetPassword)}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div style={{ background: '#fef3c7', border: '1px solid #fbbf24', borderRadius: 'var(--radius-md)', padding: 10, fontSize: '0.8125rem', color: '#92400e' }}>
                  <strong>Nenosiri jipya</strong> kwa <strong>{passwordModal.profiles?.full_name}</strong>
                  <br />Mfanyakazi ataombwa kubadilisha nenosiri kwenye kuingia kwa mara ya kwanza.
                </div>

                <div className="form-group">
                  <label className="form-label">Nenosiri Jipya *</label>
                  <div style={{ position: 'relative' }}>
                    <input className="form-control" type={showPw ? 'text' : 'password'} style={{ paddingRight: 40 }}
                      {...passwordForm.register('new_password', { required: 'Inahitajika', minLength: { value: 8, message: 'Angalau herufi 8. Herufi, nambari, au mchanganyiko.' } })} />
                    <button type="button" onClick={() => setShowPw(!showPw)} style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-text-muted)' }}>
                      {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                  {passwordForm.formState.errors.new_password && <span className="form-error">{passwordForm.formState.errors.new_password.message}</span>}
                </div>
                <div className="form-group">
                  <label className="form-label">Thibitisha Nenosiri *</label>
                  <input className="form-control" type="password"
                    {...passwordForm.register('confirm_password', { required: 'Inahitajika' })} />
                  {passwordForm.formState.errors.confirm_password && <span className="form-error">{passwordForm.formState.errors.confirm_password.message}</span>}
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setPasswordModal(null)}>Ghairi</button>
                <button type="submit" className="btn btn-primary" disabled={passwordForm.formState.isSubmitting}>
                  {passwordForm.formState.isSubmitting ? 'Inabadilisha...' : 'Badilisha Nenosiri'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── PERMISSIONS-ONLY MODAL ────────────────────────────────────── */}
      {permissionsModal && (
        <div className="modal-overlay">
          <div className="modal" style={{ maxWidth: 520, maxHeight: '90vh', overflowY: 'auto' }}>
            <div className="modal-header" style={{ position: 'sticky', top: 0, background: 'var(--color-surface)', zIndex: 10 }}>
              <h2 style={{ fontSize: '1.125rem' }}>Badilisha Ruhusa — {permissionsModal.profiles?.full_name}</h2>
              <button className="btn btn-ghost btn-icon" onClick={() => setPermissionsModal(null)}><X size={20} /></button>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ fontSize: '0.8125rem', color: 'var(--color-text-muted)' }}>
                Role: <span style={{ fontWeight: 600, color: roleColors[permissionsModal.role] }}>{ROLE_LABELS[permissionsModal.role]}</span> •
                Ruhusa zilizochaguliwa: <span style={{ fontWeight: 600 }}>{editOnlyPermissions.length}</span>
              </div>
              <PermissionPicker selected={editOnlyPermissions} onChange={setEditOnlyPermissions} role={permissionsModal.role} />
            </div>
            <div className="modal-footer" style={{ position: 'sticky', bottom: 0, background: 'var(--color-surface)', zIndex: 10 }}>
              <button type="button" className="btn btn-secondary" onClick={() => setPermissionsModal(null)}>Ghairi</button>
              <button type="button" className="btn btn-primary" onClick={onSavePermissions}>
                Hifadhi Ruhusa
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── ACTIVITY MODAL ────────────────────────────────────────────── */}
      {activityModal && (
        <ActivityModal member={activityModal} onClose={() => setActivityModal(null)} />
      )}

      {/* ── DEACTIVATE CONFIRM DIALOG ─────────────────────────────────── */}
      {deactivateConfirm && (
        <div className="modal-overlay">
          <div className="modal" style={{ maxWidth: 380 }}>
            <div className="modal-header">
              <h2 style={{ fontSize: '1.125rem', display: 'flex', alignItems: 'center', gap: 8 }}>
                <AlertTriangle size={18} style={{ color: 'var(--color-danger)' }} /> Zima Akaunti
              </h2>
              <button className="btn btn-ghost btn-icon" onClick={() => setDeactivateConfirm(null)}><X size={20} /></button>
            </div>
            <div className="modal-body">
              <p style={{ fontSize: '0.875rem', marginBottom: 12 }}>
                Una uhakika unataka kuzima akaunti ya <strong>{deactivateConfirm.profiles?.full_name}</strong>?
              </p>
              <div style={{ background: '#fef3c7', border: '1px solid #fbbf24', borderRadius: 'var(--radius-md)', padding: '8px 12px', fontSize: '0.8125rem', color: '#92400e' }}>
                <AlertTriangle size={14} style={{ display: 'inline', marginRight: 4 }} />
                Mfanyakazi <strong>hataweza kuingia</strong> mpaka akaunti iwezeshwe tena.
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-secondary" onClick={() => setDeactivateConfirm(null)}>Ghairi</button>
              <button
                type="button"
                className="btn"
                style={{ background: 'var(--color-danger)', color: 'white' }}
                onClick={() => doToggleActive(deactivateConfirm, false)}
              >
                Zima Akaunti
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
