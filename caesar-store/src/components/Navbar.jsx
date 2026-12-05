import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { NavLink, Link, useNavigate, useLocation } from 'react-router-dom';
import GlassPanel from './GlassPanel.jsx';
import ThemeToggle from './ThemeToggle.jsx';
import AccountAccess from './AccountAccess.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { supabase } from '../lib/supabase.js';

const LINKS = [
  { to: '/', label: 'Beranda' },
  { to: '/katalog', label: 'Katalog' },
  { to: '/tentang', label: 'Tentang' },
  { to: '/developer', label: 'Developer' },
  { to: '/kontak', label: 'Kontak' },
];

const isTextField = (el) =>
  el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));

const isDesktop = () => window.matchMedia('(min-width: 1024px)').matches;

const Icon = ({ d }) => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {d}
  </svg>
);

export default function Navbar() {
  const { user, isAdmin, signOut } = useAuth();
  const [avatar, setAvatar] = useState(null);
  useEffect(() => {
    let live = true;
    if (!user) { setAvatar(null); return undefined; }
    supabase.from("profiles").select("avatar_url").eq("id", user.id).maybeSingle().then(({ data }) => { if (live) setAvatar(data?.avatar_url || null); });
    return () => { live = false; };
  }, [user]);
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const [open, setOpen] = useState(false);
  const [typing, setTyping] = useState(false);
  const desktopSearch = useRef(null);
  const sheetSearch = useRef(null);
  const sheetClose = useRef(null);

  // Tutup menu saat rute atau query berubah
  useEffect(() => { setOpen(false); }, [pathname, search]);

  // Menu sheet: Escape menutup, scroll body dikunci, fokus kembali ke pemicu, tombol Back menutup menu
  useEffect(() => {
    if (!open) return undefined;
    const previous = document.activeElement;
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    const onPop = () => setOpen(false);
    document.addEventListener('keydown', onKey);
    window.addEventListener('popstate', onPop);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.history.pushState({ ...window.history.state, menuOpen: true }, '');
    const t = setTimeout(() => sheetClose.current?.focus(), 0);
    return () => {
      clearTimeout(t);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('popstate', onPop);
      document.body.style.overflow = prevOverflow;
      if (window.history.state?.menuOpen) window.history.back();
      if (previous instanceof HTMLElement) previous.focus?.();
    };
  }, [open]);

  // Lacak apakah pengguna sedang mengetik, untuk menyembunyikan tab bar bawah
  useEffect(() => {
    const onIn = (e) => setTyping(isTextField(e.target));
    const onOut = () => setTyping(false);
    document.addEventListener('focusin', onIn);
    document.addEventListener('focusout', onOut);
    return () => {
      document.removeEventListener('focusin', onIn);
      document.removeEventListener('focusout', onOut);
    };
  }, []);

  // Pintasan "/" dan Ctrl+K untuk fokus ke pencarian
  useEffect(() => {
    const onKey = (e) => {
      const isSlash = e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey;
      const isCtrlK = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k';
      if (!isSlash && !isCtrlK) return;
      if (isSlash && isTextField(e.target)) return;
      e.preventDefault();
      if (isDesktop()) {
        desktopSearch.current?.focus();
      } else {
        setOpen(true);
        setTimeout(() => sheetSearch.current?.focus(), 80);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const onSearch = (e) => {
    e.preventDefault();
    const q = new FormData(e.currentTarget).get('q')?.toString().trim();
    setOpen(false);
    navigate(q ? `/katalog?q=${encodeURIComponent(q)}` : '/katalog');
  };

  const onSignOut = () => {
    setOpen(false);
    signOut();
  };

  const authButtons = user ? (
    <>
      {isAdmin && <Link to="/admin" className="btn-ghost btn-compact">Admin</Link>}
      <details className="account-menu">
        <summary className="btn-ghost btn-compact">{avatar ? <img src={avatar} className="account-avatar-small" alt="" /> : '◉'} Akun</summary>
        <div className="account-menu-list"><Link to="/akun">Akun saya</Link><Link to="/akun?tab=pesanan">Pesanan saya</Link><button type="button" onClick={onSignOut}>Keluar</button></div>
      </details>
    </>
  ) : (
    <>
      <Link to="/login" className="btn-ghost btn-compact">Masuk</Link>
      <Link to="/daftar" className="btn-solid btn-compact">Daftar</Link>
    </>
  );

  const hideTabBar = typing || pathname.startsWith('/produk');

  return (
    <>
      <a href="#main" className="skip-link">Lewati ke konten</a>

      <GlassPanel as="header" className="navbar">
        <Link to="/" className="brand" aria-label="Caêsâr, ke beranda">
          <img src="/logo.png" alt="" width={34} height={34} className="brand-logo" />
          <span>Caêsâr</span>
        </Link>
        <nav className="nav-desktop" aria-label="Menu utama">
          {LINKS.map((l) => (
            <NavLink key={l.to} to={l.to} end={l.to === '/'} className="nav-link">
              {l.label}
            </NavLink>
          ))}
        </nav>
        <span className="spacer" />
        <form onSubmit={onSearch} role="search" className="nav-desktop search-form">
          <label className="meta" htmlFor="q-desktop" style={{ position: 'absolute', left: -9999 }}>Cari produk</label>
          <input
            id="q-desktop"
            ref={desktopSearch}
            name="q"
            type="search"
            className="field search-input"
            placeholder="Cari produk ( / )"
            autoComplete="off"
            enterKeyHint="search"
          />
        </form>
        <ThemeToggle />
        <AccountAccess />
        <button
          type="button"
          className="icon-btn menu-toggle"
          aria-expanded={open}
          aria-controls="menu-sheet"
          aria-label={open ? 'Tutup menu' : 'Buka menu'}
          onClick={() => setOpen((o) => !o)}
        >
          <Icon d={open ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />} />
        </button>
      </GlassPanel>

      {open && createPortal(
        <div className="menu-sheet" id="menu-sheet" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="menu-sheet-head">
            <span className="meta">Menu</span>
            <button ref={sheetClose} type="button" className="icon-btn" aria-label="Tutup menu" onClick={() => setOpen(false)}>
              <Icon d={<path d="M6 6l12 12M18 6L6 18" />} />
            </button>
          </div>
          <form onSubmit={onSearch} role="search" className="menu-search">
            <label htmlFor="q-sheet" className="field-label">Cari produk</label>
            <div className="menu-search-row">
              <input
                id="q-sheet"
                ref={sheetSearch}
                name="q"
                type="search"
                className="field"
                placeholder="Contoh: ChatGPT, Coding"
                autoComplete="off"
                enterKeyHint="search"
              />
              <button type="submit" className="btn-solid">Cari</button>
            </div>
          </form>
          <nav aria-label="Menu utama" className="menu-links">
            {LINKS.map((l) => (
              <NavLink key={l.to} to={l.to} end={l.to === '/'} className="menu-link">
                {l.label}
              </NavLink>
            ))}
          </nav>
          <div className="menu-account">
            {user ? (
              <>
                {isAdmin && <Link to="/admin" className="btn-ghost">Admin</Link>}
                <Link to="/akun" className="btn-ghost">Akun saya</Link><Link to="/akun?tab=pesanan" className="btn-ghost">Pesanan saya</Link>
                <button type="button" className="btn-ghost" onClick={onSignOut}>Keluar</button>
              </>
            ) : (
              <>
                <Link to="/login" className="btn-ghost">Masuk</Link>
                <Link to="/daftar" className="btn-solid">Daftar</Link>
              </>
            )}
          </div>
        </div>,
        document.body,
      )}

      <nav className="tabbar" aria-label="Navigasi cepat" hidden={hideTabBar}>
        <NavLink to="/" end className="tab-link">
          <Icon d={<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" />} />
          <span>Beranda</span>
        </NavLink>
        <NavLink to="/katalog" className="tab-link">
          <Icon d={<><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /></>} />
          <span>Katalog</span>
        </NavLink>
        <button type="button" className="tab-link" onClick={() => setOpen(true)}>
          <Icon d={<><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></>} />
          <span>Cari</span>
        </button>
        <NavLink to="/login" className="tab-link">
          <Icon d={<><circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" /></>} />
          <span>Akun</span>
        </NavLink>
      </nav>
    </>
  );
}
