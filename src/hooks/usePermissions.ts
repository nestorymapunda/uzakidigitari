import { useEffect, useState, useCallback } from 'react'
import { useAuth } from '../contexts/AuthContext'
import { supabase } from '../lib/supabase'

// ── All granular permissions in the system ─────────────────────────────────
export const ALL_PERMISSIONS = [
  // Current sidebar pages. These were added after the first permission list.
  { key: 'pages.dashboard',         label: 'Dashibodi',              group: 'Kurasa za menyu' },
  { key: 'pages.pos',               label: 'POS / Mauzo',            group: 'Kurasa za menyu' },
  { key: 'pages.products',          label: 'Bidhaa',                 group: 'Kurasa za menyu' },
  { key: 'pages.stock',             label: 'Stock',                  group: 'Kurasa za menyu' },
  { key: 'pages.sales',             label: 'Mauzo',                  group: 'Kurasa za menyu' },
  { key: 'pages.transfers',         label: 'Uhamisho',               group: 'Kurasa za menyu' },
  { key: 'pages.wallet',            label: 'Wallet',                 group: 'Kurasa za menyu' },
  { key: 'pages.receipts',          label: 'Risiti',                 group: 'Kurasa za menyu' },
  { key: 'pages.debt_receipts',     label: 'Risiti za deni',         group: 'Kurasa za menyu' },
  { key: 'pages.discount_receipts', label: 'Risiti za punguzo',      group: 'Kurasa za menyu' },
  { key: 'pages.mpesa',             label: 'M-Pesa',                 group: 'Kurasa za menyu' },
  { key: 'pages.drinks',            label: 'Vinywaji',               group: 'Kurasa za menyu' },
  { key: 'pages.expenses',          label: 'Matumizi',               group: 'Kurasa za menyu' },
  { key: 'pages.customers',         label: 'Wateja',                 group: 'Kurasa za menyu' },
  { key: 'pages.suppliers',         label: 'Wauzaji',                group: 'Kurasa za menyu' },
  { key: 'pages.branches',          label: 'Matawi',                 group: 'Kurasa za menyu' },
  { key: 'pages.employees',         label: 'Wafanyakazi',            group: 'Kurasa za menyu' },
  { key: 'pages.reports',           label: 'Ripoti',                 group: 'Kurasa za menyu' },
  { key: 'pages.audit',             label: 'Ukaguzi',                group: 'Kurasa za menyu' },
  { key: 'pages.chat',              label: 'Mazungumzo',             group: 'Kurasa za menyu' },
  { key: 'pages.notifications',     label: 'Arifa',                  group: 'Kurasa za menyu' },
  { key: 'pages.settings',          label: 'Mipangilio',             group: 'Kurasa za menyu' },

  // Wallet
  { key: 'wallet.view',        label: 'Angalia Wallet',          group: 'Wallet' },
  { key: 'wallet.deposit',     label: 'Weka pesa kwenye Wallet', group: 'Wallet' },
  { key: 'wallet.order',       label: 'Fanya oda kutoka Wallet', group: 'Wallet' },
  { key: 'wallet.savings',     label: 'Simamia akiba',           group: 'Wallet' },

  // Receipts
  { key: 'receipts.view',      label: 'Angalia Risiti',          group: 'Risiti' },
  { key: 'receipts.deni',      label: 'Angalia Risiti za deni',  group: 'Risiti' },
  { key: 'receipts.discount',  label: 'Angalia Risiti za punguzo', group: 'Risiti' },

  // Drinks
  { key: 'drinks.view',        label: 'Angalia Vinywaji',        group: 'Vinywaji' },
  { key: 'drinks.stock',       label: 'Ongeza au ondoa stock ya vinywaji', group: 'Vinywaji' },
  { key: 'drinks.sales',       label: 'Rekodi mauzo ya vinywaji', group: 'Vinywaji' },
  { key: 'drinks.deni',        label: 'Rekodi na lipa deni la vinywaji', group: 'Vinywaji' },
  { key: 'drinks.wallet',      label: 'Simamia wallet ya vinywaji',  group: 'Vinywaji' },
  { key: 'drinks.order',       label: 'Fanya oda ya vinywaji',   group: 'Vinywaji' },
  { key: 'drinks.damage',      label: 'Rekodi vinywaji vilivyoharibika', group: 'Vinywaji' },

  // Branches, audit, chat, notifications
  { key: 'branches.view',      label: 'Angalia Matawi',          group: 'Matawi' },
  { key: 'audit.view',         label: 'Angalia Ukaguzi',         group: 'Ukaguzi' },
  { key: 'chat.view',          label: 'Tumia Mazungumzo',        group: 'Mazungumzo' },
  { key: 'notifications.view', label: 'Angalia Arifa',           group: 'Arifa' },

  // Sales
  { key: 'sales.view',         label: 'Angalia Mauzo',           group: 'Mauzo' },
  { key: 'sales.create',       label: 'Fanya Uuzaji',            group: 'Mauzo' },
  { key: 'sales.edit',         label: 'Hariri Mauzo',            group: 'Mauzo' },
  { key: 'sales.cancel',       label: 'Batilisha Mauzo',         group: 'Mauzo' },
  { key: 'sales.delete',       label: 'Futa Mauzo',              group: 'Mauzo' },
  { key: 'sales.reprint',      label: 'Chapisha Risiti Tena',    group: 'Mauzo' },
  { key: 'sales.refund',       label: 'Rudisha Fedha',           group: 'Mauzo' },
  { key: 'sales.void',         label: 'Void/Batilisha Sale',     group: 'Mauzo' },
  { key: 'sales.discount',     label: 'Toa Punguzo',             group: 'Mauzo' },
  { key: 'sales.price_override', label: 'Badilisha Bei ya Mauzo', group: 'Mauzo' },

  // Products
  { key: 'products.view',      label: 'Angalia Bidhaa',          group: 'Bidhaa' },
  { key: 'products.create',    label: 'Ongeza Bidhaa',           group: 'Bidhaa' },
  { key: 'products.edit',      label: 'Hariri Bidhaa',           group: 'Bidhaa' },
  { key: 'products.delete',    label: 'Futa Bidhaa',             group: 'Bidhaa' },
  { key: 'products.price',     label: 'Badilisha Bei ya Bidhaa', group: 'Bidhaa' },
  { key: 'products.cost',      label: 'Angalia/Hariri Bei ya Ununuzi', group: 'Bidhaa' },
  { key: 'products.transfer',  label: 'Hamisha bidhaa kati ya matawi', group: 'Bidhaa' },

  // Stock / Inventory
  { key: 'stock.view',         label: 'Angalia Stock',           group: 'Stock' },
  { key: 'stock.create',       label: 'Ongeza/Pokea Stock',      group: 'Stock' },
  { key: 'stock.edit',         label: 'Rekebisha Stock',         group: 'Stock' },
  { key: 'stock.delete',       label: 'Futa Rekodi ya Stock',    group: 'Stock' },
  { key: 'stock.adjust',       label: 'Rekebisha Hesabu ya Stock', group: 'Stock' },
  { key: 'stock.transfer',     label: 'Uhamisho wa Stock',       group: 'Stock' },
  { key: 'stock.count',        label: 'Hesabu ya Stock',         group: 'Stock' },

  // Customers
  { key: 'customers.view',     label: 'Angalia Wateja',          group: 'Wateja' },
  { key: 'customers.create',   label: 'Ongeza Wateja',           group: 'Wateja' },
  { key: 'customers.edit',     label: 'Hariri Wateja',           group: 'Wateja' },
  { key: 'customers.delete',   label: 'Futa Wateja',             group: 'Wateja' },
  { key: 'customers.credit',   label: 'Badilisha Kikomo cha Deni', group: 'Wateja' },
  { key: 'customers.export',   label: 'Export Wateja',           group: 'Wateja' },

  // Expenses
  { key: 'expenses.view',      label: 'Angalia Matumizi',        group: 'Matumizi' },
  { key: 'expenses.create',    label: 'Rekodi Matumizi',         group: 'Matumizi' },
  { key: 'expenses.edit',      label: 'Hariri Matumizi',         group: 'Matumizi' },
  { key: 'expenses.delete',    label: 'Futa Matumizi',           group: 'Matumizi' },

  // Suppliers
  { key: 'suppliers.view',     label: 'Angalia Wasambazaji',     group: 'Wasambazaji' },
  { key: 'suppliers.create',   label: 'Ongeza Wasambazaji',      group: 'Wasambazaji' },
  { key: 'suppliers.edit',     label: 'Hariri Wasambazaji',      group: 'Wasambazaji' },
  { key: 'suppliers.delete',   label: 'Futa Wasambazaji',        group: 'Wasambazaji' },
  { key: 'suppliers.purchase', label: 'Rekodi Ununuzi',          group: 'Wasambazaji' },

  // M-Pesa
  { key: 'mpesa.view',         label: 'Angalia M-Pesa',          group: 'M-Pesa' },
  { key: 'mpesa.create',       label: 'Rekodi M-Pesa',           group: 'M-Pesa' },
  { key: 'mpesa.edit',         label: 'Hariri M-Pesa',           group: 'M-Pesa' },
  { key: 'mpesa.float',        label: 'Angalia Float ya M-Pesa', group: 'M-Pesa' },
  { key: 'mpesa.reconcile',    label: 'Fanya Upatanisho wa M-Pesa', group: 'M-Pesa' },

  // Reports
  { key: 'reports.view',       label: 'Angalia Ripoti za Jumla', group: 'Ripoti' },
  { key: 'reports.sales',      label: 'Ripoti za Mauzo',         group: 'Ripoti' },
  { key: 'reports.profit',     label: 'Ripoti za Faida',         group: 'Ripoti' },
  { key: 'reports.financial',  label: 'Ripoti za Fedha',         group: 'Ripoti' },
  { key: 'reports.stock',      label: 'Ripoti za Stock',         group: 'Ripoti' },
  { key: 'reports.expenses',   label: 'Ripoti za Matumizi',      group: 'Ripoti' },
  { key: 'reports.cash',       label: 'Ripoti za Pesa Taslimu',  group: 'Ripoti' },
  { key: 'reports.mpesa',      label: 'Ripoti za M-Pesa',        group: 'Ripoti' },
  { key: 'reports.customers',  label: 'Ripoti za Wateja/Madeni', group: 'Ripoti' },
  { key: 'reports.employees',  label: 'Ripoti za Wafanyakazi',   group: 'Ripoti' },

  // Workers / Employees
  { key: 'employees.view',     label: 'Angalia Wafanyakazi',     group: 'Wafanyakazi' },
  { key: 'employees.create',   label: 'Ongeza Mfanyakazi',       group: 'Wafanyakazi' },
  { key: 'employees.edit',     label: 'Hariri Mfanyakazi',       group: 'Wafanyakazi' },
  { key: 'employees.deactivate', label: 'Zima Akaunti ya Mfanyakazi', group: 'Wafanyakazi' },
  { key: 'employees.reset_pw', label: 'Reset Nenosiri la Mfanyakazi', group: 'Wafanyakazi' },

  // Cash Management
  { key: 'cash.view',          label: 'Angalia Pesa Taslimu',    group: 'Pesa Taslimu' },
  { key: 'cash.manage',        label: 'Simamia Pesa Taslimu',    group: 'Pesa Taslimu' },
  { key: 'cash.reconcile',     label: 'Fanya Upatanisho wa Pesa', group: 'Pesa Taslimu' },

  // Settings
  { key: 'settings.view',      label: 'Angalia Mipangilio',      group: 'Mipangilio' },
  { key: 'settings.business',  label: 'Hariri Taarifa za Biashara', group: 'Mipangilio' },
  { key: 'settings.receipt',   label: 'Hariri Mipangilio ya Risiti', group: 'Mipangilio' },
] as const

