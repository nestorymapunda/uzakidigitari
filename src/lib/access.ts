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

export const TRANSFER_PERMISSIONS = ['products.transfer', 'stock.transfer'] as const

export function canTransferProducts(
  role: string | null | undefined,
  hasPermission?: (perm: string) => boolean,
): boolean {
  if (role === 'OWNER_ADMIN' || role === 'MANAGER' || role === 'STOREKEEPER') return true
  if (!hasPermission) return false
  return TRANSFER_PERMISSIONS.some(permission => hasPermission(permission))
}

export function canAccessPath(
  role: string | null | undefined,
  pathname: string,
  hasPermission?: (perm: string) => boolean,
): boolean {
  if (!role) return pathname === '/onboarding' || pathname === '/dashibodi'
  const match = ROUTE_ACCESS
    .filter(route => pathname === route.prefix || pathname.startsWith(route.prefix + '/'))
    .sort((a, b) => b.prefix.length - a.prefix.length)[0]
  if (!match) return role === 'OWNER_ADMIN'
  if (match.prefix === '/uhamisho') return canTransferProducts(role, hasPermission)
  return match.roles.includes(role as AppRole)
}
