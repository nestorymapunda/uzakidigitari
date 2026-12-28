export type AppRole =
  | 'OWNER_ADMIN'
  | 'MANAGER'
  | 'ACCOUNTANT'
  | 'CASHIER'
  | 'STOREKEEPER'
  | 'MPESA_AGENT'

const ALL_ROLES: AppRole[] = ['OWNER_ADMIN', 'MANAGER', 'ACCOUNTANT', 'CASHIER', 'STOREKEEPER', 'MPESA_AGENT']

/** Longest-prefix match. Detail routes such as /risiti/:id inherit the parent. */
const ROUTE_ACCESS: { prefix: string; roles: AppRole[] }[] = [
  { prefix: '/dashibodi', roles: ALL_ROLES },
  { prefix: '/pos', roles: ['OWNER_ADMIN', 'MANAGER', 'CASHIER'] },
  { prefix: '/bidhaa', roles: ['OWNER_ADMIN', 'MANAGER', 'STOREKEEPER'] },
  { prefix: '/stock', roles: ['OWNER_ADMIN', 'MANAGER', 'STOREKEEPER'] },
  { prefix: '/mauzo', roles: ['OWNER_ADMIN', 'MANAGER', 'ACCOUNTANT', 'CASHIER', 'STOREKEEPER'] },
  { prefix: '/uhamisho', roles: ['OWNER_ADMIN', 'MANAGER', 'STOREKEEPER'] },
  { prefix: '/wallet', roles: ['OWNER_ADMIN', 'MANAGER', 'ACCOUNTANT', 'CASHIER'] },
  { prefix: '/vinywaji', roles: ['OWNER_ADMIN', 'MANAGER', 'ACCOUNTANT', 'CASHIER'] },
  { prefix: '/risiti-za-deni', roles: ['OWNER_ADMIN', 'MANAGER', 'ACCOUNTANT', 'CASHIER'] },
  { prefix: '/risiti-za-punguzo', roles: ['OWNER_ADMIN', 'MANAGER', 'ACCOUNTANT', 'CASHIER'] },
  { prefix: '/risiti', roles: ['OWNER_ADMIN', 'MANAGER', 'ACCOUNTANT', 'CASHIER'] },
  { prefix: '/mpesa', roles: ['OWNER_ADMIN', 'MANAGER', 'ACCOUNTANT', 'MPESA_AGENT'] },
  { prefix: '/matumizi', roles: ['OWNER_ADMIN', 'MANAGER', 'ACCOUNTANT'] },
  { prefix: '/wateja', roles: ['OWNER_ADMIN', 'MANAGER', 'ACCOUNTANT', 'CASHIER'] },
  { prefix: '/wauzaji', roles: ['OWNER_ADMIN', 'MANAGER'] },
  { prefix: '/matawi', roles: ['OWNER_ADMIN', 'MANAGER'] },
  { prefix: '/wafanyakazi', roles: ['OWNER_ADMIN'] },
  { prefix: '/ripoti', roles: ['OWNER_ADMIN', 'MANAGER', 'ACCOUNTANT'] },
  { prefix: '/ukaguzi', roles: ['OWNER_ADMIN'] },
  { prefix: '/arifa', roles: ALL_ROLES },
  { prefix: '/mazungumzo', roles: ALL_ROLES },
  { prefix: '/mipangilio', roles: ['OWNER_ADMIN', 'MANAGER'] },
  { prefix: '/onboarding', roles: ['OWNER_ADMIN'] },
]

type RoleInput = string | string[] | null | undefined

export function membershipRoles(membership?: { role?: string | null; extra_roles?: string[] | null } | null): string[] {
  if (!membership?.role) return []
  return [membership.role, ...(membership.extra_roles ?? [])].filter(Boolean)
}

function asRoles(role: RoleInput): string[] {
  if (!role) return []
  return Array.isArray(role) ? role.filter(Boolean) : [role]
}

/** Where each role starts work after a successful login. */
export function homeForRole(role?: string | null): string {
  switch (role) {
    case 'CASHIER':
      return '/pos'
    case 'STOREKEEPER':
      return '/stock'
    case 'MPESA_AGENT':
      return '/mpesa'
    case 'ACCOUNTANT':
      return '/ripoti'
    default:
      return '/dashibodi'
  }
}

export const TRANSFER_PERMISSIONS = ['products.transfer', 'stock.transfer', 'pages.transfers'] as const

const PAGE_PERMISSIONS: Record<string, string[]> = {
  '/dashibodi': ['pages.dashboard'],
  '/pos': ['pages.pos'],
  '/bidhaa': ['pages.products'],
  '/stock': ['pages.stock'],
  '/mauzo': ['pages.sales'],
  '/uhamisho': ['pages.transfers'],
  '/wallet': ['pages.wallet', 'wallet.view'],
  '/vinywaji': ['pages.drinks', 'drinks.view'],
  '/risiti-za-deni': ['pages.debt_receipts', 'receipts.deni'],
  '/risiti-za-punguzo': ['pages.discount_receipts', 'receipts.discount'],
  '/risiti': ['pages.receipts', 'receipts.view'],
  '/mpesa': ['pages.mpesa'],
  '/matumizi': ['pages.expenses'],
  '/wateja': ['pages.customers'],
  '/wauzaji': ['pages.suppliers'],
  '/matawi': ['pages.branches', 'branches.view'],
  '/wafanyakazi': ['pages.employees'],
  '/ripoti': ['pages.reports'],
  '/ukaguzi': ['pages.audit', 'audit.view'],
  '/arifa': ['pages.notifications', 'notifications.view'],
  '/mazungumzo': ['pages.chat', 'chat.view'],
  '/mipangilio': ['pages.settings'],
}

function hasAnyPermission(hasPermission: ((perm: string) => boolean) | undefined, keys: string[]) {
  if (!hasPermission) return false
  return keys.some(key => hasPermission(key))
}

export function canTransferProducts(
  role: RoleInput,
  hasPermission?: (perm: string) => boolean,
): boolean {
  const roles = asRoles(role)
  if (roles.some(item => item === 'OWNER_ADMIN' || item === 'MANAGER' || item === 'STOREKEEPER')) return true
  if (!hasPermission) return false
  return TRANSFER_PERMISSIONS.some(permission => hasPermission(permission))
}

export function canAccessPath(
  role: RoleInput,
  pathname: string,
  hasPermission?: (perm: string) => boolean,
): boolean {
  const roles = asRoles(role)
  if (roles.length === 0) return pathname === '/onboarding' || pathname === '/dashibodi'
  const match = ROUTE_ACCESS
    .filter(route => pathname === route.prefix || pathname.startsWith(route.prefix + '/'))
    .sort((a, b) => b.prefix.length - a.prefix.length)[0]
  if (!match) return roles.includes('OWNER_ADMIN')
  if (match.prefix === '/uhamisho') {
    return canTransferProducts(roles, hasPermission) || hasAnyPermission(hasPermission, PAGE_PERMISSIONS['/uhamisho'])
  }
  if (roles.some(item => match.roles.includes(item as AppRole))) return true
  return hasAnyPermission(hasPermission, PAGE_PERMISSIONS[match.prefix] ?? [])
}