export type PermissionKey = (typeof ALL_PERMISSIONS)[number]['key']

export const PERMISSION_GROUPS = [...new Set(ALL_PERMISSIONS.map(p => p.group))]

// ── Default permissions per role ───────────────────────────────────────────
const PAGE_DEFAULTS = {
  MANAGER: [
    'pages.dashboard', 'pages.pos', 'pages.products', 'pages.stock', 'pages.sales', 'pages.transfers',
    'pages.wallet', 'pages.receipts', 'pages.debt_receipts', 'pages.discount_receipts', 'pages.mpesa',
    'pages.drinks', 'pages.expenses', 'pages.customers', 'pages.suppliers', 'pages.branches',
    'pages.reports', 'pages.chat', 'pages.notifications', 'pages.settings',
  ],
  ACCOUNTANT: [
    'pages.dashboard', 'pages.sales', 'pages.wallet', 'pages.receipts', 'pages.debt_receipts',
    'pages.discount_receipts', 'pages.mpesa', 'pages.drinks', 'pages.expenses', 'pages.customers',
    'pages.reports', 'pages.chat', 'pages.notifications',
  ],
  CASHIER: [
    'pages.dashboard', 'pages.pos', 'pages.sales', 'pages.wallet', 'pages.receipts',
    'pages.debt_receipts', 'pages.discount_receipts', 'pages.drinks', 'pages.customers',
    'pages.chat', 'pages.notifications',
  ],
  STOREKEEPER: [
    'pages.dashboard', 'pages.products', 'pages.stock', 'pages.sales', 'pages.transfers',
    'pages.chat', 'pages.notifications',
  ],
  MPESA_AGENT: [
    'pages.dashboard', 'pages.mpesa', 'pages.chat', 'pages.notifications',
  ],
} as const

