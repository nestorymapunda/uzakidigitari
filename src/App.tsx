import './index.css'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { Toaster } from 'react-hot-toast'
import { AuthProvider } from './contexts/AuthContext'
import { AuthGuard } from './components/layout/AuthGuard'
import { AppShell } from './components/layout/AppShell'

// Auth pages
import { LoginPage } from './features/auth/pages/LoginPage'
import { ResetPasswordPage } from './features/auth/pages/ResetPasswordPage'
import { RegisterPage } from './features/auth/pages/RegisterPage'
import { OnboardingPage } from './features/auth/pages/OnboardingPage'

// Feature pages
import { DashboardPage } from './features/dashboard/DashboardPage'
import { ProductsPage } from './features/products/ProductsPage'
import { InventoryPage } from './features/inventory/InventoryPage'
import { SalesPage } from './features/sales/SalesPage'
import { TransfersPage } from './features/transfers/TransfersPage'
import { TransferDetailPage } from './features/transfers/TransferDetailPage'
import { PosPage } from './features/pos/PosPage'
import { ReceiptsPage } from './features/receipts/ReceiptsPage'
import { MonthReceiptsPage } from './features/receipts/MonthReceiptsPage'
import { ReceiptDetailPage } from './features/receipts/ReceiptDetailPage'
import { VerifyReceiptPage } from './features/receipts/VerifyReceiptPage'
import { MpesaPage } from './features/mpesa/MpesaPage'
import { CustomersPage } from './features/customers/CustomersPage'
import { SuppliersPage } from './features/suppliers/SuppliersPage'
import { ExpensesPage } from './features/expenses/ExpensesPage'
import { EmployeesPage } from './features/employees/EmployeesPage'
import { ReportsPage } from './features/reports/ReportsPage'
import { NotificationsPage } from './features/notifications/NotificationsPage'
import { ChatPage } from './features/chat/ChatPage'
import { SettingsPage } from './features/settings/SettingsPage'
import { AuditPage } from './features/audit/AuditPage'
import { WalletPage } from './features/wallet/WalletPage'
import { DrinksPage } from './features/drinks/DrinksPage'
import { BranchesPage } from './features/settings/BranchesPage'

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Toaster
          position="top-right"
          toastOptions={{
            style: {
              fontFamily: 'Manrope, sans-serif',
              fontSize: '0.875rem',
              borderRadius: '12px',
              border: '1px solid #E3E7EC',
              boxShadow: '0 12px 32px rgba(12, 18, 34, 0.08)',
            },
            success: { duration: 3000 },
            error: { duration: 5000 },
          }}
        />
        <Routes>
          {/* Public routes */}
          <Route path="/ingia" element={<LoginPage />} />
          <Route path="/badilisha-nenosiri" element={<ResetPasswordPage />} />
          <Route path="/jisajili" element={<RegisterPage />} />
          <Route path="/onboarding" element={<OnboardingPage />} />
          <Route path="/r/:token" element={<VerifyReceiptPage />} />

          {/* Protected routes */}
          <Route element={<AuthGuard />}>
            <Route element={<AppShell />}>
              <Route index element={<Navigate to="/dashibodi" replace />} />
              <Route path="/dashibodi" element={<DashboardPage />} />
              <Route path="/bidhaa" element={<ProductsPage />} />
              <Route path="/stock" element={<InventoryPage />} />
              <Route path="/mauzo" element={<SalesPage />} />
              <Route path="/uhamisho" element={<TransfersPage />} />
              <Route path="/uhamisho/:id" element={<TransferDetailPage />} />
              <Route path="/pos" element={<PosPage />} />
              <Route path="/wallet" element={<WalletPage />} />
              <Route path="/wallet/:section" element={<WalletPage />} />
              <Route path="/vinywaji" element={<DrinksPage />} />
              <Route path="/vinywaji/:section" element={<DrinksPage />} />
              <Route path="/risiti" element={<ReceiptsPage />} />
              <Route path="/risiti-za-deni" element={<MonthReceiptsPage kind="deni" />} />
              <Route path="/risiti-za-punguzo" element={<MonthReceiptsPage kind="punguzo" />} />
              <Route path="/risiti/:id" element={<ReceiptDetailPage />} />
              <Route path="/mpesa" element={<MpesaPage />} />
              <Route path="/wateja" element={<CustomersPage />} />
              <Route path="/wauzaji" element={<SuppliersPage />} />
              <Route path="/matumizi" element={<ExpensesPage />} />
              <Route path="/wafanyakazi" element={<EmployeesPage />} />
              <Route path="/ripoti" element={<ReportsPage />} />
              <Route path="/ripoti/:reportKey" element={<ReportsPage />} />
              <Route path="/arifa" element={<NotificationsPage />} />
              <Route path="/mazungumzo" element={<ChatPage />} />
              <Route path="/mipangilio" element={<SettingsPage />} />
              <Route path="/matawi" element={<BranchesPage />} />
              <Route path="/ukaguzi" element={<AuditPage />} />
            </Route>
          </Route>

          {/* Fallback */}
          <Route path="*" element={<Navigate to="/dashibodi" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  )
}
