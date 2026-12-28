import { NavLink, useNavigate } from 'react-router-dom'
import {
  LayoutDashboard, Package, Boxes, ArrowLeftRight, ShoppingCart,
  FileText, Smartphone, Users, Truck, Receipt, BarChart3,
  Bell, Settings, GitBranch, ClipboardList, LogOut, ChevronDown, MessageCircle, Wallet, Percent, HandCoins, CupSoda
} from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext'
import { usePermissions } from '../../hooks/usePermissions'
import { canAccessPath, membershipRoles } from '../../lib/access'
import { BrandMark } from '../BrandMark'
import { useState } from 'react'
import { BUSINESS_TYPE_LABELS, ROLE_LABELS } from '../../lib/utils'
import type { Business } from '../../lib/types'

const NAV_ITEMS = [
  { label: 'Dashibodi', path: '/dashibodi', icon: LayoutDashboard, roles: ['OWNER_ADMIN','MANAGER','ACCOUNTANT','CASHIER','STOREKEEPER','MPESA_AGENT'] },
  { label: 'POS / Mauzo', path: '/pos', icon: ShoppingCart, roles: ['OWNER_ADMIN','MANAGER','CASHIER'] },
  { section: 'Bidhaa & Stock' },
  { label: 'Bidhaa', path: '/bidhaa', icon: Package, roles: ['OWNER_ADMIN','MANAGER','STOREKEEPER'] },
  { label: 'Stock', path: '/stock', icon: Boxes, roles: ['OWNER_ADMIN','MANAGER','STOREKEEPER'] },
  { label: 'Mauzo', path: '/mauzo', icon: ShoppingCart, roles: ['OWNER_ADMIN','MANAGER','ACCOUNTANT','CASHIER','STOREKEEPER'] },
  { label: 'Uhamisho', path: '/uhamisho', icon: ArrowLeftRight, roles: ['OWNER_ADMIN','MANAGER','STOREKEEPER'] },
  { section: 'Fedha' },
  { label: 'Wallet', path: '/wallet', icon: Wallet, roles: ['OWNER_ADMIN','MANAGER','ACCOUNTANT','CASHIER'] },
  { label: 'Risiti', path: '/risiti', icon: Receipt, roles: ['OWNER_ADMIN','MANAGER','ACCOUNTANT','CASHIER'] },
  { label: 'Risiti za deni', path: '/risiti-za-deni', icon: HandCoins, roles: ['OWNER_ADMIN','MANAGER','ACCOUNTANT','CASHIER'] },
  { label: 'Risiti za punguzo', path: '/risiti-za-punguzo', icon: Percent, roles: ['OWNER_ADMIN','MANAGER','ACCOUNTANT','CASHIER'] },
  { label: 'M-Pesa', path: '/mpesa', icon: Smartphone, roles: ['OWNER_ADMIN','MANAGER','ACCOUNTANT','MPESA_AGENT'] },
  { label: 'Vinywaji', path: '/vinywaji', icon: CupSoda, roles: ['OWNER_ADMIN','MANAGER','ACCOUNTANT','CASHIER'] },
  { label: 'Matumizi', path: '/matumizi', icon: FileText, roles: ['OWNER_ADMIN','MANAGER','ACCOUNTANT'] },
  { section: 'CRM' },
  { label: 'Wateja', path: '/wateja', icon: Users, roles: ['OWNER_ADMIN','MANAGER','ACCOUNTANT','CASHIER'] },
  { label: 'Wauzaji', path: '/wauzaji', icon: Truck, roles: ['OWNER_ADMIN','MANAGER'] },
  { section: 'Usimamizi' },
  { label: 'Matawi', path: '/matawi', icon: GitBranch, roles: ['OWNER_ADMIN','MANAGER'] },
  { label: 'Wafanyakazi', path: '/wafanyakazi', icon: Users, roles: ['OWNER_ADMIN'] },
  { label: 'Ripoti', path: '/ripoti', icon: BarChart3, roles: ['OWNER_ADMIN','MANAGER','ACCOUNTANT'] },
  { label: 'Ukaguzi', path: '/ukaguzi', icon: ClipboardList, roles: ['OWNER_ADMIN'] },
  { section: 'Akaunti' },
  { label: 'Mazungumzo', path: '/mazungumzo', icon: MessageCircle, roles: ['OWNER_ADMIN','MANAGER','ACCOUNTANT','CASHIER','STOREKEEPER','MPESA_AGENT'] },
  { label: 'Arifa', path: '/arifa', icon: Bell, roles: ['OWNER_ADMIN','MANAGER','ACCOUNTANT','CASHIER','STOREKEEPER','MPESA_AGENT'] },
  { label: 'Mipangilio', path: '/mipangilio', icon: Settings, roles: ['OWNER_ADMIN','MANAGER'] },
]

