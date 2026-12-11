// Kiswahili utility formatters

export function formatTZS(amount: number): string {
  return new Intl.NumberFormat('sw-TZ', {
    style: 'currency',
    currency: 'TZS',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount)
}

export function formatNumber(n: number): string {
  return new Intl.NumberFormat('sw-TZ').format(n)
}

export function formatDate(dateStr: string | Date): string {
  const date = typeof dateStr === 'string' ? new Date(dateStr) : dateStr
  return new Intl.DateTimeFormat('sw-TZ', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(date)
}

export function formatDateTime(dateStr: string | Date): string {
  const date = typeof dateStr === 'string' ? new Date(dateStr) : dateStr
  return new Intl.DateTimeFormat('sw-TZ', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

export function getStockStatus(qty: number, reorderLevel: number): 'OK' | 'LOW' | 'EMPTY' {
  if (qty <= 0) return 'EMPTY'
  if (reorderLevel > 0 && qty <= reorderLevel) return 'LOW'
  return 'OK'
}

export const STOCK_STATUS_LABELS: Record<string, string> = {
  OK: 'Ipo Vizuri',
  LOW: 'Karibu Kuisha',
  EMPTY: 'Imeisha',
}

export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  CASH: 'Taslimu',
  MPESA: 'M-Pesa',
  DENI: 'Deni',
  MCHANGANYIKO: 'Mchanganyiko',
}

export const TRANSFER_STATUS_LABELS: Record<string, string> = {
  PENDING: 'Inasubiri',
  APPROVED: 'Imeidhinishwa',
  IN_TRANSIT: 'Njiani',
  RECEIVED: 'Imepokelewa',
  REJECTED: 'Imekataliwa',
}

export const ROLE_LABELS: Record<string, string> = {
  OWNER_ADMIN: 'Mmiliki/Admin',
  MANAGER: 'Meneja',
  ACCOUNTANT: 'Mhasibu',
  CASHIER: 'Cashier/Muuzaji',
  STOREKEEPER: 'Msimamizi wa Stoo',
  MPESA_AGENT: 'Wakala wa M-Pesa',
}

export const BUSINESS_TYPE_LABELS: Record<string, string> = {
  bidhaa_mbalimbali: 'Bidhaa Mbalimbali',
  vinywaji: 'Vinywaji',
  mpesa: 'M-Pesa',
  huduma: 'Huduma',
  vitu_vingine: 'Vitu Vingine',
  nyingine: 'Nyingine',
}
