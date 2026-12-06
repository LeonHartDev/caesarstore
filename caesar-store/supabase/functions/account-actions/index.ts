// Authenticated account operations that must not happen directly in the browser:
// password change (with current-password proof), the session registry, revoke-all,
// and account deletion (data minimisation, then auth user removal).
//
// POST /account-actions
//   { action: 'list_sessions' }
//   { action: 'change_password', current_password, new_password, captcha? }
//   { action: 'revoke_all' }
//   { action: 'delete_account', password, confirmation: 'DELETE', captcha }
//   { action: 'undo_delete' }             (cancels a queued deletion)
//
// The caller is always resolved from the JWT. A body-supplied user id is ignored.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import {
  bearer, cors, env, identityHash, json, methodGuard, requireUser,
} from '../_shared/http.ts';

type Payload = {
  action?: string;
  current_password?: string;
  new_password?: string;
  password?: string;
  confirmation?: string;
  captcha?: string;
  token?: string;
};

function passwordProblem(password: string) {
  if (typeof password !== 'string' || password.length < 10) return 'Password must be at least 10 characters.';
  if (password.length > 200) return 'Password is too long.';
  if (!/[a-z]/.test(password) || !/[A-Z]/.test(password)) return 'Use upper- and lower-case letters.';
  if (!/\d/.test(password) && !/[^A-Za-z0-9]/.test(password)) return 'Add a number or a symbol.';
  if (/^(.)\1+$/.test(password)) return 'Choose a less obvious password.';
  return null;
}

async function sha256Hex(value: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function checkPwned(password: string) {
  // Have-I-Been-Pwned k-anonymity: only the first 5 hash chars leave the server.
  try {
    const hash = (await sha256Hex(password)).toUpperCase();
    const prefix = hash.slice(0, 5);
    const suffix = hash.slice(5);
    const res = await fetch(`https://api.pwnedpasswords.com/range/${prefix}`, {
      headers: { 'add-padding': 'true', 'user-agent': 'caesar-store-password-check' },
    });
    if (!res.ok) return 0;
    const body = await res.text();
    const line = body.split('\n').find((l) => l.split(':')[0] === suffix);
    return line ? Number(line.split(':')[1]) : 0;
  } catch {
    return 0; // a network hiccup must not block a password change
  }
}

function turnstileSecret() {
  return Deno.env.get('TURNSTILE_SECRET_KEY') ?? '';
}

async function verifyTurnstile(token: string, ip: string) {
  const secret = turnstileSecret();
  if (!secret) return null; // "not configured" — caller decides
  const body = new FormData();
  body.append('secret', secret);
  body.append('response', token);
  if (ip) body.append('remoteip', ip);
  const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    body,
  });
  const data = await res.json().catch(() => ({}));
  return data?.success === true;
}

