import { supabase } from './supabase.js';

// Cloudflare Turnstile site key is public by design; the secret only lives in the
// captcha-verify Edge Function environment.
export const TURNSTILE_SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY || '';
export const CAPTCHA_ENABLED = Boolean(TURNSTILE_SITE_KEY);

const SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
const SCRIPT_ID = 'cf-turnstile-script';

let loader = null;

// Loads the Turnstile script once and resolves when window.turnstile is ready.
function loadTurnstile() {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (loader) return loader;
  loader = new Promise((resolve, reject) => {
    const finish = () => {
      if (window.turnstile) resolve(window.turnstile);
      else reject(new Error('Verification is still loading. Please try again.'));
    };
    let script = document.getElementById(SCRIPT_ID);
    if (!script) {
      script = document.createElement('script');
      script.id = SCRIPT_ID;
      script.src = SCRIPT_SRC;
      script.async = true;
      document.head.appendChild(script);
    }
    script.addEventListener('load', finish, { once: true });
    script.addEventListener('error', () => reject(new Error('Verification could not load. Check your connection.')), { once: true });
    // The API script may already be loaded but not yet merged into the window.
    const started = Date.now();
    const poll = setInterval(() => {
      if (window.turnstile) {
        clearInterval(poll);
        finish();
      } else if (Date.now() - started > 15000) {
        clearInterval(poll);
        reject(new Error('Verification is still loading. Please try again.'));
      }
    }, 150);
  });
  return loader;
}

// Renders an off-screen widget and resolves with its single-use token.
async function runWidget(action) {
  const turnstile = await loadTurnstile();
  return new Promise((resolve, reject) => {
    const container = document.createElement('div');
    container.style.position = 'fixed';
    container.style.left = '-9999px';
    document.body.appendChild(container);

    let widgetId = null;
    const done = (fn, value) => {
      clearTimeout(timer);
      try { if (widgetId !== null) turnstile.remove(widgetId); } catch { /* already gone */ }
      container.remove();
      fn(value);
    };
    const timer = setTimeout(() => done(reject, new Error('Verification timed out. Please retry.')), 60000);

    widgetId = turnstile.render(container, {
      sitekey: TURNSTILE_SITE_KEY,
      action,
      size: 'normal',
      callback: (token) => done(resolve, token),
      'expired-callback': () => done(reject, new Error('Verification expired. Please retry.')),
      'error-callback': () => done(reject, new Error('Verification failed. Please retry.')),
    });
  });
}

/**
 * Exchanges an already-rendered Turnstile token for a single-use server proof.
 * Used by forms that show the widget inline (sign-up, login, password reset).
 */
export async function verifyCaptchaToken(token, action, { allowEmpty = false } = {}) {
  if (!token && !allowEmpty) throw new Error('Complete the human verification first.');
  const { data: { session } } = await supabase.auth.getSession();
  const headers = { 'content-type': 'application/json' };
  if (session?.access_token) headers.Authorization = `Bearer ${session.access_token}`;

  const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/captcha-verify`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ action, token }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.proof) {
    if (data.error === 'rate_limited') throw new Error('Too many attempts. Try again in a minute.');
    if (data.error === 'captcha_required' || data.error === 'captcha_unavailable') {
      throw new Error('Human verification is not available right now. Please contact support.');
    }
    if (data.error === 'captcha_failed') throw new Error('Verification failed. Please retry.');
    throw new Error('Verification failed. Please retry.');
  }
  return data.proof;
}

/**
 * Runs the Turnstile challenge invisibly (off-screen widget) and returns a proof.
 * Money actions call this immediately before the RPC; without a proof the database
 * refuses to move SeCoin.
 *
 * When no site key is configured the widget cannot render, so this returns null
 * and the caller decides whether the action may proceed without a proof (it
 * still needs its own password check server-side).
 */
export async function getCaptchaProof(action) {
  // No site key = the widget cannot render. The server still refuses to move
  // money; destructive actions fall back to password + typed confirmation.
  if (!CAPTCHA_ENABLED) return null;
  const token = await runWidget(action);
  return verifyCaptchaToken(token, action);
}

export function resetTurnstile() {
  try {
    window.turnstile?.reset?.();
  } catch {
    /* widget not mounted */
  }
}
