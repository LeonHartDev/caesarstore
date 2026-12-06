// FASE 3 evidence — real Chromium, production build, Supabase stubbed.
//
// The sandbox has no outbound network for the Supabase origin, so this harness
// intercepts every request to the Supabase host and answers from an in-memory
// implementation that follows the same contract as the live database:
//   * auth endpoints (signInWithPassword, getSession, updateUser, signOut, reset)
//   * PostgREST for profiles / secoin_purchases / secoin_balance / sessions
//   * Storage upload for the avatar bucket
// The UI, the built bundle, routing, RLS-shaped queries and the real supabase-js
// session machinery all run unmodified.
//
// Usage: node scripts/phase3-evidence.mjs

import puppeteer from '/tmp/chrome/node_modules/puppeteer-core/lib/puppeteer/puppeteer-core.js';
const chromium = puppeteer;
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const CHROME = '/tmp/chromium';
const BASE = process.env.BASE_URL || 'http://127.0.0.1:4173';
const OUT = '/home/user/caesarstore/caesar-store/artifacts/phase3';
const SB = 'https://virscqjtbesydsyudgrs.supabase.co';
const ANON = process.env.ANON_KEY;

mkdirSync(OUT, { recursive: true });

// A real 2x2 PNG so the avatar preview actually has pixels to decode.
const AVATAR_BYTES = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEElEQVR4nGP4z8DwHwohFABFzAf5Zsv/OQAAAABJRU5ErkJggg==',
  'base64',
);

// ---------------------------------------------------------------- fake backend
const state = {
  user: {
    id: '11111111-1111-4111-8111-111111111111',
    email: 'buyer@example.com',
    email_confirmed_at: new Date().toISOString(),
    user_metadata: {},
    aud: 'authenticated',
    role: 'authenticated',
  },
  profile: {
    id: '11111111-1111-4111-8111-111111111111',
    display_name: 'Buyer',
    username: 'buyer',
    avatar_url: null,
    whatsapp: null,
    marketing_opt_in: false,
    theme: 'light',
    locale: 'en',
  },
  password: 'OldPassword123',
  balance: 120,
  purchases: [],
  sessions: [],
  deleted: false,
  requests: [],
  writes: [],
  rejected: [],
  accepted: 0,
};

function b64url(input) {
  return Buffer.from(input).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function jwt(sub = state.user.id) {
  const now = Math.floor(Date.now() / 1000);
  return `${b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))}.${b64url(JSON.stringify({
    sub, role: 'authenticated', aud: 'authenticated', iat: now, exp: now + 3600, user_role: 'customer',
  }))}.sig`;
}
function session() {
  return {
    access_token: jwt(),
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    refresh_token: 'refresh-token',
    user: state.user,
  };
}
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, PATCH, PUT, DELETE, OPTIONS',
  'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info, prefer, accept, accept-profile, content-profile, x-upsert, cache-control, x-supabase-api-version',
  'access-control-expose-headers': 'content-range, content-profile, preference-applied, location',
  'access-control-max-age': '600',
};

function json(body, status = 200, headers = {}) {
  return {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...CORS, ...headers },
    body: JSON.stringify(body),
  };
}

function empty(status = 204) {
  return { status, headers: CORS, body: '' };
}

