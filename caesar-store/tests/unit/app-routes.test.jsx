import { describe, expect, test, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

// A tiny in-memory stand-in for the Supabase client. Every query builder method
// returns `this` and resolves through `then`, which is how postgrest-js behaves.
function makeQuery(result = { data: [], error: null }) {
  const query = {
    select: () => query,
    eq: () => query,
    in: () => query,
    order: () => query,
    limit: () => query,
    maybeSingle: async () => result,
    single: async () => result,
    then: (resolve, reject) => Promise.resolve(result).then(resolve, reject),
  };
  return query;
}

const supabase = {
  auth: {
    getSession: async () => ({ data: { session: null } }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
    signOut: async () => ({ error: null }),
  },
  from: () => makeQuery(),
  rpc: async () => ({ data: 0, error: null }),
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

const { default: App } = await import('../../src/App.jsx');
const { ThemeProvider } = await import('../../src/context/ThemeContext.jsx');
const { AuthProvider } = await import('../../src/context/AuthContext.jsx');
const { AccountProvider } = await import('../../src/context/AccountContext.jsx');

function renderAt(path) {
  return render(
    <ThemeProvider>
      <AuthProvider>
        <AccountProvider>
          <MemoryRouter initialEntries={[path]}>
            <App />
          </MemoryRouter>
        </AccountProvider>
      </AuthProvider>
    </ThemeProvider>,
  );
}

describe('routing', () => {
  test('home renders the hero and the account cluster', async () => {
    renderAt('/');
    const heading = await screen.findByRole('heading', { level: 1 });
    expect(heading.textContent).toMatch(/prompts that/i);
    expect(screen.getAllByRole('link', { name: /account/i }).length).toBeGreaterThan(0);
    // The balance pill exists even while signed out (shows a dash).
    expect(screen.getByLabelText(/secoin balance/i)).toBeTruthy();
  });

  test('catalog renders filters and an empty state', async () => {
    renderAt('/catalog');
    const heading = await screen.findByRole('heading', { level: 1 });
    expect(heading.textContent).toMatch(/prompt packs/i);
    expect(screen.getByRole('button', { name: /copywriting/i })).toBeTruthy();
    expect(await screen.findByText(/no products match/i)).toBeTruthy();
  });

  test('unknown routes fall back to the 404 page', async () => {
    renderAt('/does-not-exist');
    const heading = await screen.findByRole('heading', { level: 1 });
    expect(heading.textContent).toMatch(/nothing at this address/i);
  });

  test('sign-in renders without a session', async () => {
    renderAt('/sign-in');
    const heading = await screen.findByRole('heading', { level: 1 });
    expect(heading.textContent).toMatch(/welcome back/i);
    expect(screen.getByLabelText(/email/i)).toBeTruthy();
  });

  test('support page renders policy copy', async () => {
    renderAt('/support');
    const heading = await screen.findByRole('heading', { level: 1 });
    expect(heading.textContent).toMatch(/we answer/i);
  });
});
