// Captcha verification + email + auth helper endpoints.
//
// POST /captcha-verify
//   body: { token: string, action: 'signup'|'login'|'reset'|'topup'|'checkout'|'review'|'resend' }
//   -> { proof: uuid, expires_in: 600 }
//
// The provider token is verified against Cloudflare Turnstile (or hCaptcha) using a
// secret that only exists in the server environment. Client-side checks do not count.
// A single-use proof row is issued on success; the money/auth RPCs require it.
//
// POST /captcha-verify  action=login-failed  only for unauthenticated rate limiting is
// handled here too: { action: 'login', email: string } to throttle repeated failures.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import {
  cors, env, identityHash, json, methodGuard, optionalEnv, serviceClient,
} from '../_shared/http.ts';

const TURNSTILE_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const HCAPTCHA_URL = 'https://hcaptcha.com/siteverify';
const ACTIONS = new Set(['signup', 'login', 'reset', 'topup', 'checkout', 'review', 'resend', 'delete']);

async function verifyTurnstile(token, ip) {
  const body = new FormData();
  body.append('secret', env('TURNSTILE_SECRET_KEY'));
  body.append('response', token);
  if (ip) body.append('remoteip', ip);
  const res = await fetch(TURNSTILE_URL, { method: 'POST', body });
  const data = await res.json().catch(() => ({}));
  return data?.success === true;
}

async function verifyHcaptcha(token, ip) {
  const body = new URLSearchParams();
  body.set('secret', env('HCAPTCHA_SECRET_KEY'));
  body.set('response', token);
  if (ip) body.set('remoteip', ip);
  const res = await fetch(HCAPTCHA_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body,
  });
  const data = await res.json().catch(() => ({}));
  return data?.success === true;
}

async function verifyProvider(token, ip) {
  const provider = (optionalEnv('CAPTCHA_PROVIDER') || 'turnstile').toLowerCase();
  if (provider === 'hcaptcha' && optionalEnv('HCAPTCHA_SECRET_KEY')) return verifyHcaptcha(token, ip);
  if (optionalEnv('TURNSTILE_SECRET_KEY')) return verifyTurnstile(token, ip);
  // Never accept captcha-free traffic in production.
  if ((optionalEnv('ALLOW_CAPTCHA_BYPASS') || '') === 'true') {
    console.warn('captcha bypass enabled — development only');
    return token === 'dev-bypass';
  }
  throw new Error('captcha_not_configured');
}

Deno.serve(async (req) => {
  const origin = req.headers.get('origin');
  const { error: corsError, headers } = cors(origin);
  if (corsError) return corsError;

  const guarded = methodGuard(req);
  if (guarded) {
    Object.entries(headers).forEach(([k, v]) => guarded.headers.set(k, v));
    return guarded;
  }

  let payload;
  try {
    payload = await req.json();
  } catch {
    return json({ error: 'invalid_json' }, 400);
  }

  const action = String(payload?.action ?? '');
  const token = String(payload?.token ?? '');
  if (!ACTIONS.has(action) || token.length < 10 || token.length > 4096) {
    return json({ error: 'invalid_request' }, 400);
  }

  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim();
  const ipHash = identityHash(req);
  const supabase = serviceClient();

  // Coarse per-IP throttle to keep the provider quota safe.
  const { data: allowed, error: limitError } = await supabase.rpc('rate_limit_hit', {
    p_actor: ipHash,
    p_action: `captcha:${action}`,
    p_limit: 40,
    p_window: '10 minutes',
    p_min_gap: '1 second',
  });
  if (limitError) return json({ error: 'server_error' }, 500);
  if (allowed !== true) return json({ error: 'rate_limited' }, 429);

  let ok = false;
  try {
    ok = await verifyProvider(token, ip);
  } catch (err) {
    console.error('captcha provider error', err instanceof Error ? err.message : err);
    return json({ error: 'captcha_unavailable' }, 503);
  }
  if (!ok) return json({ error: 'captcha_failed' }, 403);

  // Bind the proof to the caller when a session exists (top-up / checkout / review).
  let userId = null;
  const auth = req.headers.get('authorization') ?? '';
  if (auth.startsWith('Bearer ')) {
    const userClient = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), {
      global: { headers: { Authorization: auth } },
      auth: { persistSession: false },
    });
    const { data } = await userClient.auth.getUser(auth.slice(7));
    userId = data?.user?.id ?? null;
  }

  if (['topup', 'checkout', 'review'].includes(action) && !userId) {
    return json({ error: 'authentication_required' }, 401);
  }

  const { data: proof, error: insertError } = await supabase
    .from('captcha_uses')
    .insert({ user_id: userId, action, ip_hash: ipHash })
    .select('id, expires_at')
    .single();
  if (insertError) return json({ error: 'server_error' }, 500);

  await supabase.from('security_log').insert({
    user_id: userId,
    action: `captcha.${action}`,
    ip_hash: ipHash,
    user_agent: (req.headers.get('user-agent') ?? '').slice(0, 300),
  });

  return json({ proof: proof.id, expires_at: proof.expires_at }, 200);
});