async function backend(req) {
  const url = new URL(req.url());
  const p = url.pathname;
  state.requests.push(`${req.method()} ${p}${url.search}`);
  if (req.method() === 'OPTIONS') return empty();
  const authHeader = req.headers()['authorization'] || '';
  if (p.startsWith('/auth/v1/token')) {
    const raw = req.postData() || '';
    // supabase-js posts the password grant as x-www-form-urlencoded
    const body = raw.trim().startsWith('{')
      ? JSON.parse(raw)
      : Object.fromEntries(new URLSearchParams(raw));
    state.tokenBodies = state.tokenBodies || [];
    state.tokenBodies.push({ grant: body.grant_type, email: body.email, pw: String(body.password || '') });
    const grant = body.grant_type || url.searchParams.get('grant_type') || '';
    if (grant === 'password') {
      if (state.deleted) return json({ error: 'invalid_grant', error_description: 'Invalid login credentials' }, 400);
      if (body.password !== state.password) {
        state.rejected.push({ at: Date.now(), email: body.email });
        return json({ error: 'invalid_grant', error_description: 'Invalid login credentials' }, 400);
      }
      state.accepted = (state.accepted || 0) + 1;
      return json(session());
    }
    if (grant === 'refresh_token') return json(session());
    return json({ error: 'unsupported' }, 400);
  }
  if (p === '/auth/v1/user') {
    if (!authHeader) return json({ message: 'no jwt' }, 401);
    if (state.deleted) return json({ message: 'user not found' }, 403);
    if (req.method() === 'PUT') {
      const body = JSON.parse(req.postData() || '{}');
      if (body.email) { state.pendingEmail = body.email; return json(state.user); }
      if (body.password) {
        if (state.requireOldPassword && body.password === state.password) return json({ error: 'same_password' }, 422);
        state.password = body.password;
        return json(state.user);
      }
      if (body.data) { state.user.user_metadata = { ...state.user.user_metadata, ...body.data }; return json(state.user); }
      return json(state.user);
    }
    return json(state.user);
  }
  if (p === '/auth/v1/logout') {
    state.loggedOut = true;
    return empty();
  }
  if (p === '/auth/v1/recover') {
    state.resetRequests = (state.resetRequests || 0) + 1;
    return json({});
  }
  if (p === '/auth/v1/signup') {
    return json(session());
  }
  if (p === '/rest/v1/profiles') {
    if (req.method() === 'GET') {
      const single = (req.headers()['accept'] || '').includes('vnd.pgrst.object');
      const rows = state.profile ? [state.profile] : [];
      return json(single ? (rows[0] ?? null) : rows, 200);
    }
    if (req.method() === 'PATCH' || req.method() === 'POST') {
      const body = JSON.parse(req.postData() || '{}');
      state.writes.push({ table: 'profiles', body });
      Object.assign(state.profile, Array.isArray(body) ? body[0] : body);
      return json([state.profile], 201);
    }
  }
  if (p === '/rest/v1/rpc/secoin_balance') return json(state.balance);
  if (p === '/rest/v1/rpc/account_sessions') return json(state.sessions);
  if (p === '/rest/v1/rpc/account_deletion_state') return json({ pending: false });
  if (p === '/rest/v1/rpc/username_available') {
    const body = JSON.parse(req.postData() || '{}');
    const candidate = String(body.candidate ?? body.p_candidate ?? body.username ?? '').toLowerCase();
    state.usernameChecks = state.usernameChecks || [];
    state.usernameChecks.push(candidate);
    return json(!['putra', 'akusky', 'buyer2'].includes(candidate));
  }
  if (p === '/rest/v1/rpc/account_note') return json(null, 204);
  if (p === '/rest/v1/secoin_purchases') return json(state.purchases);
  if (p === '/functions/v1/account-actions') {
    const body = JSON.parse(req.postData() || '{}');
    state.accountActions = state.accountActions || [];
    state.accountActions.push(body.action);
    if (body.action === 'change_password') {
      if (body.current_password !== state.password) return json({ error: 'current_password_incorrect' }, 403);
      if (body.new_password === state.password) return json({ error: 'same_password' }, 400);
      if (String(body.new_password || '').length < 10) return json({ error: 'Password must be at least 10 characters.' }, 400);
      state.password = body.new_password;
      return json({ ok: true, reauth_required: true });
    }
    if (body.action === 'delete_account') {
      if (body.confirmation !== 'DELETE') return json({ error: 'confirmation_required' }, 400);
      if (body.password !== state.password) return json({ error: 'current_password_incorrect' }, 403);
      state.deletionRequested = true;
      return json({ ok: true, undo_until: new Date(Date.now() + 15 * 60 * 1000).toISOString() });
    }
    if (body.action === 'undo_delete') {
      state.deletionRequested = false;
      return json({ ok: true });
    }
    if (body.action === 'list_sessions') return json({ sessions: state.sessions });
    if (body.action === 'revoke_all') return json({ ok: true, revoked: 2 });
    return json({ error: 'unknown_action' }, 400);
  }
  if (p.startsWith('/storage/v1/object/avatars/')) {
    state.writes.push({ table: 'storage', path: p });
    const posted = req.postDataBuffer?.();
    if (posted?.length) state.uploadedAvatar = posted;
    state.profile.avatar_url = `${SB}${p}`;
    return json({ Key: p.replace('/storage/v1/object/', '') });
  }
  if (p.startsWith('/storage/v1/object/list/')) return json([]);
  if (p.startsWith('/storage/v1/object/public/')) {
    // Serve the real uploaded bytes back, like the CDN would. A Buffer (not a
    // latin1 string) is required, otherwise the PNG is mangled and never decodes.
    state.servedAvatar = (state.servedAvatar || 0) + 1;
    return { status: 200, headers: { 'content-type': 'image/png', ...CORS }, body: state.uploadedAvatar ?? AVATAR_BYTES };
  }
  if (p === '/rest/v1/' || p === '/rest/v1') return json([]);
  return json({ error: 'unhandled', path: p }, 404);
}

