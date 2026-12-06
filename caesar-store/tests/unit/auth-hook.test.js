import { createHmac, createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';

// The auth hook is the only place where Supabase Auth talks to our code, so its
// signature check is tested directly against the Standard Webhooks spec that
// Supabase uses: v1,whsec_<base64> secret and
// v1,<base64 hmac_sha256(key, "<id>.<timestamp>.<body>")>.

const source = readFileSync(join(process.cwd(), 'supabase/functions/auth-hook/index.ts'), 'utf8');
const body = source.slice(source.indexOf('const enc = new TextEncoder();'), source.indexOf('Deno.serve('));
const optionalEnv = (name) => process.env[name] ?? '';

// eslint-disable-next-line no-new-func
const load = new Function(
  'optionalEnv',
  `${body.replace(/^import .*$/m, '')}
   return { verifyWebhook, renderAuthEmail, escapeHtml };`,
);
const { verifyWebhook, renderAuthEmail } = load(optionalEnv);

const keyBytes = createHash('sha256').update('test-secret').digest();
const secret = `v1,whsec_${keyBytes.toString('base64')}`;
const id = 'msg_test';
const now = Math.floor(Date.now() / 1000);
const payload = JSON.stringify({
  metadata: { name: 'before-user-created', ip_address: '203.0.113.9' },
  user: { id: 'u1', email: 'buyer@example.com' },
});
const sig = (timestamp, value = payload) =>
  `v1,${createHmac('sha256', keyBytes).update(`${id}.${timestamp}.${value}`).digest('base64')}`;

describe('auth-hook webhook signature', () => {
  test('accepts a correctly signed payload', async () => {
    await expect(verifyWebhook(secret, id, String(now), sig(now), payload)).resolves.toBe(true);
  });

  test('rejects a tampered body', async () => {
    await expect(verifyWebhook(secret, id, String(now), sig(now), `${payload} `)).resolves.toBe(false);
  });

  test('rejects a signature made with another key', async () => {
    const other = createHash('sha256').update('other').digest().toString('base64');
    await expect(verifyWebhook(`v1,whsec_${other}`, id, String(now), sig(now), payload)).resolves.toBe(false);
  });

  test('rejects replays older than five minutes', async () => {
    await expect(verifyWebhook(secret, id, String(now - 301), sig(now - 301), payload)).resolves.toBe(false);
  });

  test('rejects missing headers', async () => {
    await expect(verifyWebhook(secret, '', '', '', payload)).resolves.toBe(false);
  });

  test('accepts one valid entry in a rotated signature list', async () => {
    await expect(verifyWebhook(secret, id, String(now), `v1,AAAA ${sig(now)}`, payload)).resolves.toBe(true);
  });
});

describe('auth-hook email rendering', () => {
  test('recovery mail links to the site callback with the token hash', () => {
    const mail = renderAuthEmail({
      user: { email: 'buyer@example.com' },
      email_data: { token_hash: 'abc123', email_action_type: 'recovery', redirect_to: 'https://example.test/account' },
    });
    expect(mail.subject).toMatch(/Reset/i);
    expect(mail.html).toContain('token_hash=abc123');
    expect(mail.html).toContain('type=recovery');
    expect(mail.html).toContain('/auth/callback');
  });

  test('reauthentication mail shows the six digit code', () => {
    const mail = renderAuthEmail({
      user: { email: 'buyer@example.com' },
      email_data: { token: '123456', email_action_type: 'reauthentication' },
    });
    expect(mail.html).toContain('123456');
  });

  test('escapes user content', () => {
    const mail = renderAuthEmail({
      user: { email: '<script>alert(1)</script>@example.com' },
      email_data: { token_hash: 'x', email_action_type: 'signup' },
    });
    expect(mail.html).not.toContain('<script>');
    expect(mail.html).toContain('&lt;script&gt;');
  });
});

describe('deployed auth-hook bundle', () => {
  test('never imports _shared (the single-file runtime cannot resolve it)', () => {
    const bundle = readFileSync(join(process.cwd(), 'supabase/.deploy/auth-hook.ts'), 'utf8');
    expect(bundle).not.toMatch(/from '\.\.\/_shared/);
    expect(bundle).toContain('verifyWebhook');
  });
});
