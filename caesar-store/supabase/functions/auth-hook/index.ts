// Supabase Auth hooks (HTTP endpoint flavour).
//
// Supabase signs HTTP hook calls with the Standard Webhooks spec
// (https://www.standardwebhooks.com/): headers `webhook-id`,
// `webhook-timestamp`, `webhook-signature` where the signature is
// `v1,<base64 hmac_sha256(secret, "<id>.<timestamp>.<raw body>")>`.
// The dashboard secret has the shape `v1,whsec_<base64>`, so strip the
// `v1,whsec_` prefix before using it as the HMAC key.
//
// Hooks handled here:
//   before_user_created → rate limit sign-ups by hashed IP, audit them
//   send_email          → rate limit auth email requests and actually deliver
//                         them through Resend (a hook replaces the built-in
//                         mailer, so returning 200 without sending would drop
//                         every verification and recovery email)

import { env, optionalEnv } from '../_shared/http.ts';

const enc = new TextEncoder();

function reply(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });
}

function fromBase64(value) {
  const raw = atob(value);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

function toBase64(bytes) {
  let out = '';
  for (const byte of bytes) out += String.fromCharCode(byte);
  return btoa(out);
}

async function hmacBase64(keyBytes, message) {
  const key = await crypto.subtle.importKey(
    'raw',
    keyBytes,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(message));
  return toBase64(new Uint8Array(sig));
}

async function sha256Hex(value) {
  const digest = await crypto.subtle.digest('SHA-256', enc.encode(value));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// Standard Webhooks verification, including the 5-minute replay window.
async function verifyWebhook(secret, id, timestamp, signature, payload) {
  if (!id || !timestamp || !signature) return false;
  if (Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) return false;
  // `v1,whsec_<base64>` → the HMAC key is the decoded base64 bytes, not the text.
  const encoded = secret.replace(/^v1,whsec_/, '').replace(/^whsec_/, '');
  let keyBytes;
  try {
    keyBytes = fromBase64(encoded);
  } catch {
    keyBytes = enc.encode(encoded);
  }
  const expected = await hmacBase64(keyBytes, `${id}.${timestamp}.${payload}`);
  // A header can carry several space-separated `v1,<sig>` entries (rotation).
  return signature
    .split(' ')
    .map((part) => part.trim())
    .some((part) => {
      const value = part.startsWith('v1,') ? part.slice(3) : part;
      if (value.length !== expected.length) return false;
      let diff = 0;
      for (let i = 0; i < value.length; i++) diff |= value.charCodeAt(i) ^ expected.charCodeAt(i);
      return diff === 0;
    });
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

// Builds the message Supabase would have sent itself, so links stay valid.
function renderAuthEmail(event) {
  const site = optionalEnv('SITE_URL') || 'https://caesarstore.dexxdev.my.id';
  const user = event.user ?? {};
  const data = event.email_data ?? {};
  const type = String(data.email_action_type ?? 'signup');
  const redirect = String(data.redirect_to || site);
  const tokenHash = String(data.token_hash ?? '');
  const link = `${site}/auth/callback?token_hash=${encodeURIComponent(tokenHash)}&type=${encodeURIComponent(type)}&next=${encodeURIComponent(redirect)}`;

  const subjects = {
    signup: 'Confirm your Caêsâr email',
    invite: 'You were invited to Caêsâr',
    magiclink: 'Your Caêsâr sign-in link',
    recovery: 'Reset your Caêsâr password',
    email_change: 'Confirm your new Caêsâr email',
    reauthentication: 'Your Caêsâr verification code',
  };
  const headings = {
    signup: 'Confirm your email',
    invite: 'Accept your invitation',
    magiclink: 'Sign in to Caêsâr',
    recovery: 'Reset your password',
    email_change: 'Confirm your new email',
    reauthentication: 'Verification code',
  };

  const isOtp = type === 'reauthentication' || type === 'password_changed_notification' || type === 'email_changed_notification';
  const code = String(data.token ?? '');
  const body = isOtp
    ? `<p>Use this code to continue: <strong style="font-size:22px;letter-spacing:4px">${escapeHtml(code)}</strong></p>`
    : `<p><a href="${escapeHtml(link)}">Continue to Caêsâr</a></p>
       <p style="color:#666;font-size:13px">If the button does not work, paste this link into your browser:<br/>${escapeHtml(link)}</p>
       <p style="color:#666;font-size:13px">The link expires in one hour and works once.</p>`;

  return {
    subject: subjects[type] ?? 'Caêsâr account message',
    html: `<div style="font-family:system-ui,sans-serif;line-height:1.5">
        <h1 style="font-size:20px">${headings[type] ?? 'Caêsâr account message'}</h1>
        <p>Hi ${escapeHtml(user.email ?? 'there')},</p>
        ${body}
        <p style="color:#666;font-size:13px">You are receiving this because someone used your address on Caêsâr.
        If it was not you, ignore this email and nobody can access the account.</p>
        <p>— Caêsâr</p>
      </div>`,
  };
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return reply({ error: 'method_not_allowed' }, 405);

  const secret = Deno.env.get('AUTH_HOOK_SECRET');
  if (!secret) return reply({ error: 'not_configured' }, 503);

  const raw = await req.text();
  const ok = await verifyWebhook(
    secret,
    req.headers.get('webhook-id') ?? '',
    req.headers.get('webhook-timestamp') ?? '',
    req.headers.get('webhook-signature') ?? '',
    raw,
  );
  if (!ok) return reply({ error: 'bad_signature' }, 401);

  let event;
  try {
    event = JSON.parse(raw);
  } catch {
    return reply({ error: 'invalid_json' }, 400);
  }

  const supabaseUrl = env('SUPABASE_URL');
  const serviceKey = env('SUPABASE_SERVICE_ROLE_KEY');

  // Rate limiting goes through rate_limit_hit() over REST so a limiter outage
  // can never block a real sign-up: any non-2xx answer is treated as allow.
  async function rateLimit(actor, action, limit, window, minGap) {
    try {
      const res = await fetch(`${supabaseUrl}/rest/v1/rpc/rate_limit_hit`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          apikey: serviceKey,
          authorization: `Bearer ${serviceKey}`,
        },
        body: JSON.stringify({ p_actor: actor, p_action: action, p_limit: limit, p_window: window, p_min_gap: minGap }),
      });
      if (!res.ok) return true; // fail open
      return (await res.json()) === true;
    } catch {
      return true; // fail open
    }
  }

  async function audit(row) {
    try {
      await fetch(`${supabaseUrl}/rest/v1/security_log`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          apikey: serviceKey,
          authorization: `Bearer ${serviceKey}`,
          prefer: 'return=minimal',
        },
        body: JSON.stringify(row),
      });
    } catch { /* audit must never block auth */ }
  }

  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim();
  const ipHash = `ip_${(await sha256Hex(ip)).slice(0, 16)}`;

  // `metadata.name` is the hook name, e.g. "before-user-created".
  const hookName = String(event?.metadata?.name ?? '');
  if (hookName === 'before-user-created') {
    const allowed = await rateLimit(ipHash, 'signup', 5, '1 hour', '30 seconds');
    if (!allowed) {
      return reply({ error: { http_code: 429, message: 'Too many sign-up attempts. Try again later.' } }, 429);
    }
    await audit({ action: 'auth.signup', ip_hash: ipHash });
    return reply({});
  }

  // The send-email hook payload has no `metadata.name`; detect it by its shape.
  if (event?.email_data || hookName === 'send_email') {
    const emailHash = await sha256Hex(String(event?.user?.email ?? '').toLowerCase());
    const allowed = await rateLimit(emailHash, 'auth_email', 5, '1 hour', '60 seconds');
    if (!allowed) {
      return reply({ error: { http_code: 429, message: 'Please wait before requesting another email.' } }, 429);
    }

    const apiKey = optionalEnv('RESEND_API_KEY');
    if (!apiKey) return reply({ error: { http_code: 500, message: 'Email is not configured yet.' } }, 500);

    const message = renderAuthEmail(event);
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        from: optionalEnv('EMAIL_FROM') || 'Caêsâr <no-reply@caesar.store>',
        to: [event.user.email],
        subject: message.subject,
        html: message.html,
      }),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      console.error('resend rejected', res.status, detail.slice(0, 300));
      return reply({ error: { http_code: 502, message: 'The email could not be sent. Try again shortly.' } }, 502);
    }

    await audit({
      user_id: event?.user?.id ?? null,
      action: 'auth.email_request',
      ip_hash: ipHash,
      detail: { hash: emailHash.slice(0, 16), kind: String(event?.email_data?.email_action_type ?? '') },
    });
    return reply({});
  }

  return reply({});
});