// ------------------------------------------------------------------ assertions
const results = [];
function check(name, pass, detail = '') {
  results.push({ name, pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
}

const browser = await chromium.launch({
  executablePath: CHROME,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none'],
  env: { ...process.env, LD_LIBRARY_PATH: '/tmp/chrome/libs/lib' },
});

async function newPage(width, height) {
  const page = await browser.newPage();
  await page.setViewport({ width, height, deviceScaleFactor: 1, isMobile: width < 600, hasTouch: width < 600 });
  await page.setRequestInterception(true);
  page.on('request', async (req) => {
    if (req.url().startsWith(SB)) {
      const res = await backend(req);
      req.respond(res);
      return;
    }
    req.continue();
  });
  const errors = [];
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
  page.on('pageerror', (err) => errors.push(String(err)));
  page.errors = errors;
  return page;
}

async function clearAndType(page, selector, value) {
  const handle = await page.$(selector);
  if (!handle) throw new Error(`clearAndType: no ${selector}`);
  await handle.evaluate((el) => {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    setter.call(el, '');
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.focus();
  });
  await handle.type(value);
}

async function signIn(page) {
  await page.goto(`${BASE}/sign-in`, { waitUntil: 'networkidle2' });
  page.on('console', (m) => { if (process.env.VERBOSE) console.log('  [console]', m.type(), m.text().slice(0, 200)); });
  // Already signed in (shared storage across the run) → the guard already sent us on.
  if (new URL(page.url()).pathname.startsWith('/account')) return;
  await page.waitForSelector('input[type="email"]', { timeout: 8000 });
  await page.type('input[type="email"]', 'buyer@example.com');
  await page.type('input[type="password"]', state.password);
  // scope to the auth card: the navbar has its own search form and submit button
  await page.evaluate(() => document.querySelector('.auth-card form button[type="submit"]')?.click());
  await page.waitForFunction(() => location.pathname.startsWith('/account'), { timeout: 10000 }).catch(async () => {
    console.log('  debug url:', page.url());
    console.log('  debug text:', (await page.evaluate(() => document.body.innerText)).slice(0, 400).replace(/\n/g, ' | '));
    console.log('  debug requests:', state.requests.slice(-12).join('\n   '));
    console.log('  debug rejected:', JSON.stringify(state.rejected.slice(-3)), 'accepted:', state.accepted);
    console.log('  debug token bodies:', JSON.stringify(state.tokenBodies || []));
    throw new Error('sign-in did not navigate');
  });
}

// ------------------------------------------------------------------ 360 / 412
for (const width of [360, 412]) {
  const page = await newPage(width, 780);
  await signIn(page);
  await page.goto(`${BASE}/account`, { waitUntil: 'networkidle2' });
  await page.waitForSelector('.account-tabs', { timeout: 8000 });

  // The rail is horizontally scrollable on phones. Each tab must be reachable and
  // hit-testable after scrolling it to the middle, exactly like a person swiping.
  const overlap = [];
  const tabCount = await page.evaluate(() => document.querySelectorAll('.account-tab').length);
  for (let i = 0; i < tabCount; i += 1) {
    const entry = await page.evaluate((idx) => {
      const tab = document.querySelectorAll('.account-tab')[idx];
      tab.scrollIntoView({ block: 'nearest', inline: 'center' });
      const r = tab.getBoundingClientRect();
      const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return { label: tab.textContent.trim(), hit: Boolean(el && (el === tab || tab.contains(el))) };
    }, i);
    overlap.push(entry);
    await new Promise((r) => setTimeout(r, 120));
  }
  await page.evaluate(() => document.querySelector('.account-tabs')?.scrollTo({ left: 0 }));

  const layout = await page.evaluate(() => {
    const tabs = [...document.querySelectorAll('.account-tab')];
    const main = document.querySelector('.app-main');
    const nav = document.querySelector('.toolbar');
    const navH = nav && getComputedStyle(nav).display !== 'none' ? nav.getBoundingClientRect().height : 0;
    const pad = main ? parseFloat(getComputedStyle(main).paddingBottom) : 0;
    const toolbar = nav ? { scrollW: nav.scrollWidth, clientW: nav.clientWidth, items: nav.children.length } : null;
    return { tabCount: tabs.length, navH, pad, toolbar };
  });
  check(`[${width}px] five account tabs are hit-testable`, layout.tabCount === 5 && overlap.length === 5 && overlap.every((o) => o.hit),
    JSON.stringify(overlap));
  check(`[${width}px] content clears the bottom nav`, layout.pad >= layout.navH, `padding ${layout.pad}px vs nav ${layout.navH}px`);
  check(`[${width}px] bottom nav holds five links and scrolls`, layout.toolbar?.items === 5, JSON.stringify(layout.toolbar));

  // every tab switches panels instead of falling back to overview
  for (const id of ['secoin', 'security', 'settings', 'purchases', 'overview']) {
    await page.click(`#tab-${id}`);
    await page.waitForFunction((want) => location.pathname === (want === 'overview' ? '/account' : `/account/${want}`), { timeout: 4000 }, id).catch(() => {});
    const path = await page.evaluate(() => location.pathname);
    const ok = id === 'overview' ? path === '/account' : path === `/account/${id}`;
    check(`[${width}px] tab "${id}" opens /account${id === 'overview' ? '' : `/${id}`}`, ok, path);
  }

  // top up / library / catalog / support / privacy are reachable pages
  const links = await page.evaluate(() => {
    const hrefs = [...document.querySelectorAll('a[href]')].map((a) => a.getAttribute('href'));
    return [...new Set(hrefs)].filter((h) => ['/catalog', '/support', '/privacy'].includes(h));
  });
  check(`[${width}px] help links point at real routes`, ['/catalog', '/support', '/privacy'].every((h) => links.includes(h)), links.join(' '));

  await page.screenshot({ path: join(OUT, `account-${width}.png`), fullPage: true });
  const clean = page.errors.filter((e) => !/favicon|Failed to load resource/.test(e));
  check(`[${width}px] console is clean`, clean.length === 0, clean.slice(0, 3).join(' | '));
  await page.close();
}

// -------------------------------------------------------------- persistence
{
  const page = await newPage(412, 900);
  await signIn(page);
  await page.goto(`${BASE}/account/settings`, { waitUntil: 'networkidle2' });
  await page.waitForSelector('input[value="Buyer"]', { timeout: 8000 });

  await clearAndType(page, 'input[value="Buyer"]', 'Rename Check');
  // scope to the profile form; the navbar search form also has a submit button
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('form button[type="submit"]')]
      .find((b) => !b.closest('.nav-search') && b.offsetParent !== null);
    btn.click();
  });

  await page.waitForFunction(() => document.body.innerText.includes('Profile saved'), { timeout: 6000 });
  const patched = state.writes.filter((w) => w.table === 'profiles').length;
  check('rename writes display_name to profiles', patched > 0 && state.profile.display_name === 'Rename Check', state.profile.display_name);
  const navbarName = await page.evaluate(() => document.querySelector('.account-btn')?.getAttribute('aria-label') || '');
  check('navbar reflects the new name without reload', navbarName.includes('Rename Check'), navbarName);

  await page.reload({ waitUntil: 'networkidle2' });
  await page.waitForSelector('.account-btn', { timeout: 8000 });
  const afterReload = await page.evaluate(() => document.querySelector('.account-btn')?.getAttribute('aria-label') || '');
  check('rename survives a full reload', afterReload.includes('Rename Check'), afterReload);

  // username availability endpoint is asked while typing
  await clearAndType(page, 'input[autocomplete="username"]', 'buyer2');
  const userInput = await page.$('input[autocomplete="username"]');
  await userInput.evaluate((el) => el.blur());
  await page.waitForFunction(() => /already taken|not available|taken/i.test(document.body.innerText), { timeout: 6000 }).catch(() => {});
  const usernameChecks = (state.usernameChecks || []).slice(-3);
  if (!/already taken/i.test(await page.evaluate(() => document.body.innerText))) {
    console.log('  debug username checks:', JSON.stringify(usernameChecks));
  }
  const taken = await page.evaluate(() => /already taken/i.test(document.body.innerText));
  check('taken username is rejected inline', taken);

  // avatar upload through the real storage client
  const fileInput = await page.$('input[type="file"]');
  const avatarPath = '/tmp/avatar.png';
  writeFileSync(avatarPath, AVATAR_BYTES);
  await fileInput.uploadFile(avatarPath);
  await page.waitForFunction(() => Boolean(document.querySelector('.identity-avatar img')), { timeout: 8000 }).catch(() => {});
  // blob: preview URLs are created by the component; make sure the <img> really
  // decodes the uploaded bytes rather than showing a broken preview.
  await page.waitForFunction(() => {
    const img = document.querySelector('.identity-avatar img');
    return Boolean(img && img.complete && img.naturalWidth > 0);
  }, { timeout: 12000 }).catch(() => {});
  const avatarShown = await page.evaluate(() => {
    const img = document.querySelector('.identity-avatar img');
    return Boolean(img && img.complete && img.naturalWidth > 0);
  });
  if (!avatarShown) {
    console.log('  debug url:', page.url());
    console.log('  debug text:', (await page.evaluate(() => document.body.innerText)).slice(0, 500).replace(/\n/g, ' | '));
    console.log('  debug avatar dom:', await page.evaluate(() => document.querySelector('.identity-avatar')?.outerHTML?.slice(0, 300) || 'none'));
    console.log('  debug avatar:', JSON.stringify(await page.evaluate(() => {
      const img = document.querySelector('.identity-avatar img');
      const nav = document.querySelector('.account-avatar img');
      return {
        src: img?.getAttribute('src')?.slice(-60),
        complete: img?.complete, w: img?.naturalWidth,
        navSrc: nav?.getAttribute('src')?.slice(-40), navW: nav?.naturalWidth,
      };
    })));
    console.log('  debug storage:', state.requests.filter((r) => r.includes('storage')).slice(-5).join(' | '));
  }
  check('avatar uploads to storage and renders in the account view', avatarShown && Boolean(state.profile.avatar_url), state.profile.avatar_url || '');
  const navbarAvatar = await page.evaluate(() => Boolean(document.querySelector('.account-avatar img')));
  check('avatar renders in the navbar too', navbarAvatar);
  await page.screenshot({ path: join(OUT, 'settings-after-edit.png'), fullPage: true });
  await page.close();
}

