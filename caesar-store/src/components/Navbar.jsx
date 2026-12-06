import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { NavLink, Link, useNavigate, useLocation } from 'react-router-dom';
import GlassPanel from './GlassPanel.jsx';
import ThemeToggle from './ThemeToggle.jsx';
import MusicPlayer from './MusicPlayer.jsx';
import AccountAccess from './AccountAccess.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useMediaQuery } from '../lib/useMediaQuery.js';
import { trapTab } from '../lib/useDialog.js';

const LINKS = [
  { to: '/', label: 'Beranda' },
  { to: '/katalog', label: 'Katalog' },
  { to: '/tentang', label: 'Tentang' },
  { to: '/developer', label: 'Developer' },
  { to: '/kontak', label: 'Kontak' },
];

const isTextField = (el) =>
  el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));

// Square terminals and a heavier stroke keep the icons in the same voice as the display type.
const Icon = ({ d }) => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="square" strokeLinejoin="miter" aria-hidden="true">
    {d}
  </svg>
);

const SEARCH_ICON = <><circle cx="11" cy="11" r="6" /><path d="m16 16 4 4" /></>;
const MENU_ICON = <path d="M4 7h16M4 12h16M4 17h16" />;
const CLOSE_ICON = <path d="M6 6l12 12M18 6L6 18" />;

export default function Navbar() {
  const { user, isAdmin, signOut } = useAuth();
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const [open, setOpen] = useState(false);
  const [typing, setTyping] = useState(false);
  const isDesktop = useMediaQuery('(min-width: 1200px)');
  const showExtras = useMediaQuery('(min-width: 1200px)');
  const desktopSearch = useRef(null);
  const sheetSearch = useRef(null);
  const sheetClose = useRef(null);
  const sheet = useRef(null);
  const focusSearch = useRef(false);

  const openSheet = useCallback((searchFirst) => {
    focusSearch.current = searchFirst;
    setOpen(true);
  }, []);

  useEffect(() => { setOpen(false); }, [pathname, search]);
  useEffect(() => { if (isDesktop) setOpen(false); }, [isDesktop]);

  useEffect(() => {
    if (!open) return undefined;
    const previous = document.activeElement;
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false);
      else trapTab(e, sheet.current);
    };
    const onPop = () => setOpen(false);
    document.addEventListener('keydown', onKey);
    window.addEventListener('popstate', onPop);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.history.pushState({ ...window.history.state, menuOpen: true }, '');
    const t = setTimeout(() => (focusSearch.current ? sheetSearch.current : sheetClose.current)?.focus(), 0);
    return () => {
      clearTimeout(t);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('popstate', onPop);
      document.body.style.overflow = prevOverflow;
      if (window.history.state?.menuOpen) window.history.back();
      if (previous instanceof HTMLElement) previous.focus?.();
    };
  }, [open]);

  // The bottom bar would sit under the on-screen keyboard while someone types.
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

  useEffect(() => {
    const onKey = (e) => {
      const isSlash = e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey;
      const isCtrlK = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k';
      if (!isSlash && !isCtrlK) return;
      if (isSlash && isTextField(e.target)) return;
      e.preventDefault();
      if (isDesktop) desktopSearch.current?.focus();
      else openSheet(true);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isDesktop, openSheet]);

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

  const hideTabBar = typing || pathname.startsWith('/produk');

  return (
    <>
      <a href="#main" className="skip-link">Lewati ke konten</a>

      <GlassPanel as="header" className="navbar">
        <Link to="/" className="brand">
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
        {isDesktop && (
          <form onSubmit={onSearch} role="search" className="header-search">
            <label className="meta" htmlFor="q-desktop">Cari</label>
            <input id="q-desktop" ref={desktopSearch} name="q" type="search" className="field" placeholder="produk" autoComplete="off" enterKeyHint="search" />
            <button className="search-submit" type="submit" aria-label="Cari produk"><Icon d={SEARCH_ICON} /></button>
          </form>
        )}
        {showExtras && <MusicPlayer />}
        {showExtras && <ThemeToggle />}
        <AccountAccess />
        <button type="button" className="icon-btn search-toggle" aria-label="Cari produk" onClick={() => openSheet(true)}>
          <Icon d={SEARCH_ICON} />
        </button>
        <button
          type="button"
          className="icon-btn menu-toggle"
          aria-expanded={open}
          aria-controls="menu-sheet"
          aria-label={open ? 'Tutup menu' : 'Buka menu'}
          onClick={() => (open ? setOpen(false) : openSheet(false))}
        >
          <Icon d={open ? CLOSE_ICON : MENU_ICON} />
        </button>
      </GlassPanel>

      {open && createPortal(
        <div ref={sheet} className="menu-sheet" id="menu-sheet" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="menu-sheet-head">
            <span className="meta">Menu</span>
            <span className="spacer" />
            {!showExtras && <MusicPlayer />}
            {!showExtras && <ThemeToggle />}
            <button ref={sheetClose} type="button" className="icon-btn" aria-label="Tutup menu" onClick={() => setOpen(false)}>
              <Icon d={CLOSE_ICON} />
            </button>
          </div>
          {!isDesktop && (
            <form onSubmit={onSearch} role="search" className="menu-search">
              <label className="meta" htmlFor="q-sheet">Cari produk</label>
              <div className="menu-search-row">
                <input id="q-sheet" ref={sheetSearch} name="q" type="search" className="field" placeholder="produk" autoComplete="off" enterKeyHint="search" />
                <button className="btn-solid" type="submit">Cari</button>
              </div>
            </form>
          )}
          <nav aria-label="Menu utama" className="menu-links">
            {LINKS.map((l) => (
              <NavLink key={l.to} to={l.to} end={l.to === '/'} className="menu-link" onClick={() => setOpen(false)}>
                {l.label}
              </NavLink>
            ))}
          </nav>
          <div className="menu-account">
            {user ? (
              <>
                {isAdmin && <Link to="/admin" className="btn-ghost" onClick={() => setOpen(false)}>Admin</Link>}
                <Link to="/akun" className="btn-ghost" onClick={() => setOpen(false)}>Akun saya</Link>
                <Link to="/akun?tab=pesanan" className="btn-ghost" onClick={() => setOpen(false)}>Pesanan saya</Link>
                <button type="button" className="btn-ghost" onClick={onSignOut}>Keluar</button>
              </>
            ) : (
              <>
                <Link to="/login" className="btn-ghost" onClick={() => setOpen(false)}>Masuk</Link>
                <Link to="/daftar" className="btn-solid" onClick={() => setOpen(false)}>Daftar</Link>
              </>
            )}
          </div>
        </div>,
        document.body,
      )}

      <nav className="tabbar" aria-label="Navigasi cepat" hidden={hideTabBar}>
        <NavLink to="/" end className="tab-link">
          <Icon d={<path d="M3 11l9-7 9 7v9h-6v-6H9v6H3z" />} />
          <span>Beranda</span>
        </NavLink>
        <NavLink to="/katalog" className="tab-link">
          <Icon d={<><rect x="3" y="3" width="7" height="7" /><rect x="14" y="3" width="7" height="7" /><rect x="3" y="14" width="7" height="7" /><rect x="14" y="14" width="7" height="7" /></>} />
          <span>Katalog</span>
        </NavLink>
        <NavLink to="/akun" className="tab-link">
          <Icon d={<><circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" /></>} />
          <span>Akun</span>
        </NavLink>
      </nav>
    </>
  );
}
