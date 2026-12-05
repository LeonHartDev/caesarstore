// Supabase Auth rate limiting + audit hook.
//
// Configure in Supabase (Authentication → Hooks → Before User Created / Send Email):
//   URL: https://<project>.supabase.co/functions/v1/auth-hook
//   secret: AUTH_HOOK_SECRET
//
// Events handled:
//   before_user_created → rate limit sign-ups by hashed IP (5/hour)
//   send_email          → rate limit verification/reset emails (5/hour, 60 s gap) and
//                          audit the request without leaking whether the address exists

import { serviceClient } from '../_shared/http.ts';

const enc = new TextEncoder();

function reply(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });
}

async function sha256Hex(value) {
  const digest = await crypto.subtle.digest('SHA-256', enc.encode(value));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function verify(payload, signature, secret) {
  if (!signature) return false;
  const parts = Object.fromEntries(signature.split(',').map((kv) => kv.split('=')));
  const timestamp = parts.t;
  const expected = parts.v1;
  if (!timestamp || !expected) return false;
  // 5 minute replay window
  if (Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) return false;
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(`${timestamp}.${payload}`));
  const computed = [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
  if (computed.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < computed.length; i++) diff |= computed.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return reply({ error: 'method_not_allowed' }, 405);
  const secret = Deno.env.get('AUTH_HOOK_SECRET');
  if (!secret) return reply({ error: 'not_configured' }, 503);

  const raw = await req.text();
  if (!(await verify(raw, req.headers.get('webhook-signature') ?? '', secret))) {
    return reply({ error: 'bad_signature' }, 401);
  }

  let event;
  try {
    event = JSON.parse(raw);
  } catch {
    return reply({ error: 'invalid_json' }, 400);
  }

  const supabase = serviceClient();
  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim();
  const ipHash = `ip_${(await sha256Hex(ip)).slice(0, 16)}`;
  const action = String(event?.event?.action ?? event?.action ?? '');

  if (action === 'before_user_created') {
    const { data: allowed } = await supabase.rpc('rate_limit_hit', {
      p_actor: ipHash,
      p_action: 'signup',
      p_limit: 5,
      p_window: '1 hour',
      p_min_gap: '30 seconds',
    });
    if (allowed !== true) {
      return reply({ error: { http_code: 429, message: 'Too many sign-up attempts. Try again later.' } }, 429);
    }
    await supabase.from('security_log').insert({ action: 'auth.signup', ip_hash: ipHash });
    return reply({});
  }

  if (action === 'send_email') {
    const emailHash = await sha256Hex(String(event?.user?.email ?? '').toLowerCase());
    const { data: allowed } = await supabase.rpc('rate_limit_hit', {
      p_actor: emailHash,
      p_action: 'auth_email',
      p_limit: 5,
      p_window: '1 hour',
      p_min_gap: '60 seconds',
    });
    if (allowed !== true) {
      return reply({ error: { http_code: 429, message: 'Please wait before requesting another email.' } }, 429);
    }
    await supabase.from('security_log').insert({
      user_id: event?.user?.id ?? null,
      action: 'auth.email_request',
      ip_hash: ipHash,
      detail: { hash: emailHash.slice(0, 16) },
    });
    return reply({});
  }

  return reply({});
});
