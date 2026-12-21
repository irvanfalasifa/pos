import { useEffect } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
import { useAuthStore } from './stores/authStore'
import LoginPage from './pages/LoginPage'
import WorkspacePage from './pages/WorkspacePage'
import DashboardPage from './pages/DashboardPage'
import ProtectedRoute from './components/ProtectedRoute'
import RequirePermission from './components/RequirePermission'
import AppLayout from './components/AppLayout'
import ProductsPage from './pages/ProductsPage'
import CashierPage from './pages/CashierPage'
import TablesPage from './pages/TablesPage'
import OrdersPage from './pages/OrdersPage'
import KdsPage from './pages/KdsPage'
import AuditPage from './pages/AuditPage'
import SettingsPage from './pages/SettingsPage'
import TablesAdminPage from './pages/TablesAdminPage'
import UsersPage from './pages/UsersPage'
import RolesPage from './pages/RolesPage'
import { useToastStore } from './stores/toastStore'
import ShiftPage from './pages/ShiftPage'
import ShiftsAdminPage from './pages/ShiftsAdminPage'
import ReportsPage from './pages/ReportsPage'
import InventoryPage from './pages/InventoryPage'
import PurchasesPage from './pages/PurchasesPage'
import QrAdminPage from './pages/QrAdminPage'
import PublicMenuPage from './pages/public/PublicMenuPage'

export default function App() {
  const fetchMe = useAuthStore((s) => s.fetchMe)

  useEffect(() => {
    fetchMe()
  }, [fetchMe])

    // Sesi berakhir (token dicabut, akun dinonaktifkan, atau password diganti di perangkat lain)
  useEffect(() => {
    const onExpired = () => {
      if (useAuthStore.getState().user) {
        useAuthStore.setState({ user: null })
        useToastStore.getState().push('error', 'Sesi Anda berakhir, silakan masuk kembali')
      }
    }
    window.addEventListener('auth:expired', onExpired)
    return () => window.removeEventListener('auth:expired', onExpired)
  }, [])

  return (
    <Routes>
      <Route path="/m/:token" element={<PublicMenuPage />} />
      <Route path="/login" element={<LoginPage />} />

      {/* Dashboard Manajemen */}
      <Route element={<ProtectedRoute allowedRoles={['admin', 'inventory']} />}>
        <Route element={<AppLayout workspace="manajemen" />}>
          <Route path="/manajemen" element={<DashboardPage />} />
          <Route
            path="/manajemen/produk"
            element={
              <RequirePermission code="product.view">
                <ProductsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/manajemen/inventori"
            element={
              <RequirePermission code="inventory.view">
                <InventoryPage />
              </RequirePermission>
            }
          />
          <Route
            path="/manajemen/pembelian"
            element={
              <RequirePermission code="purchase.view">
                <PurchasesPage />
              </RequirePermission>
            }
          />
          <Route
            path="/manajemen/promosi"
            element={
              <RequirePermission code="promo.view">
                <PurchasesPage />
              </RequirePermission>
            }
          />
          <Route
            path="/manajemen/laporan"
            element={
              <RequirePermission code="report.view">
                <ReportsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/manajemen/pengguna"
            element={
              <RequirePermission code="user.manage">
                <UsersPage />
              </RequirePermission>
            }
          />
          <Route
            path="/manajemen/role"
            element={
              <RequirePermission code="role.manage">
                <RolesPage />
              </RequirePermission>
            }
          />
          <Route
            path="/manajemen/shift"
            element={
              <RequirePermission code="shift.review">
                <ShiftsAdminPage />
              </RequirePermission>
            }
          />
          <Route
            path="/manajemen/audit"
            element={
              <RequirePermission code="audit.view">
                <AuditPage />
              </RequirePermission>
            }
          />
          <Route
            path="/manajemen/meja"
            element={
              <RequirePermission code="table.manage">
                <TablesAdminPage />
              </RequirePermission>
            }
          />
          <Route
            path="/manajemen/qr"
            element={
              <RequirePermission code="qr.manage">
                <QrAdminPage />
              </RequirePermission>
            }
          />
          <Route
            path="/manajemen/pengaturan"
            element={
              <RequirePermission code="settings.manage">
                <SettingsPage />
              </RequirePermission>
            }
          />
        </Route>
      </Route>

      {/* Operasional POS */}
      <Route element={<ProtectedRoute allowedRoles={['cashier', 'waiter']} />}>
        <Route element={<AppLayout workspace="pos" />}>
          <Route
            path="/pos"
            element={
              <RequirePermission code="order.create">
                <CashierPage />
              </RequirePermission>
            }
          />
          <Route
            path="/pos/meja"
            element={
              <RequirePermission code="order.view">
                <TablesPage />
              </RequirePermission>
            }
          />
          <Route
            path="/pos/transaksi"
            element={
              <RequirePermission code="order.view">
                <OrdersPage />
              </RequirePermission>
            }
          />
          <Route
            path="/pos/shift"
            element={
              <RequirePermission code="shift.operate">
                <ShiftPage />
              </RequirePermission>
            }
          />
        </Route>
      </Route>

      {/* Dapur */}
      <Route element={<ProtectedRoute allowedRoles={['kitchen']} />}>
        <Route element={<AppLayout workspace="dapur" />}>
          <Route
            path="/dapur"
            element={
              <RequirePermission code="order.view">
                <KdsPage />
              </RequirePermission>
            }
          />
        </Route>
      </Route>

      <Route element={<ProtectedRoute />}>
        <Route
          path="/tanpa-akses"
          element={<WorkspacePage title="Belum ada akses" description="Akun Anda belum diberi role. Hubungi owner." />}
        />
      </Route>

      <Route path="*" element={<Navigate to="/login" replace />} />
    </Routes>
  )
}