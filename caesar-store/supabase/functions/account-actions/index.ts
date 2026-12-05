// Authenticated account operations that must not happen directly in the browser:
// password change (with current-password proof), session registry + revoke-all,
// and account deletion (data minimisation, then auth user removal).
//
// POST /account-actions { action: 'change_password' | 'list_sessions' | 'revoke_all' | 'delete_account', ... }

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import {
  bearer, cors, env, identityHash, json, methodGuard, optionalEnv, requireUser, serviceClient,
  userClient,
} from '../_shared/http.ts';

function passwordProblem(password) {
  if (typeof password !== 'string' || password.length < 10) return 'Password must be at least 10 characters.';
  if (password.length > 200) return 'Password is too long.';
  if (!/[a-z]/.test(password) || !/[A-Z]/.test(password)) return 'Use upper- and lower-case letters.';
  if (!/\d/.test(password) && !/[^A-Za-z0-9]/.test(password)) return 'Add a number or a symbol.';
  if (/^(.)\1+$/.test(password)) return 'Choose a less obvious password.';
  return null;
}

async function checkPwned(password) {
  // Have-I-Been-Pwned k-anonymity: send only the first 5 hash chars.
  try {
    const digest = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(password));
    const hash = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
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
    return 0; // network hiccup must not block a password change
  }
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

  const auth = bearer(req);
  const admin = serviceClient();
  const { user, error: authError } = await requireUser(admin, auth);
  if (!user) return json({ error: authError }, 401);

  let payload = {};
  try {
    payload = await req.json();
  } catch { /* empty body is fine */ }

  const action = String(payload?.action ?? '');
  const ipHash = identityHash(req);

  if (action === 'list_sessions') {
    const { data, error } = await admin
      .from('user_sessions')
      .select('id, session_id, user_agent, created_at, last_seen_at, revoked_at')
      .eq('user_id', user.id)
      .order('last_seen_at', { ascending: false })
      .limit(20);
    if (error) return json({ error: 'server_error' }, 500);
    return json({ sessions: data ?? [] });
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

    const client = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { error: signInError } = await client.auth.signInWithPassword({
      email: user.email ?? '',
      password: current,
    });
    if (signInError) {
      await admin.from('security_log').insert({
        user_id: user.id, action: 'account.password_failed', ip_hash: ipHash,
      });
      return json({ error: 'current_password_incorrect' }, 403);
    }

    const pwned = await checkPwned(next);
    if (pwned > 0) {
      return json({ error: 'This password appears in known breach lists. Choose another one.' }, 400);
    }

    const { error: updateError } = await admin.auth.admin.updateUserById(user.id, { password: next });
    if (updateError) return json({ error: 'server_error' }, 500);

    // Invalidate every other session after a credential change.
    await admin.auth.admin.signOut(user.id, 'others');
    await admin.from('user_sessions').update({ revoked_at: new Date().toISOString() })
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
    const { error } = await admin.auth.admin.signOut(user.id, 'global');
    if (error) return json({ error: 'server_error' }, 500);
    await admin.from('user_sessions').update({ revoked_at: new Date().toISOString() })
      .eq('user_id', user.id).is('revoked_at', null);
    await admin.from('security_log').insert({
      user_id: user.id, action: 'account.sessions_revoked', ip_hash: ipHash,
    });
    return json({ ok: true });
  }

  if (action === 'delete_account') {
    const confirm = String(payload?.confirm ?? '');
    if (confirm !== user.email) {
      return json({ error: 'Type your email exactly to confirm deletion.' }, 400);
    }
    const { data: allowed } = await admin.rpc('rate_limit_hit', {
      p_actor: user.id, p_action: 'account_delete', p_limit: 3, p_window: '1 day',
    });
    if (allowed !== true) return json({ error: 'rate_limited' }, 429);

    // Scrub profile data first (kept for accounting/ledger integrity), then remove
    // the auth user which cascades sessions and personal rows.
    await admin.rpc('account_scrub', { p_user: user.id });
    await admin.from('email_events').insert({
      user_id: user.id, kind: 'account_deleted', payload: { at: new Date().toISOString() },
    });
    const { error } = await admin.auth.admin.deleteUser(user.id);
    if (error) return json({ error: 'server_error' }, 500);
    return json({ ok: true });
  }

  return json({ error: 'unknown_action' }, 400);
});
