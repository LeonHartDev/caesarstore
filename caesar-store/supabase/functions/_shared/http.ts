// Shared server utilities for Caêsâr Edge Functions (Deno runtime on Supabase).
// Nothing in this folder is ever bundled into the browser.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';

export const OWN_SITE_HEADERS = [
  'strict-transport-security: max-age=63072000; includeSubDomains; preload',
  'x-content-type-options: nosniff',
  'referrer-policy: strict-origin-when-cross-origin',
  'cache-control: no-store',
].join('\r\n');

export function env(name) {
  const v = Deno.env.get(name);
  if (!v) throw new Error(`missing_env_${name}`);
  return v;
}

export function optionalEnv(name) {
  return Deno.env.get(name) ?? '';
}

export function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

// CORS: only the store's own origins may call these endpoints from a browser.
const ALLOWED = [
  optionalEnv('SITE_URL'),
  optionalEnv('SITE_URL_EXTRA'),
  'https://caesarstore.dexxdev.my.id',
  'https://caesar-store.vercel.app',
  'https://caesar-store-rust.vercel.app',
  'https://raaxvikalznw.vercel.app',
  'http://localhost:5173',
  'http://localhost:4173',
].filter(Boolean);

export function corsHeaders(origin) {
  if (!origin || !ALLOWED.includes(origin)) return {};
  return {
    'access-control-allow-origin': origin,
    'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type',
    'access-control-allow-methods': 'POST, OPTIONS',
    'access-control-max-age': '600',
    vary: 'Origin',
  };
}

export function cors(origin) {
  const base = { 'cache-control': 'no-store' };
  if (origin && !ALLOWED.includes(origin)) {
    return { error: json({ error: 'origin_not_allowed' }, 403), headers: base };
  }
  return { error: null, headers: { ...base, ...corsHeaders(origin) } };
}

export function serviceClient() {
  return createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { 'x-client-info': 'caesar-edge' } },
  });
}

export function userClient(authHeader) {
  return createClient(env('SUPABASE_ANON_KEY'), env('SUPABASE_ANON_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      headers: {
        Authorization: authHeader ?? '',
        'x-client-info': 'caesar-edge',
      },
    },
  });
}

// Resolves the caller from the JWT. Never trusts user ids sent in the body.
export async function requireUser(supabase, authHeader) {
  if (!authHeader?.startsWith('Bearer ')) {
    return { user: null, error: 'missing_authorization' };
  }
  const token = authHeader.slice(7);
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data?.user) return { user: null, error: 'invalid_token' };
  return { user: data.user, error: null };
}

export function identityHash(req) {
  const raw = (req.headers.get('x-forwarded-for') ?? '0.0.0.0').split(',')[0].trim();
  // Hash so raw IPs never land in the database.
  let h = 0x811c9dc5;
  for (let i = 0; i < raw.length; i++) {
    h ^= raw.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `ip_${h.toString(16).padStart(8, '0')}`;
}

// Exponential-offset limiter, expressed as SQLSTATE 42900 from the database.
export async function hitRateLimit(supabase, actor, action, limit, windowSql, gapSql = 'null') {
  const { data, error } = await supabase.rpc('rate_limit_hit', {
    p_actor: actor,
    p_action: action,
    p_limit: limit,
    p_window: windowSql,
    p_min_gap: gapSql,
  });
  if (error) throw error;
  return data === true;
}

export function bearer(req) {
  return req.headers.get('authorization') ?? '';
}

export function methodGuard(req) {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204 });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  return null;
}
