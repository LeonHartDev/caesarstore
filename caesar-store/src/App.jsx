import { lazy, Suspense, useEffect } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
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
const AccountPage = lazy(() => import('./pages/AccountPage.jsx'));
const Static = lazy(() => import('./pages/Static.jsx'));
const NotFound = lazy(() => import('./pages/NotFound.jsx'));

// /akun adalah satu-satunya halaman akun. Tautan lama ke /account diteruskan ke tab yang setara.
const TAB_ALIASES = { overview: 'profil', purchases: 'pesanan', settings: 'profil', secoin: 'profil' };

function AccountRedirect() {
  const { search } = useLocation();
  const tab = TAB_ALIASES[new URLSearchParams(search).get('tab')];
  return <Navigate to={tab ? `/akun?tab=${tab}` : '/akun'} replace />;
}

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo({ top: 0, left: 0, behavior: 'instant' }); }, [pathname]);
  return null;
}

export default function App() {
  const { pathname } = useLocation();
  const mainClass = pathname.startsWith('/produk') ? 'app-main has-buybar' : 'app-main';
  return (
    <>
      <ScrollToTop />
      <Navbar />
      <main id="main" tabIndex={-1} className={mainClass}>
        <Suspense fallback={<section className="section container"><p className="muted" role="status">Memuat halaman…</p></section>}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/katalog" element={<Catalog />} />
            <Route path="/produk/:slug" element={<ProductDetail />} />
            <Route path="/developer" element={<Developer />} />
            <Route path="/login" element={<Login />} />
            <Route path="/daftar" element={<Signup />} />
            <Route path="/signup" element={<Navigate to="/daftar" replace />} />
            <Route path="/cek-email" element={<CheckInbox />} />
            <Route path="/lupa-password" element={<ForgotPassword />} />
            <Route path="/reset-password" element={<ResetPassword />} />
            <Route path="/admin" element={<Admin />} />
            <Route path="/admin/akses" element={<AdminAccess />} />
            <Route path="/admin/badge" element={<AdminBadges />} />
            <Route path="/akun" element={<AccountPage />} />
            <Route path="/account" element={<AccountRedirect />} />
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