async function clientIp(req: Request) {
  return (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim();
}

async function signedInClient(email: string, password: string) {
  const client = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await client.auth.signInWithPassword({ email, password });
  await client.auth.signOut().catch(() => {});
  return !error;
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

  let payload: Payload = {};
  try {
    payload = await req.json();
  } catch { /* an empty body is answered with unknown_action below */ }

  const action = String(payload?.action ?? '');
  const auth = bearer(req);
  const accessToken = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  const admin = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { user, error: authError } = await requireUser(admin, auth);
  if (!user) return json({ error: authError }, 401);

  const ip = await clientIp(req);
  const ipHash = identityHash(req);

  if (action === 'list_sessions') {
    const { data: registry, error: registryError } = await admin
      .from('user_sessions')
      .select('id, session_id, user_agent, created_at, last_seen_at, revoked_at')
      .eq('user_id', user.id)
      .order('last_seen_at', { ascending: false })
      .limit(20);
    if (registryError) return json({ error: 'server_error' }, 500);
    return json({ sessions: registry ?? [] });
  }

  if (action === 'change_password') {
    const current = String(payload?.current_password ?? '');
    const next = String(payload?.new_password ?? '');
    const problem = passwordProblem(next);
    if (!current) return json({ error: 'current_password_required' }, 400);
    if (problem) return json({ error: problem }, 400);

    const { data: allowed } = await admin.rpc('rate_limit_hit', {
      p_actor: user.id,
      p_action: 'password_change',
      p_limit: 5,
      p_window: '1 hour',
      p_min_gap: '10 seconds',
    });
    if (allowed !== true) return json({ error: 'rate_limited' }, 429);

    const good = await signedInClient(user.email ?? '', current);
    if (!good) {
      await admin.from('security_log').insert({
        user_id: user.id, action: 'account.password_failed', ip_hash: ipHash,
      });
      return json({ error: 'current_password_incorrect' }, 403);
    }

    const pwned = await checkPwned(next);
    if (pwned > 0) {
      return json({ error: 'pwned', message: 'This password appears in known breach lists.' }, 400);
    }
    // Note: the deployed bundle mirrors this check; keep the two in sync.

    const { error: updateError } = await admin.auth.admin.updateUserById(user.id, { password: next });
    if (updateError) return json({ error: 'server_error' }, 500);

    // Invalidate every other session after a credential change. The admin API
    // addresses sessions by JWT, so the caller's own token is what we pass.
    if (accessToken) await admin.auth.admin.signOut(accessToken, 'others').catch(() => {});
    await admin.from('user_sessions')
      .update({ revoked_at: new Date().toISOString() })
      .eq('user_id', user.id).is('revoked_at', null);
    await admin.from('security_log').insert({
      user_id: user.id, action: 'account.password_changed', ip_hash: ipHash,
    });
    await admin.from('email_events').insert({
      user_id: user.id, kind: 'password_changed', payload: { at: new Date().toISOString() },
    });

    return json({ ok: true });
  }

  if (action === 'revoke_all') {
    if (!accessToken) return json({ error: 'invalid_token' }, 401);
    const { error } = await admin.auth.admin.signOut(accessToken, 'global');
    if (error) return json({ error: 'server_error' }, 500);
    await admin.from('user_sessions')
      .update({ revoked_at: new Date().toISOString() })
      .eq('user_id', user.id).is('revoked_at', null);
    await admin.from('security_log').insert({
      user_id: user.id, action: 'account.sessions_revoked', ip_hash: ipHash,
    });
    return json({ ok: true });
  }

  if (action === 'delete_account') {
    const password = String(payload?.password ?? '');
    const confirmation = String(payload?.confirmation ?? '');
    const captcha = String(payload?.captcha ?? '');

    if (confirmation !== 'DELETE') {
      return json({ error: 'confirmation_required', message: 'Type DELETE to confirm.' }, 400);
    }

    const { data: allowed } = await admin.rpc('rate_limit_hit', {
      p_actor: user.id, p_action: 'account_delete', p_limit: 3, p_window: '1 day',
    });
    if (allowed !== true) return json({ error: 'rate_limited' }, 429);

    if (!password || !(await signedInClient(user.email ?? '', password))) {
      await admin.from('security_log').insert({
        user_id: user.id, action: 'account.delete_failed', ip_hash: ipHash,
      });
      return json({ error: 'current_password_incorrect' }, 403);
    }

    // When Turnstile is deployed on the site the token is mandatory here; when it
    // is not configured at all, the typed confirmation + password still apply.
    const turnstileDeployed = Boolean(turnstileSecret());
    if (turnstileDeployed) {
      if (!captcha) return json({ error: 'captcha_required' }, 400);
      const ok = await verifyTurnstile(captcha, ip);
      if (ok !== true) return json({ error: 'captcha_failed' }, 403);
    }

    // Queue the deletion with a 15 minute undo window. The scheduled worker
    // (purge_due_account_deletions) does the irreversible part.
    const { data: queued, error: queueError } = await admin
      .rpc('request_account_deletion');
    if (queueError) {
      console.error('request_account_deletion failed', queueError.message);
      return json({ error: 'server_error' }, 500);
    }

    await admin.from('security_log').insert({
      user_id: user.id, action: 'account.delete.queued', ip_hash: ipHash,
    });

    return json({ ok: true, scheduled_for: queued?.scheduled_for ?? null });
  }

  if (action === 'undo_delete') {
    const { data, error } = await admin.rpc('cancel_account_deletion');
    if (error) return json({ error: 'server_error' }, 500);
    return json({ ok: data === true });
  }

  return json({ error: 'unknown_action' }, 400);
});
