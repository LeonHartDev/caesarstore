// Admin-only operations. Admin status is re-checked against public.user_roles on the
// server for every call; the client-side "isAdmin" flag is cosmetic only.
//
// POST /admin-actions { action: 'set_price' | 'adjust_balance' | 'confirm_topup' |
//                       'refund' | 'set_order_status' | 'dashboard' }

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import {
  bearer, cors, env, identityHash, json, methodGuard, requireUser, serviceClient,
} from '../_shared/http.ts';

// RPCs check auth.uid(), which is only set when the caller's JWT is attached.
// The service client is used for auth lookups and audit writes; every RPC that
// asserts admin rights runs as the caller, so a stolen service key is not enough
// and a forged client-side "isAdmin" flag never helps.
function asUser(authHeader: string) {
  return createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: authHeader } },
  });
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

  const admin = serviceClient();
  const authHeader = bearer(req);
  const { user, error: authError } = await requireUser(admin, authHeader);
  if (!user) return json({ error: authError }, 401);

  const { data: role, error: roleError } = await admin
    .from('user_roles').select('role').eq('user_id', user.id).maybeSingle();
  if (roleError) return json({ error: 'server_error' }, 500);
  if (role?.role !== 'admin') {
    await admin.from('security_log').insert({
      user_id: user.id, action: 'admin.denied', ip_hash: identityHash(req),
    });
    return json({ error: 'forbidden' }, 403);
  }

  let payload = {};
  try {
    payload = await req.json();
  } catch { /* handled below */ }

  const action = String(payload?.action ?? '');
  const ipHash = identityHash(req);
  const caller = asUser(authHeader);
  const rpc = (fn, args) => caller.rpc(fn, args);

  let result;
  if (action === 'set_price') {
    result = await rpc('secoin_admin_set_price', {
      p_product: payload.product_id, p_price: payload.secoin_price, p_reason: payload.reason,
    });
  } else if (action === 'adjust_balance') {
    result = await rpc('secoin_admin_adjust', {
      p_user: payload.user_id, p_amount: payload.amount,
      p_reason: payload.reason, p_request: crypto.randomUUID(),
    });
  } else if (action === 'confirm_topup') {
    result = await rpc('secoin_admin_confirm_topup', {
      p_reference: payload.reference, p_reason: payload.reason,
    });
  } else if (action === 'refund') {
    result = await rpc('secoin_admin_refund', {
      p_reference: payload.reference, p_reason: payload.reason, p_request: crypto.randomUUID(),
    });
  } else if (action === 'set_order_status') {
    result = await rpc('admin_set_order_status', {
      p_order: payload.order_id, p_status: payload.status, p_reason: payload.reason,
    });
  } else if (action === 'dashboard') {
    result = await rpc('admin_dashboard', {});
  } else {
    return json({ error: 'unknown_action' }, 400);
  }

  if (result.error) {
    const message = result.error.message ?? 'server_error';
    const status = /forbidden/.test(message) ? 403
      : /not_found|unknown_reference|product_unavailable/.test(message) ? 404
        : /reason|invalid/.test(message) ? 400
          : 500;
    return json({ error: message }, status);
  }

  await admin.from('security_log').insert({
    user_id: user.id,
    action: `admin.${action}`,
    ip_hash: ipHash,
    detail: { target: payload.user_id ?? payload.product_id ?? payload.reference ?? payload.order_id ?? null },
  });

  return json({ ok: true, result: result.data ?? null });
});
