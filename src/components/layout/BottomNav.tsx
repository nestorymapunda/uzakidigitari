import { NavLink } from 'react-router-dom'
import { LayoutDashboard, ShoppingCart, Package, ArrowLeftRight, MoreHorizontal } from 'lucide-react'
import { useState } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import { usePermissions } from '../../hooks/usePermissions'
import { canAccessPath, membershipRoles } from '../../lib/access'

const MAIN_ITEMS = [
  { label: 'Dashibodi', path: '/dashibodi', icon: LayoutDashboard },
  { label: 'POS', path: '/pos', icon: ShoppingCart },
  { label: 'Bidhaa', path: '/bidhaa', icon: Package },
  { label: 'Uhamisho', path: '/uhamisho', icon: ArrowLeftRight },
]

const MORE_ITEMS = [
  { label: 'Stock', path: '/stock' },
  { label: 'Mauzo', path: '/mauzo' },
  { label: 'Wallet', path: '/wallet' },
  { label: 'Risiti', path: '/risiti' },
  { label: 'Risiti za deni', path: '/risiti-za-deni' },
  { label: 'Risiti za punguzo', path: '/risiti-za-punguzo' },
  { label: 'M-Pesa', path: '/mpesa' },
  { label: 'Vinywaji', path: '/vinywaji' },
  { label: 'Wateja', path: '/wateja' },
  { label: 'Wauzaji', path: '/wauzaji' },
  { label: 'Matumizi', path: '/matumizi' },
  { label: 'Wafanyakazi', path: '/wafanyakazi' },
  { label: 'Ripoti', path: '/ripoti' },
  { label: 'Ukaguzi', path: '/ukaguzi' },
  { label: 'Mazungumzo', path: '/mazungumzo' },
  { label: 'Arifa', path: '/arifa' },
  { label: 'Matawi', path: '/matawi' },
  { label: 'Mipangilio', path: '/mipangilio' },
]

export function BottomNav() {
  const [moreOpen, setMoreOpen] = useState(false)
  const { myMembership } = useAuth()
  const { hasPermission } = usePermissions()
  const roles = membershipRoles(myMembership)
  const mainItems = MAIN_ITEMS.filter(item => canAccessPath(roles, item.path, hasPermission))
  const moreItems = MORE_ITEMS.filter(item => canAccessPath(roles, item.path, hasPermission))

  return (
    <>
      {moreOpen && (
        <div
          style={{ position: 'fixed', inset: 0, zIndex: 98, background: 'rgba(12,18,34,0.4)' }}
          onClick={() => setMoreOpen(false)}
        />
      )}

      {moreOpen && (
        <div className="bottom-more-sheet">
          {moreItems.map(item => (
            <NavLink
              key={item.path}
              to={item.path}
              onClick={() => setMoreOpen(false)}
              className={({ isActive }) => `bottom-more-item ${isActive ? 'active' : ''}`}
            >
              {item.label}
            </NavLink>
          ))}
        </div>
      )}

      <nav className="bottom-nav">
        <div className="bottom-nav-items">
          {mainItems.map(item => (
            <NavLink
              key={item.path}
              to={item.path}
              className={({ isActive }) => `bottom-nav-item ${isActive ? 'active' : ''}`}
            >
              <item.icon size={22} />
              {item.label}
            </NavLink>
          ))}
          <button
            type="button"
            className={`bottom-nav-item ${moreOpen ? 'active' : ''}`}
            onClick={() => setMoreOpen(!moreOpen)}
          >
            <MoreHorizontal size={22} />
            Zaidi
          </button>
        </div>
      </nav>
    </>
  )
}
