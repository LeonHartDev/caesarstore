import { lazy, Suspense } from 'react';
import { Routes, Route, useLocation } from 'react-router-dom';
import Navbar from './components/Navbar.jsx';
import Footer from './components/Footer.jsx';
import Home from './pages/Home.jsx';

// Halaman selain beranda dimuat on-demand agar bundle awal kecil
const Catalog = lazy(() => import('./pages/Catalog.jsx'));
const ProductDetail = lazy(() => import('./pages/ProductDetail.jsx'));
const Developer = lazy(() => import('./pages/Developer.jsx'));
const Login = lazy(() => import('./pages/Login.jsx'));
const Signup = lazy(() => import('./pages/Signup.jsx'));
const CheckInbox = lazy(() => import('./pages/CheckInbox.jsx'));
const ForgotPassword = lazy(() => import('./pages/ForgotPassword.jsx'));
const ResetPassword = lazy(() => import('./pages/ResetPassword.jsx'));
const Admin = lazy(() => import('./pages/Admin.jsx'));
const AdminAccess = lazy(() => import('./pages/AdminAccess.jsx'));
const AdminBadges = lazy(() => import('./pages/AdminBadges.jsx'));
const CustomerAccount = lazy(() => import('./pages/CustomerAccount.jsx'));
const AccountPage = lazy(() => import('./pages/AccountPage.jsx'));
const Static = lazy(() => import('./pages/Static.jsx'));
const NotFound = lazy(() => import('./pages/NotFound.jsx'));

export default function App() {
  const { pathname } = useLocation();
  const mainClass = pathname.startsWith('/produk') ? 'app-main has-buybar' : 'app-main';
  return (
    <>
      <Navbar />
      <main id="main" tabIndex={-1} className={mainClass}>
        <Suspense fallback={<section className="section container muted">Memuat…</section>}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/katalog" element={<Catalog />} />
            <Route path="/produk/:slug" element={<ProductDetail />} />
            <Route path="/developer" element={<Developer />} />
            <Route path="/login" element={<Login />} />
            <Route path="/daftar" element={<Signup />} />
            <Route path="/signup" element={<Signup />} />
            <Route path="/cek-email" element={<CheckInbox />} />
            <Route path="/lupa-password" element={<ForgotPassword />} />
            <Route path="/reset-password" element={<ResetPassword />} />
            <Route path="/admin" element={<Admin />} />
            <Route path="/admin/akses" element={<AdminAccess />} />
            <Route path="/admin/badge" element={<AdminBadges />} />
            <Route path="/account" element={<CustomerAccount />} />
            <Route path="/akun" element={<AccountPage />} />
            <Route path="/tentang" element={<Static kind="tentang" />} />
            <Route path="/privacy" element={<Static kind="privacy" />} />
            <Route path="/kontak" element={<Static kind="kontak" />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </main>
      <Footer />
    </>
  );
}
