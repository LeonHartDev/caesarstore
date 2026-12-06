import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const state = {
  session: null,
  profile: null,
  updates: [],
  updateError: null,
  sessions: [],
};

function makeProfilesQuery() {
  let pendingPatch = null;
  const query = {
    select: () => query,
    eq: () => query,
    update: (patch) => {
      pendingPatch = patch;
      return query;
    },
    upsert: async () => ({ data: null, error: null }),
    maybeSingle: async () => {
      if (pendingPatch) {
        state.updates.push(pendingPatch);
        if (state.updateError) return { data: null, error: state.updateError };
        state.profile = { ...(state.profile || { id: 'u1' }), ...pendingPatch };
        return { data: { ...state.profile }, error: null };
      }
      return { data: state.profile ? { ...state.profile } : null, error: null };
    },
  };
  return query;
}

const supabase = {
  auth: {
    getSession: async () => ({ data: { session: state.session } }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
    signOut: async () => ({ error: null }),
  },
  from: (table) => {
    if (table === 'profiles') return makeProfilesQuery();
    const empty = {
      select: () => empty,
      eq: () => empty,
      order: () => empty,
      then: (resolve) => Promise.resolve({ data: [], error: null }).then(resolve),
    };
    return empty;
  },
  rpc: async (name) => {
    if (name === 'account_sessions') return { data: state.sessions, error: null };
    if (name === 'account_deletion_state') return { data: { pending: false }, error: null };
    if (name === 'secoin_balance') return { data: 25, error: null };
    return { data: null, error: null };
  },
  storage: { from: () => ({ getPublicUrl: () => ({ data: { publicUrl: '' } }) }) },
};

vi.mock('../../src/lib/supabase.js', () => ({
  supabase,
  isSupabaseConfigured: true,
}));

vi.mock('../../src/lib/captcha.js', () => ({
  CAPTCHA_ENABLED: false,
  TURNSTILE_SITE_KEY: '',
  getCaptchaProof: vi.fn(),
  verifyCaptchaToken: vi.fn(),
  resetTurnstile: () => {},
}));

const { ThemeProvider, THEME_KEY, THEME_PENDING_KEY, clearPendingTheme } = await import('../../src/context/ThemeContext.jsx');
const { AuthProvider } = await import('../../src/context/AuthContext.jsx');
const { AccountProvider } = await import('../../src/context/AccountContext.jsx');
const { default: Navbar } = await import('../../src/components/Navbar.jsx');
const { default: SecurityTab } = await import('../../src/components/account/SecurityTab.jsx');

function wrap(ui, initialEntries = ['/']) {
  return render(
    <ThemeProvider>
      <AuthProvider>
        <AccountProvider>
          <MemoryRouter initialEntries={initialEntries}>{ui}</MemoryRouter>
        </AccountProvider>
      </AuthProvider>
    </ThemeProvider>,
  );
}

beforeEach(() => {
  state.session = null;
  state.profile = null;
  state.updates = [];
  state.updateError = null;
  state.sessions = [];
  localStorage.clear();
  clearPendingTheme();
  document.cookie = 'theme=; path=/; max-age=0';
  document.documentElement.removeAttribute('data-theme');
});

describe('theme persistence', () => {
  test('index.html inline theme script matches vercel.json CSP hash', () => {
    const html = readFileSync(join(process.cwd(), 'index.html'), 'utf8');
    const match = html.match(/<script>([\s\S]*?)<\/script>/);
    expect(match).toBeTruthy();
    const expectedHash = `sha256-${createHash('sha256').update(match[1], 'utf8').digest('base64')}`;
    const vercel = readFileSync(join(process.cwd(), 'vercel.json'), 'utf8');
    expect(vercel).toContain(expectedHash);
  });

  test('signed-out theme toggle persists in storage, cookie, and across remount', () => {
    const first = wrap(<Navbar />);
    fireEvent.click(screen.getByRole('button', { name: /switch to dark theme/i }));
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(localStorage.getItem(THEME_KEY)).toBe('dark');
    expect(document.cookie).toContain('theme=dark');
    first.unmount();

    // Simulate reload where the DOM attribute starts absent (e.g. inline script skipped).
    document.documentElement.removeAttribute('data-theme');
    wrap(<Navbar />);
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(screen.getByRole('button', { name: /switch to light theme/i })).toBeTruthy();
  });

  test('navbar toggle persists theme to the signed-in profile and survives reload', async () => {
    state.session = { user: { id: 'u1', email: 'buyer@example.com', email_confirmed_at: '2026-12-01T00:00:00Z' } };
    state.profile = { id: 'u1', display_name: 'Buyer', username: 'buyer', theme: 'light', locale: 'en' };

    const first = wrap(<Navbar />);
    await waitFor(() => expect(screen.getByRole('button', { name: /switch to dark theme/i })).toBeTruthy());

    fireEvent.click(screen.getByRole('button', { name: /switch to dark theme/i }));
    await waitFor(() => expect(state.updates).toEqual([{ theme: 'dark' }]));
    expect(state.profile.theme).toBe('dark');
    expect(localStorage.getItem(THEME_PENDING_KEY)).toBeNull();
    first.unmount();

    // Reload: must remain dark after profile loads.
    wrap(<Navbar />);
    await waitFor(() => expect(document.documentElement.getAttribute('data-theme')).toBe('dark'));
    expect(screen.getByRole('button', { name: /switch to light theme/i })).toBeTruthy();
  });

  test('pending local toggle is not overwritten by stale profile.theme on reload', async () => {
    localStorage.setItem(THEME_KEY, 'dark');
    localStorage.setItem(THEME_PENDING_KEY, 'dark');
    state.session = { user: { id: 'u1', email: 'buyer@example.com', email_confirmed_at: '2026-12-01T00:00:00Z' } };
    state.profile = { id: 'u1', display_name: 'Buyer', username: 'buyer', theme: 'light', locale: 'en' };

    wrap(<Navbar />);
    await waitFor(() => expect(state.updates).toEqual([{ theme: 'dark' }]));
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(localStorage.getItem(THEME_KEY)).toBe('dark');
    expect(screen.getByRole('button', { name: /switch to light theme/i })).toBeTruthy();
  });

  test('fresh device picks up dark theme from profile and updates toggle state', async () => {
    state.session = { user: { id: 'u1', email: 'buyer@example.com', email_confirmed_at: '2026-12-01T00:00:00Z' } };
    state.profile = { id: 'u1', display_name: 'Buyer', username: 'buyer', theme: 'dark', locale: 'en' };

    wrap(<Navbar />);
    await waitFor(() => expect(document.documentElement.getAttribute('data-theme')).toBe('dark'));
    expect(screen.getByRole('button', { name: /switch to light theme/i })).toBeTruthy();
  });

  test('persists synchronously when document.startViewTransition runs its callback async', () => {
    let runTransition;
    const original = document.startViewTransition;
    document.startViewTransition = (cb) => {
      runTransition = cb;
      return { ready: Promise.reject(new Error('skipped')) };
    };
    try {
      wrap(<Navbar />);
      fireEvent.click(screen.getByRole('button', { name: /switch to dark theme/i }));
      // Saved before the deferred transition callback runs.
      expect(localStorage.getItem(THEME_KEY)).toBe('dark');
      expect(localStorage.getItem(THEME_PENDING_KEY)).toBe('dark');
      expect(document.cookie).toContain('theme=dark');
      runTransition();
      expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    } finally {
      document.startViewTransition = original;
    }
  });

  test('keeps dark theme when profile update fails on toggle', async () => {
    state.session = { user: { id: 'u1', email: 'buyer@example.com', email_confirmed_at: '2026-12-01T00:00:00Z' } };
    state.profile = { id: 'u1', display_name: 'Buyer', username: 'buyer', theme: 'light', locale: 'en' };
    state.updateError = { message: 'network error' };

    const first = wrap(<Navbar />);
    await waitFor(() => expect(screen.getByRole('button', { name: /switch to dark theme/i })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: /switch to dark theme/i }));
    await waitFor(() => expect(state.updates.length).toBe(1));
    expect(localStorage.getItem(THEME_PENDING_KEY)).toBe('dark');
    first.unmount();

    wrap(<Navbar />);
    await waitFor(() => expect(state.updates.length).toBe(2));
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(screen.getByRole('button', { name: /switch to light theme/i })).toBeTruthy();
  });
});