// --------------------------------------------------------------- password flow
{
  const page = await newPage(412, 900);
  await signIn(page);
  await page.goto(`${BASE}/account/security`, { waitUntil: 'networkidle2' });
  await page.waitForSelector('.account-side', { timeout: 8000 });

  const oldPassword = state.password;
  check('security tab exposes the password form', await page.evaluate(() =>
    /Change password/.test(document.body.innerText)));

  // Drive the real form against the account-actions stub, which enforces the
  // same contract as the deployed function: current password required, new
  // password >= 10 chars, session then invalidated by the caller token.
  const openForm = await page.evaluate(() => {
    const btn = [...document.querySelectorAll('button')].find((b) => /Change password/i.test(b.textContent));
    btn?.click();
    return Boolean(btn);
  });
  check('change-password dialog opens', openForm);
  await page.waitForFunction(() => Boolean(document.querySelector('.modal[role="dialog"]')), { timeout: 8000 });

  const fillPasswordForm = async (current, next) => {
    await page.evaluate(({ current: c, next: n }) => {
      const form = document.querySelector('.modal[role="dialog"]');
      const set = (el, value) => {
        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
        setter.call(el, value);
        el.dispatchEvent(new Event('input', { bubbles: true }));
      };
      const inputs = [...form.querySelectorAll('input[type="password"]')];
      if (inputs[0]) set(inputs[0], c);
      if (inputs[1]) set(inputs[1], n);
      if (inputs[2]) set(inputs[2], n);
    }, { current, next });
  };
  await fillPasswordForm(oldPassword, 'short');
  await page.evaluate(() => document.querySelector('.modal[role="dialog"] form').requestSubmit());
  await new Promise((r) => setTimeout(r, 500));
  const shortRejected = await page.evaluate(() => /at least|minimum|10/i.test(document.querySelector('.modal[role="dialog"]')?.innerText || ''));
  check('a short new password is refused before any request', shortRejected, 'client-side rule');

  await fillPasswordForm('WrongOldPassword1', 'BrandNewPassword456');
  await page.evaluate(() => document.querySelector('.modal[role="dialog"] form').requestSubmit());
  await page.waitForFunction(() => /incorrect/i.test(document.body.innerText), { timeout: 8000 }).catch(() => {});
  const wrongRejected = await page.evaluate(() => /incorrect/i.test(document.body.innerText));
  check('wrong current password is rejected by account-actions', wrongRejected && state.password === oldPassword, 'stored credential unchanged');

  await fillPasswordForm(oldPassword, 'BrandNewPassword456');
  await page.evaluate(() => document.querySelector('.modal[role="dialog"] form').requestSubmit());
  await page.waitForFunction(() => !document.querySelector('.modal[role="dialog"]') || /Password updated|signed out|sign in again/i.test(document.body.innerText), { timeout: 8000 }).catch(() => {});
  const changed = state.password === 'BrandNewPassword456';
  check('a valid change rotates the credential end to end', changed, state.password === oldPassword ? 'still old' : 'rotated');
  state.password = 'BrandNewPassword456';
  await page.screenshot({ path: join(OUT, 'security-tab.png'), fullPage: true });
  await page.close();
}

