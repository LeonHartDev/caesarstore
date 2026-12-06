// QRIS payment callback for Caêsâr SeCoin top-ups.
//
// POST /payments-webhook
//   headers: x-signature: sha256=<hex hmac of the raw body with PAYMENT_WEBHOOK_SECRET>
//   body:   { reference, amount_rupiah, event_id?, status }
//
// Rules enforced here:
//   * signature must match the raw body (timing-safe compare)
//   * unknown reference or amount mismatch is rejected, never credited
//   * duplicate callbacks are acknowledged but never credit twice (payment_mark_paid
//     is idempotent, and the ledger reference is unique)
//   * only the service role can call payment_mark_paid

import { serviceClient } from '../_shared/http.ts';

const enc = new TextEncoder();

function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function hmacHex(secret, body) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(body));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function reply(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return reply({ error: 'method_not_allowed' }, 405);

  const secret = Deno.env.get('PAYMENT_WEBHOOK_SECRET');
  if (!secret) return reply({ error: 'not_configured' }, 503);

  const raw = await req.text();
  const header = req.headers.get('x-signature') ?? '';
  const provided = header.replace(/^sha256=/, '');
  const expected = await hmacHex(secret, raw);
  if (!timingSafeEqual(provided.toLowerCase(), expected)) {
    return reply({ error: 'bad_signature' }, 401);
  }

  let payload;
  try {
    payload = JSON.parse(raw);
  } catch {
    return reply({ error: 'invalid_json' }, 400);
  }

  const reference = String(payload?.reference ?? '');
  const amount = Number(payload?.amount_rupiah);
  const status = String(payload?.status ?? 'paid');
  const eventId = payload?.event_id ? String(payload.event_id).slice(0, 120) : null;

  if (!/^[A-Z0-9-]{8,40}$/.test(reference) || !Number.isInteger(amount) || amount <= 0) {
    return reply({ error: 'invalid_payload' }, 400);
  }
  if (status !== 'paid') {
    // Non-success notifications are acknowledged but do not mint SeCoin.
    return reply({ ok: true, ignored: true });
  }

  const supabase = serviceClient();

  // Provider event dedupe: the same event_id can never credit twice.
  if (eventId) {
    const { error: dedupeError } = await supabase
      .from('action_rate_limits')
      .insert({ actor: `webhook:${eventId}`, action: 'payment_event' });
    if (dedupeError) return reply({ ok: true, duplicate: true });
  }

  const { data, error } = await supabase.rpc('payment_mark_paid', {
    p_reference: reference,
    p_rupiah: amount,
    p_provider_ref: eventId,
  });

  if (error) {
    console.warn('payment_mark_paid rejected', reference, error.message);
    const code = error.message ?? '';
    if (code.includes('unknown_reference')) return reply({ error: 'unknown_reference' }, 404);
    if (code.includes('amount_mismatch')) return reply({ error: 'amount_mismatch' }, 409);
    if (code.includes('order_expired') || code.includes('order_not_payable')) {
      return reply({ error: 'order_not_payable' }, 409);
    }
    return reply({ error: 'server_error' }, 500);
  }

  return reply({ ok: true, duplicate: data?.duplicate === true, reference });
});
