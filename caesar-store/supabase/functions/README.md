# Caêsâr Edge Functions

All money, captcha and admin authority lives here (Deno runtime on Supabase).
The browser never holds the service role key or a captcha secret.

| Function           | Caller            | Purpose |
|--------------------|-------------------|---------|
| `captcha-verify`   | browser           | Verifies Turnstile/hCaptcha tokens server-side and issues a single-use proof (`captcha_uses`) required by money/auth RPCs. |
| `account-actions`  | signed-in user    | Password change (current password + HIBP check), session list, revoke-all, account deletion. |
| `admin-actions`    | admin (server-verified) | Price changes, balance corrections, top-up confirmation, refunds, order status, dashboard. |
| `payments-webhook` | payment provider  | HMAC-signed QRIS callback → `payment_mark_paid` (idempotent, amount-checked). |
| `auth-hook`        | Supabase Auth     | Sign-up and verification-email rate limits + audit trail. |
| `send-emails`      | cron / admin      | Drains `email_events` through Resend for top-up and purchase receipts. |

## Deploy

```bash
supabase functions deploy captcha-verify account-actions admin-actions payments-webhook auth-hook send-emails
supabase secrets set --env-file supabase/.env.production
```

## Required secrets

```
SUPABASE_URL
SUPABASE_ANON_KEY
SUPABASE_SERVICE_ROLE_KEY
SITE_URL
CAPTCHA_PROVIDER=turnstile
TURNSTILE_SECRET_KEY            (or HCAPTCHA_SECRET_KEY)
PAYMENT_WEBHOOK_SECRET
AUTH_HOOK_SECRET
RESEND_API_KEY                  (optional: transaction email)
EMAIL_FROM                      (optional)
CRON_SECRET                     (optional: protects send-emails)
ALLOW_CAPTCHA_BYPASS=false      (never true in production)
```