export const DEFAULT_PERMISSIONS_BY_ROLE: Record<string, string[]> = {
  MANAGER: [
    ...PAGE_DEFAULTS.MANAGER,
    'sales.view', 'sales.create', 'sales.edit', 'sales.cancel', 'sales.reprint', 'sales.refund', 'sales.discount',
    'products.view', 'products.create', 'products.edit', 'products.price', 'products.transfer',
    'stock.view', 'stock.create', 'stock.edit', 'stock.adjust', 'stock.transfer', 'stock.count',
    'customers.view', 'customers.create', 'customers.edit',
    'expenses.view', 'expenses.create', 'expenses.edit',
    'suppliers.view', 'suppliers.create', 'suppliers.edit', 'suppliers.purchase',
    'mpesa.view', 'mpesa.create', 'mpesa.edit',
    'reports.view', 'reports.sales', 'reports.stock', 'reports.expenses',
    'employees.view',
    'cash.view', 'cash.manage',
    'wallet.view', 'wallet.deposit', 'wallet.order', 'wallet.savings',
    'receipts.view', 'receipts.deni', 'receipts.discount',
    'drinks.view', 'drinks.stock', 'drinks.sales', 'drinks.deni', 'drinks.wallet', 'drinks.order', 'drinks.damage',
    'branches.view', 'chat.view', 'notifications.view',
    'settings.view',
  ],
  ACCOUNTANT: [
    ...PAGE_DEFAULTS.ACCOUNTANT,
    'sales.view',
    'expenses.view', 'expenses.create', 'expenses.edit',
    'reports.view', 'reports.sales', 'reports.profit', 'reports.financial',
    'reports.expenses', 'reports.cash', 'reports.mpesa', 'reports.customers',
    'mpesa.view',
    'customers.view',
    'cash.view', 'cash.reconcile',
    'wallet.view', 'receipts.view', 'receipts.deni', 'receipts.discount',
    'drinks.view', 'chat.view', 'notifications.view',
  ],
  CASHIER: [
    ...PAGE_DEFAULTS.CASHIER,
    'sales.view', 'sales.create', 'sales.reprint', 'sales.discount',
    'products.view',
    'stock.view',
    'customers.view', 'customers.create',
    'mpesa.view', 'mpesa.create',
    'wallet.view', 'wallet.deposit', 'wallet.order',
    'receipts.view', 'receipts.deni', 'receipts.discount',
    'drinks.view', 'drinks.stock', 'drinks.sales', 'drinks.deni', 'drinks.damage',
    'chat.view', 'notifications.view',
  ],
  STOREKEEPER: [
    ...PAGE_DEFAULTS.STOREKEEPER,
    'products.view', 'products.create', 'products.edit', 'products.transfer',
    'stock.view', 'stock.create', 'stock.edit', 'stock.adjust', 'stock.transfer', 'stock.count',
    'customers.view',
    'suppliers.view', 'suppliers.purchase',
    'reports.stock',
    'chat.view', 'notifications.view',
  ],
  MPESA_AGENT: [
    ...PAGE_DEFAULTS.MPESA_AGENT,
    'mpesa.view', 'mpesa.create', 'mpesa.edit', 'mpesa.float', 'mpesa.reconcile',
    'customers.view',
    'reports.mpesa',
    'chat.view', 'notifications.view',
  ],
}