describe('session list auto-fit', () => {
  test('renders parsed device labels and truncated long user-agents inside .session-list', async () => {
    const winUa = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
    const iosUa = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
    state.session = { user: { id: 'u1', email: 'buyer@example.com', email_confirmed_at: '2026-12-01T00:00:00Z' } };
    state.profile = { id: 'u1', display_name: 'Buyer', username: 'buyer', theme: 'light', locale: 'en' };
    state.sessions = [
      { id: 's1', user_agent: winUa, created_at: '2026-12-06T01:00:00Z', updated_at: '2026-12-06T01:10:00Z' },
      { id: 's2', user_agent: iosUa, created_at: '2026-12-06T01:02:00Z', updated_at: '2026-12-06T01:05:00Z' },
      { id: 's3', user_agent: 'Mozilla test', created_at: '2026-12-06T01:00:00Z', updated_at: '2026-12-06T01:00:00Z' },
      { id: 's4', user_agent: '', created_at: '2026-12-06T01:00:00Z', updated_at: '2026-12-06T01:00:00Z' },
    ];

    const { container } = wrap(<SecurityTab />, ['/account/security']);
    await waitFor(() => expect(container.querySelectorAll('.session-row').length).toBe(4));

    expect(screen.getByText('Chrome · Windows')).toBeTruthy();
    expect(screen.getByText('Safari · iPhone')).toBeTruthy();
    expect(screen.getByText(winUa).className).toContain('truncated');
    expect(screen.getByText('Mozilla test')).toBeTruthy();
    expect(screen.getByText('Unknown device')).toBeTruthy();
    expect(screen.getAllByText('Active').length).toBe(4);
  });

  test('grid containers constrain tracks with minmax(0, 1fr)', () => {
    const css = readFileSync(join(process.cwd(), 'src', 'index.css'), 'utf8');
    expect(css).toMatch(/\.stack\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)/);
    expect(css).toMatch(/\.stack-lg\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)/);
    expect(css).toMatch(/\.session-row\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)\s+auto/);
    expect(css).toMatch(/\.session-meta\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)/);
  });
});