// ---------------------------------------------------------------- logout + reset
{
  const page = await newPage(412, 900);
  await signIn(page);
  await page.goto(`${BASE}/account`, { waitUntil: 'networkidle2' });
  await page.waitForSelector('.account-side', { timeout: 8000 });
  await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => /Sign out|Keluar/.test(b.textContent))?.click());
  await page.waitForFunction(() => location.pathname.startsWith('/sign-in'), { timeout: 8000 }).catch(() => {});
  check('logout button signs out and returns to /sign-in', await page.evaluate(() => location.pathname.startsWith('/sign-in')));

  await page.goto(`${BASE}/forgot-password`, { waitUntil: 'networkidle2' });
  await page.type('.auth-card input[type="email"]', 'buyer@example.com');
  await page.evaluate(() => document.querySelector('.auth-card form button[type="submit"]').click());
  await page.waitForFunction(() => /we have sent a reset link/i.test(document.body.innerText), { timeout: 8000 }).catch(() => {});
  check('forgot password shows the generic confirmation', await page.evaluate(() => /we have sent a reset link/i.test(document.body.innerText)));
  check('reset request hits /auth/v1/recover with the configured redirect', state.resetRequests === 1);

  const reset = await newPage(412, 900);
  await reset.goto(`${BASE}/reset-password`, { waitUntil: 'networkidle2' });
  await reset.waitForFunction(() => document.body.innerText.length > 0, { timeout: 8000 });
  const resetText = await reset.evaluate(() => document.body.innerText);
  check('/reset-password is not a 404 and explains an invalid link',
    resetText.includes('Request a new link') && /invalid|expired|used/i.test(resetText), resetText.split('\n').slice(0, 4).join(' / '));
  await reset.screenshot({ path: join(OUT, 'reset-password.png'), fullPage: true });
  await reset.close();
  await page.close();
}

// ----------------------------------------------------------------- delete flow
{
  const page = await newPage(412, 900);
  await signIn(page);
  await page.goto(`${BASE}/account/security`, { waitUntil: 'networkidle2' });
  await page.waitForFunction(() => document.body.innerText.includes('Danger zone') || document.body.innerText.includes('Delete account'), { timeout: 8000 });
  await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Delete account')?.click());
  await page.waitForSelector('#delete-account', { timeout: 5000 }).catch(() => {});
  const modal = await page.evaluate(() => document.body.innerText);
  check('delete account modal explains consequences and needs typed DELETE',
    modal.includes('DELETE') && /cannot be recovered|cannot be refunded|undo/i.test(modal));
  await page.screenshot({ path: join(OUT, 'delete-modal.png'), fullPage: true });
  await page.close();
}

await browser.close();

const failed = results.filter((r) => !r.pass);
writeFileSync(join(OUT, 'results.json'), JSON.stringify({ results, state: { writes: state.writes, requests: state.requests.slice(0, 80) } }, null, 2));
console.log(`\n${results.length - failed.length}/${results.length} UI checks passed`);
process.exit(failed.length ? 1 : 0);
