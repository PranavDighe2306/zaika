import { Routes, Route } from 'react-router-dom';
import Home from './pages/Home.jsx';
import Login from './pages/Login.jsx';
import NotFound from './pages/NotFound.jsx';
import CustomerShell from './components/layout/CustomerShell.jsx';
import DashboardShell from './components/layout/DashboardShell.jsx';
import RequireRole from './components/auth/RequireRole.jsx';
import { staffNav, kitchenNav, adminNav } from './config/nav.js';
import { ACCESS } from './config/roles.js';
import MenuPage from './pages/customer/MenuPage.jsx';
import CartPage from './pages/customer/CartPage.jsx';
import OrdersPage from './pages/customer/OrdersPage.jsx';
import BillPage from './pages/customer/BillPage.jsx';
import StaffBilling from './pages/staff/StaffBillingPage.jsx';
import StaffExtras from './pages/staff/StaffExtrasPage.jsx';
import BookPage from './pages/BookPage.jsx';
import QueuePage from './pages/QueuePage.jsx';
import HelpPage from './pages/staff/HelpPage.jsx';
import StaffFloor from './pages/staff/StaffFloorPage.jsx';
import StaffOrders from './pages/staff/StaffOrdersPage.jsx';
import StaffRequests from './pages/staff/StaffRequestsPage.jsx';
import { KitchenBoard } from './pages/kitchen/KitchenPages.jsx';
import AdminAnalytics from './pages/admin/AnalyticsPage.jsx';
import AdminMenu from './pages/admin/MenuAdminPage.jsx';
import FloorPage from './pages/admin/FloorPage.jsx';
import TeamPage from './pages/admin/TeamPage.jsx';
import { AuthProvider } from './context/AuthContext.jsx';
import { ToastProvider } from './context/ToastContext.jsx';

export default function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/book" element={<BookPage />} />
          <Route path="/queue" element={<QueuePage />} />
          <Route path="/login" element={<Login />} />

          {/* Customer: reached through the table QR code. No account needed. */}
          <Route path="/t/:token" element={<CustomerShell />}>
            <Route index element={<MenuPage />} />
            <Route path="cart" element={<CartPage />} />
            <Route path="orders" element={<OrdersPage />} />
            <Route path="bill" element={<BillPage />} />
          </Route>

          {/* Staff surfaces. Guards decide what the UI shows; Row Level Security enforces access. */}
          <Route element={<RequireRole allow={ACCESS.staff} />}>
            <Route path="/staff" element={<DashboardShell title="Staff" nav={staffNav} />}>
              <Route index element={<StaffFloor />} />
              <Route path="orders" element={<StaffOrders />} />
              <Route path="requests" element={<StaffRequests />} />
              <Route path="billing" element={<StaffBilling />} />
                <Route path="more" element={<StaffExtras />} />
                <Route path="help" element={<HelpPage />} />
            </Route>
          </Route>

          <Route element={<RequireRole allow={ACCESS.kitchen} />}>
            <Route path="/kitchen" element={<DashboardShell title="Kitchen" nav={kitchenNav} />}>
              <Route index element={<KitchenBoard />} />
            </Route>
          </Route>

          <Route element={<RequireRole allow={ACCESS.admin} />}>
            <Route path="/admin" element={<DashboardShell title="Admin" nav={adminNav} />}>
              <Route index element={<AdminAnalytics />} />
              <Route path="help" element={<HelpPage />} />
              <Route path="floor" element={<FloorPage />} />
              <Route path="orders" element={<StaffOrders />} />
              <Route path="menu" element={<AdminMenu />} />
              <Route element={<RequireRole allow={ACCESS.adminOnly} />}>
                <Route path="team" element={<TeamPage />} />
              </Route>
            </Route>
          </Route>

          <Route path="*" element={<NotFound />} />
        </Routes>
      </ToastProvider>
    </AuthProvider>
  );
}
