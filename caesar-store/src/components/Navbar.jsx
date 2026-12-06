import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { NavLink, Link, useNavigate, useLocation } from 'react-router-dom';
import GlassPanel from './GlassPanel.jsx';
import ThemeToggle from './ThemeToggle.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useAccount } from '../context/AccountContext.jsx';
import { formatSeCoin } from '../config/secoin.js';

const LINKS = [
  { to: '/', label: 'Home', end: true },
  { to: '/catalog', label: 'Catalog' },
  { to: '/about', label: 'About' },
  { to: '/support', label: 'Support' },
];

const isTextField = (el) => el instanceof HTMLElement
  && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));

const Icon = ({ children }) => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);

/* Account cluster: always on screen, at every breakpoint, never in the menu. */
function AccountCluster() {
  const { user, ready, displayName, avatarUrl, emailVerified } = useAuth();
  const { balance } = useAccount();

  if (!ready) {
    return (
      <div className="account-cluster" aria-hidden="true">
        <span className="secoin-pill"><span className="dot" />SC —</span>
        <span className="account-btn">Account</span>
      </div>
    );
  }

  return (
    <div className="account-cluster">
      <Link
        to={user ? '/account/secoin' : '/sign-up'}
        className="secoin-pill"
        title={user ? 'Your SeCoin balance · top up' : 'Sign in to use SeCoin'}
        aria-label={user ? `SeCoin balance ${balance === null ? 'loading' : formatSeCoin(balance)}` : 'SeCoin balance, sign in required'}
      >
        <span className="dot" aria-hidden="true" />
        <strong>{user ? (balance === null ? '—' : formatSeCoin(balance)) : '—'}</strong>
        <small>SC</small>
      </Link>
      {user ? (
        <Link
          to="/account"
          className="account-btn"
          aria-label={`Account: ${displayName}${emailVerified ? '' : ', email not verified'}`}
        >
          <span className="account-avatar">
            {avatarUrl
              ? <img src={avatarUrl} alt="" />
              : (displayName || 'A').slice(0, 1).toUpperCase()}
          </span>
          <span className="label-full">Account</span>
          {!emailVerified && <span className="verify-dot" title="Email not verified" />}
        </Link>
      ) : (
        <Link to="/sign-in" className="account-btn">Sign in</Link>
      )}
    </div>
  );
}

export default function Navbar() {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [typing, setTyping] = useState(false);
  const desktopSearch = useRef(null);
  const menuClose = useRef(null);

  useEffect(() => { setMenuOpen(false); }, [pathname, search]);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const previous = document.activeElement;
    const onKey = (event) => { if (event.key === 'Escape') setMenuOpen(false); };
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const timer = setTimeout(() => menuClose.current?.focus(), 0);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      if (previous instanceof HTMLElement) previous.focus?.();
    };
  }, [menuOpen]);

  useEffect(() => {
    const onFocusIn = (event) => setTyping(isTextField(event.target));
    const onFocusOut = () => setTyping(false);
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);
    return () => {
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
    };
  }, []);

  useEffect(() => {
    const onKey = (event) => {
      const slash = event.key === '/' && !event.ctrlKey && !event.metaKey && !event.altKey;
      const ctrlK = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k';
      if (!slash && !ctrlK) return;
      if (slash && isTextField(event.target)) return;
      event.preventDefault();
      desktopSearch.current?.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const onSearch = (event) => {
    event.preventDefault();
    const q = new FormData(event.currentTarget).get('q')?.toString().trim();
    setMenuOpen(false);
    navigate(q ? `/catalog?q=${encodeURIComponent(q)}` : '/catalog');
  };

  const toolbarHidden = typing || pathname.startsWith('/product/');

  return (
    <>
      <a href="#main" className="skip-link">Skip to content</a>

      <GlassPanel as="header" className="navbar" role="banner">
        <Link to="/" className="brand" aria-label="Caêsâr home">
          <img src="/logo.png" alt="" width={30} height={30} className="brand-logo" />
          <span>Caêsâr</span>
        </Link>

        <nav className="nav-links" aria-label="Main navigation">
          {LINKS.map((link) => (
            <NavLink key={link.to} to={link.to} end={link.end} className="nav-link">
              {link.label}
            </NavLink>
          ))}
        </nav>

        <span className="spacer" />

        <form className="nav-search" role="search" onSubmit={onSearch}>
          <label htmlFor="nav-q" className="sr-only">Search prompts</label>
          <input
            id="nav-q"
            ref={desktopSearch}
            type="search"
            name="q"
            placeholder="Search prompts  /"
            autoComplete="off"
            enterKeyHint="search"
          />
          <button type="submit" aria-label="Search">
            <Icon><circle cx="11" cy="11" r="6" /><path d="m16 16 4 4" /></Icon>
          </button>
        </form>

        <ThemeToggle />
        <AccountCluster />
        <button
          type="button"
          className="icon-btn"
          aria-expanded={menuOpen}
          aria-controls="menu-sheet"
          aria-label={menuOpen ? 'Close menu' : 'Open menu'}
          onClick={() => setMenuOpen((open) => !open)}
        >
          <Icon>{menuOpen ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}</Icon>
        </button>
      </GlassPanel>

      {menuOpen && createPortal(
        <div className="menu-sheet" id="menu-sheet" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="menu-sheet-head">
            <span className="eyebrow">Menu</span>
            <button ref={menuClose} type="button" className="icon-btn" onClick={() => setMenuOpen(false)} aria-label="Close menu">
              <Icon><path d="M6 6l12 12M18 6L6 18" /></Icon>
            </button>
          </div>
          <form role="search" className="form" onSubmit={onSearch}>
            <label htmlFor="menu-q" className="field-label">Search prompts</label>
            <input id="menu-q" name="q" type="search" className="field" placeholder="ChatGPT, coding, research…" enterKeyHint="search" />
          </form>
          <nav className="menu-links" aria-label="Menu">
            {LINKS.map((link) => (
              <NavLink key={link.to} to={link.to} end={link.end} className="menu-link">
                {link.label}
              </NavLink>
            ))}
          </nav>
        </div>,
        document.body,
      )}

      <nav className="toolbar" aria-label="Quick navigation" hidden={toolbarHidden}>
        <NavLink to="/" end className="tool-link">
          <Icon><path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" /></Icon>
          <span>Home</span>
        </NavLink>
        <NavLink to="/catalog" className="tool-link">
          <Icon><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /></Icon>
          <span>Catalog</span>
        </NavLink>
        <NavLink to="/wishlist" className="tool-link">
          <Icon><path d="M12 20s-7-4.35-7-9.5A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 7 3.5C19 15.65 12 20 12 20z" /></Icon>
          <span>Saved</span>
        </NavLink>
        <NavLink to="/account/secoin" className="tool-link">
          <Icon><circle cx="12" cy="12" r="8" /><path d="M12 8v8M9.5 10.5h4a1.5 1.5 0 0 1 0 3h-3a1.5 1.5 0 0 0 0 3h4" /></Icon>
          <span>Top up</span>
        </NavLink>
        <NavLink to="/account" className="tool-link">
          <Icon><circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" /></Icon>
          <span>Account</span>
        </NavLink>
      </nav>
    </>
  );
}