interface UsePermissionsReturn {
  permissions: Set<string>
  isAdmin: boolean
  isOwnerAdmin: boolean
  hasPermission: (perm: string) => boolean
  loading: boolean
  refresh: () => Promise<void>
}

export function usePermissions(): UsePermissionsReturn {
  const { myMembership, activeBusiness } = useAuth()
  const [permissions, setPermissions] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(true)

  const isOwnerAdmin = myMembership?.role === 'OWNER_ADMIN'
  const isAdmin = isOwnerAdmin

  const loadPermissions = useCallback(async () => {
    if (!myMembership || !activeBusiness) {
      setPermissions(new Set())
      setLoading(false)
      return
    }

    // OWNER_ADMIN has all permissions — no need to query
    if (isOwnerAdmin) {
      const allPerms: Set<string> = new Set(ALL_PERMISSIONS.map(p => p.key))
      // Add admin-only permissions
      allPerms.add('admin.access')
      allPerms.add('business.settings')
      allPerms.add('business.edit')
      allPerms.add('employees.create')
      allPerms.add('employees.edit')
      allPerms.add('employees.delete')
      allPerms.add('employees.deactivate')
      allPerms.add('employees.reset_pw')
      setPermissions(allPerms)
      setLoading(false)
      return
    }

    setLoading(true)
    try {
      const { data, error } = await supabase
        .from('employee_permissions')
        .select('permission')
        .eq('member_id', myMembership.id)

      if (error) throw error
      setPermissions(new Set((data ?? []).map((p: any) => p.permission)))
    } catch (err) {
      console.error('Error loading permissions:', err)
      setPermissions(new Set())
    } finally {
      setLoading(false)
    }
  }, [myMembership?.id, activeBusiness?.id, isOwnerAdmin])

  useEffect(() => {
    loadPermissions()
  }, [loadPermissions])

  function hasPermission(perm: string): boolean {
    if (isOwnerAdmin) return true
    return permissions.has(perm)
  }

  return {
    permissions,
    isAdmin,
    isOwnerAdmin,
    hasPermission,
    loading,
    refresh: loadPermissions,
  }
}
