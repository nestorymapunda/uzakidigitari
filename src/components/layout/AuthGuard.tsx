import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import { canAccessPath, homeForRole, membershipRoles } from '../../lib/access'
import { usePermissions } from '../../hooks/usePermissions'
import { BrandMark } from '../BrandMark'

export function AuthGuard() {
  const { user, loading, businesses, myMembership, signOut } = useAuth()
  const { hasPermission, loading: permissionsLoading } = usePermissions()
  const location = useLocation()

  if (loading || (user && permissionsLoading && location.pathname.startsWith('/uhamisho'))) {
    return (
      <div style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'var(--color-bg)',
      }}>
        <div style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '16px' }}>
          <div style={{
            width: 48, height: 48,
            background: 'var(--color-brand)',
            borderRadius: '12px',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            color: 'white', fontFamily: 'var(--font-heading)', fontWeight: 700, fontSize: '1.25rem',
          }}><BrandMark size={26} /></div>
          <p style={{ color: 'var(--color-text-muted)', fontSize: '0.9rem' }}>Inapakia...</p>
        </div>
      </div>
    )
  }

  if (!user) return <Navigate to="/ingia" replace />

  // Employees (created by admin) have is_employee=true in their metadata.
  // They should NOT be redirected to onboarding — they belong to a business already.
  const isEmployee = user.user_metadata?.is_employee === true

  if (isEmployee && businesses.length === 0) {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', background: 'var(--color-bg)', padding: 24 }}>
        <div className="card" style={{ maxWidth: 420, textAlign: 'center' }}>
          <h2 style={{ fontSize: '1.15rem', marginBottom: 8 }}>Akaunti imezimwa</h2>
          <p style={{ color: 'var(--color-text-muted)', marginBottom: 16 }}>
            Akaunti hii haijaunganishwa na tawi, au msimamizi ameisimamisha. Washa akaunti kwenye Wafanyakazi, kisha ingia tena.
          </p>
          <button className="btn btn-primary" type="button" onClick={() => { void signOut() }}>Toka</button>
        </div>
      </div>
    )
  }

  // Redirect new (non-employee) users who have no businesses to onboarding
  if (businesses.length === 0 && !isEmployee && location.pathname !== '/onboarding') {
    return <Navigate to="/onboarding" replace />
  }

  const role = myMembership?.role
  const roles = membershipRoles(myMembership)
  const home = homeForRole(role)

  if (businesses.length > 0 && location.pathname === '/onboarding') {
    return <Navigate to={home} replace />
  }

  if (role && location.pathname !== '/onboarding' && !canAccessPath(roles, location.pathname, hasPermission)) {
    return <Navigate to={home} replace />
  }

  return <Outlet />
}
