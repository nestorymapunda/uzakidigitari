// ============================================================
// UZA KIDIGITALI — TypeScript Types (mirrors Supabase schema)
// ============================================================

export type BusinessType =
  | 'bidhaa_mbalimbali'
  | 'vinywaji'
  | 'mpesa'
  | 'huduma'
  | 'vitu_vingine'
  | 'nyingine'

export type SubscriptionPlan = 'FREE' | 'BASIC' | 'PRO' | 'BUSINESS'

export type UserRole =
  | 'OWNER_ADMIN'
  | 'MANAGER'
  | 'ACCOUNTANT'
  | 'CASHIER'
  | 'STOREKEEPER'
  | 'MPESA_AGENT'

export type TransferStatus =
  | 'PENDING'
  | 'APPROVED'
  | 'IN_TRANSIT'
  | 'RECEIVED'
  | 'REJECTED'

export type PaymentMethod = 'CASH' | 'MPESA' | 'DENI' | 'MCHANGANYIKO'

export type ReceiptStatus = 'COMPLETED' | 'VOIDED'

export type NotificationType =
  | 'LOW_STOCK'
  | 'TRANSFER_PENDING'
  | 'TRANSFER_RECEIVED'
  | 'LARGE_SALE'
  | 'CHAT_MESSAGE'

// ============================================================
// Database row types
// ============================================================

export interface Profile {
  id: string
  full_name: string | null
  phone: string | null
  avatar_url: string | null
  updated_at: string
}

export interface Business {
  id: string
  name: string
  business_type: BusinessType
  owner_id: string
  currency: string
  logo_url: string | null
  address: string | null
  phone: string | null
  subscription_plan: SubscriptionPlan
  created_at: string
  updated_at: string
}

export interface Branch {
  id: string
  business_id: string
  name: string
  location: string | null
  manager_id: string | null
  is_active: boolean
  created_at: string
  updated_at: string
}

export interface BusinessMember {
  id: string
  business_id: string
  branch_id: string | null
  user_id: string
  role: UserRole
  extra_roles?: UserRole[] | null
  pin_hash: string | null
  is_active: boolean
  wadhifa: string | null
  username: string | null
  last_login_at: string | null
  created_by: string | null
  created_at: string
  profile?: Profile
}

export interface EmployeePermission {
  id: string
  business_id: string
  member_id: string
  permission: string
  granted_by: string | null
  granted_at: string
}

export interface Product {
  id: string
  business_id: string
  name: string
  unit: string
  cost_price: number
  sale_price: number
  reorder_level: number
  category: string | null
  is_active: boolean
  created_at: string
  updated_at: string
}

export interface InventoryItem {
  id: string
  business_id: string
  branch_id: string
  product_id: string
  quantity_on_hand: number
  updated_at: string
  product?: Product
}

export interface StockTransfer {
  id: string
  business_id: string
  from_branch_id: string
  to_branch_id: string
  status: TransferStatus
  reason: string
  requested_by: string
  approved_by: string | null
  received_by: string | null
  variance_reason: string | null
  created_at: string
  updated_at: string
  from_branch?: Branch
  to_branch?: Branch
  items?: StockTransferItem[]
}

export interface StockTransferItem {
  id: string
  transfer_id: string
  product_id: string
  quantity_sent: number
  quantity_received: number | null
  product?: Product
}

export interface Customer {
  id: string
  business_id: string
  branch_id: string | null
  name: string
  phone: string | null
  outstanding_debt: number
  last_purchase_at: string | null
  created_at: string
}

export interface Receipt {
  id: string
  business_id: string
  branch_id: string
  receipt_number: string
  verify_token: string
  served_by: string
  seller_name?: string | null
  customer_id: string | null
  subtotal: number
  discount: number
  total: number
  payment_method: PaymentMethod
  cash_amount: number
  mpesa_amount: number
  deni_amount: number
  deni_paid?: number
  mpesa_reference: string | null
  status: ReceiptStatus
  voided_by: string | null
  voided_reason: string | null
  voided_at: string | null
  created_at: string
  branch?: Branch
  customer?: Customer
  items?: ReceiptItem[]
}

export interface ReceiptItem {
  id: string
  receipt_id: string
  product_id: string
  product_name: string
  unit_price: number
  quantity: number
  line_total: number
}

export interface MpesaTransaction {
  id: string
  business_id: string
  branch_id: string
  direction: 'DEPOSIT' | 'WITHDRAWAL'
  amount: number
  customer_phone: string | null
  reference: string | null
  handled_by: string
  created_at: string
}

export interface TillReconciliation {
  id: string
  business_id: string
  branch_id: string
  reconciled_by: string
  business_date: string
  cash_amount: number
  float_amount: number
  vouchers_amount: number
  other_amount: number
  till_total: number
  commission: number
  notes: string | null
  created_at: string
}

export interface Supplier {
  id: string
  business_id: string
  branch_id: string | null
  name: string
  phone: string | null
  amount_owed: number
  created_at: string
}

export interface Expense {
  id: string
  business_id: string
  branch_id: string
  category: string
  description: string | null
  amount: number
  payment_method: 'CASH' | 'MPESA' | 'BENKI'
  recorded_by: string
  expense_date: string
  created_at: string
}

export interface Notification {
  id: string
  business_id: string
  branch_id: string | null
  type: NotificationType
  message: string
  is_read: boolean
  created_at: string
}

export interface AuditLog {
  id: string
  business_id: string
  user_id: string | null
  action: string
  table_name: string | null
  record_id: string | null
  old_data: Record<string, unknown> | null
  new_data: Record<string, unknown> | null
  created_at: string
}

// ============================================================
// Cart types (POS in-memory state)
// ============================================================
export interface CartItem {
  product_id: string
  product_name: string
  unit_price: number
  quantity: number
  line_total: number
}

export interface Cart {
  items: CartItem[]
  subtotal: number
  discount: number
  total: number
  customer_id: string | null
  payment_method: PaymentMethod
  cash_amount: number
  mpesa_amount: number
  deni_amount: number
  mpesa_reference: string
  customer_phone: string
}
