// Drains queued transaction emails (public.email_events) through Resend.
// Run on a schedule (Supabase cron / GitHub Action) with the service role key:
//   POST /send-emails  { limit?: number }
//
// Emails are queued by database RPCs, so a failed provider call never rolls back a
// payment. Every attempt is recorded on the event row for auditing.

import { json, optionalEnv, serviceClient } from '../_shared/http.ts';

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

function rupiah(n) {
  return `Rp ${Number(n || 0).toLocaleString('id-ID')}`;
}

function render(event) {
  const p = event.payload ?? {};
  if (event.kind === 'topup_paid') {
    return {
      subject: `SeCoin top-up confirmed · ${p.reference}`,
      html: `<h1>Top-up confirmed</h1>
        <p>${escapeHtml(p.secoin)} SeCoin${p.bonus ? ` + ${escapeHtml(p.bonus)} bonus` : ''} have been added to your balance.</p>
        <p>Amount paid: ${rupiah(p.rupiah)}<br/>Reference: ${escapeHtml(p.reference)}</p>
        <p>— Caêsâr</p>`,
    };
  }
  if (event.kind === 'purchase') {
    return {
      subject: `Purchase receipt · ${p.product ?? 'Caêsâr'}`,
      html: `<h1>Thank you</h1>
        <p>You bought <strong>${escapeHtml(p.product)}</strong> for ${escapeHtml(p.secoin)} SeCoin.</p>
        <p>Order: ${escapeHtml(p.order_id)}<br/>Open your account → Purchases to read the prompt.</p>
        <p>— Caêsâr</p>`,
    };
  }
  if (event.kind === 'password_changed') {
    return {
      subject: 'Your Caêsâr password was changed',
      html: '<h1>Password changed</h1><p>If this wasn\'t you, reset your password and contact support immediately.</p>',
    };
  }
  if (event.kind === 'email_changed') {
    return {
      subject: 'Your Caêsâr email was changed',
      html: '<h1>Email changed</h1><p>The address on your account was changed. If this was not you, contact support immediately.</p>',
    };
  }
  if (event.kind === 'account_deleted') {
    return {
      subject: 'Your Caêsâr account was closed',
      html: '<h1>Account closed</h1><p>Your account and personal data have been deleted. Financial records are kept anonymously for accounting.</p>',
    };
  }
  return null;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  const cronSecret = optionalEnv('CRON_SECRET');
  if (cronSecret && req.headers.get('x-cron-secret') !== cronSecret) {
    return json({ error: 'forbidden' }, 403);
  }
  const apiKey = optionalEnv('RESEND_API_KEY');
  if (!apiKey) return json({ error: 'email_not_configured' }, 503);

  let payload = {};
  try {
    payload = await req.json();
  } catch { /* defaults */ }
  const limit = Math.min(Math.max(Number(payload?.limit ?? 10), 1), 50);

  const supabase = serviceClient();
  const { data: events, error } = await supabase
    .from('email_events')
    .select('id, user_id, kind, payload, created_at')
    .is('sent_at', null)
    .is('error', null)
    .order('id', { ascending: true })
    .limit(limit);
  if (error) return json({ error: 'server_error' }, 500);

  let sent = 0;
  for (const event of events ?? []) {
    const content = render(event);
    if (!content) {
      await supabase.from('email_events').update({ error: 'unsupported_kind' }).eq('id', event.id);
      continue;
    }
    const { data: profile } = await supabase.auth.admin.getUserById(event.user_id);
    const to = profile?.user?.email;
    if (!to) {
      await supabase.from('email_events').update({ error: 'no_recipient' }).eq('id', event.id);
      continue;
    }
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        from: optionalEnv('EMAIL_FROM') || 'Caêsâr <no-reply@caesar.store>',
        to: [to],
        subject: content.subject,
        html: content.html,
      }),
    });
    if (res.ok) {
      sent += 1;
      await supabase.from('email_events').update({ sent_at: new Date().toISOString() }).eq('id', event.id);
    } else {
      const detail = await res.text().catch(() => '');
      await supabase.from('email_events').update({ error: `provider_${res.status}: ${detail.slice(0, 200)}` }).eq('id', event.id);
    }
  }

  return json({ ok: true, sent, pending: events?.length ?? 0 });
});