describe('bottom navigation toolbar', () => {
  test('renders visible toolbar on home and product pages and only marks typing via class', () => {
    const home = wrap(<Navbar />, ['/']);
    const nav = screen.getByRole('navigation', { name: /quick navigation/i });
    expect(nav.hasAttribute('hidden')).toBe(false);
    expect(nav.querySelectorAll('.tool-link').length).toBe(5);

    const search = screen.getByLabelText(/search prompts/i);
    fireEvent.focusIn(search);
    expect(nav.classList.contains('is-typing')).toBe(true);
    expect(nav.hasAttribute('hidden')).toBe(false);
    home.unmount();

    wrap(<Navbar />, ['/product/demo-pack']);
    const productNav = screen.getByRole('navigation', { name: /quick navigation/i });
    expect(productNav.hasAttribute('hidden')).toBe(false);
  });

  test('highlights only Top up when on /account/secoin', () => {
    wrap(<Navbar />, ['/account/secoin']);
    const nav = screen.getByRole('navigation', { name: /quick navigation/i });
    const active = [...nav.querySelectorAll('.tool-link[aria-current="page"]')].map((el) => el.textContent);
    expect(active).toEqual(['Top up']);
  });

  test('CSS renders .toolbar across desktop widths without hiding it globally', () => {
    const css = readFileSync(join(process.cwd(), 'src', 'index.css'), 'utf8');
    expect(css).not.toMatch(/^\.toolbar\s*\{\s*display:\s*none;\s*\}/m);
    expect(css).toMatch(/\.toolbar\s*\{[^}]*display:\s*flex/);
    expect(css).toMatch(/@media\s*\(min-width:\s*768px\)\s*\{\s*\.toolbar\s*\{[^}]*left:\s*50%/);
  });
});