export function Sidebar({ open, onNavigate }: { open: boolean; onNavigate: () => void }) {
  const { activeBusiness, businesses, myMembership, switchBusiness, signOut } = useAuth()
  const { hasPermission } = usePermissions()
  const navigate = useNavigate()
  const [bizMenuOpen, setBizMenuOpen] = useState(false)
  const userRole = myMembership?.role ?? ''
  const userRoles = membershipRoles(myMembership)

  function handleSwitch(biz: Business) {
    switchBusiness(biz)
    setBizMenuOpen(false)
  }

  return (
    <aside className="sidebar">
      <div className="sidebar-logo">
        <div className="sidebar-logo-mark"><BrandMark size={20} /></div>
        <div className="sidebar-logo-copy">
          <div className="sidebar-logo-text">UZA KIDIGITALI</div>
          <div className="sidebar-logo-sub">Commerce Operating System</div>
        </div>
      </div>

      <div style={{ padding: '14px 12px 0', position: 'relative' }}>
        <button
          type="button"
          className="sidebar-biz-btn"
          onClick={() => setBizMenuOpen(!bizMenuOpen)}
        >
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="truncate" style={{ fontFamily: 'var(--font-heading)', fontWeight: 700, fontSize: '0.84rem', color: '#F4F7F9' }}>
              {activeBusiness?.name ?? 'Chagua biashara'}
            </div>
            <div style={{ fontSize: '0.72rem', color: 'rgba(232,238,242,0.5)', marginTop: 2 }}>
              {activeBusiness ? BUSINESS_TYPE_LABELS[activeBusiness.business_type] : ''}
            </div>
          </div>
          <ChevronDown
            size={16}
            color="rgba(232,238,242,0.65)"
            style={{ flexShrink: 0, transform: bizMenuOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s' }}
          />
        </button>

        {bizMenuOpen && (
          <>
            <div style={{ position: 'fixed', inset: 0, zIndex: 199 }} onClick={() => setBizMenuOpen(false)} />
            <div className="sidebar-dropdown">
              {businesses.map(biz => (
                <button
                  key={biz.id}
                  type="button"
                  className={biz.id === activeBusiness?.id ? 'is-active' : ''}
                  onClick={() => handleSwitch(biz)}
                >
                  <div style={{ fontWeight: 650, fontSize: '0.875rem' }}>{biz.name}</div>
                  <div style={{ fontSize: '0.72rem', color: 'rgba(232,238,242,0.5)', marginTop: 2 }}>
                    {BUSINESS_TYPE_LABELS[biz.business_type]}
                  </div>
                </button>
              ))}
              {myMembership?.role === 'OWNER_ADMIN' && (
                <button
                  type="button"
                  onClick={() => { setBizMenuOpen(false); navigate('/mipangilio') }}
                  style={{ color: '#7AD4B2', fontWeight: 700, fontSize: '0.84rem' }}
                >
                  + Ongeza Biashara
                </button>
              )}
            </div>
          </>
        )}
      </div>

      {userRole && (
        <div className="sidebar-role" style={{ padding: '10px 14px 4px' }}>
          <span className="badge badge-brand" style={{ fontSize: '0.68rem', background: 'rgba(13,122,95,0.25)', color: '#9FE0C6' }}>
            {userRoles.map(role => ROLE_LABELS[role] ?? role).join(' · ')}
          </span>
        </div>
      )}

      <nav className="sidebar-nav">
        {NAV_ITEMS.map((item, i) => {
          if ('section' in item) {
            return <div key={i} className="sidebar-section-label">{item.section}</div>
          }
          const allowed = userRoles.length > 0 && (
            item.path === '/uhamisho'
              ? canAccessPath(userRoles, '/uhamisho', hasPermission)
              : (item.roles?.some(role => userRoles.includes(role)) ?? true)
          )
          if (!allowed) return null
          const Icon = item.icon
          return (
            <NavLink
              key={item.path}
              to={item.path!}
              title={open ? undefined : item.label}
              onClick={onNavigate}
              className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
            >
              <Icon size={18} />
              <span className="sidebar-label">{item.label}</span>
            </NavLink>
          )
        })}
      </nav>

      <div style={{ padding: '12px 10px', borderTop: '1px solid rgba(255,255,255,0.06)' }}>
        <button
          type="button"
          className="nav-item"
          onClick={signOut}
          style={{ color: '#FCA5A5' }}
        >
          <LogOut size={18} />
          <span className="sidebar-label">Toka</span>
        </button>
      </div>
    </aside>
  )
}
