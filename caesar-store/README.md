# Caêsâr — prompt store

A small store that sells AI prompt packs for SeCoin (a prepaid store credit).
Built with React + Vite, Supabase (Postgres, Auth, Storage) and Deno Edge
Functions. Deployed on Vercel.

## Stack

| Layer | Choice |
|---|---|
| UI | React 18, React Router 7, Vite 8, hand-written design system (`src/index.css`) |
| Data | Supabase Postgres with RLS, ledger-style wallet (`src/../supabase/migrations`) |
| Auth | Supabase Auth (email + password, verification link, password reset) |
| Money | SeCoin ledger, QRIS top-ups, HMAC-signed payment webhook |
| Server logic | Supabase Edge Functions (`supabase/functions`) |
| Tests | Vitest + Testing Library, plus a psql security suite for the database |

## Getting started

```bash
npm install
cp .env.example .env       # fill VITE_SUPABASE_* and, optional, VITE_TURNSTILE_SITE_KEY
npm run dev                # http://localhost:5173
```

Without a Turnstile site key the store is browsable but top-ups and purchases
are disabled — the money RPCs require a server-issued captcha proof.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Vite dev server on `0.0.0.0:5173` |
| `npm run build` | Production bundle in `dist/` |
| `npm run preview` | Serve the built bundle |
| `npm test` | Vitest unit + component tests |
| `npm run test:db` | Database security suite (needs a local Postgres, see below) |
| `npm run check` | Tests then build |

The database suite expects `PGHOST`/`PGUSER` for a running Postgres:

```bash
export PATH=/path/to/postgres/bin:$PATH PGHOST=/tmp/pgdata PGUSER=postgres
node tests/run-db-tests.mjs        # prints "51/51 database security checks passed"
```

## Routes

| Path | Page |
|---|---|
| `/` | Home — hero, model marquee, best sellers, how it works |
| `/catalog` | Catalog with category/model/sort filters, search, pagination |
| `/product/:slug` | Product detail: preview, price, gated buy button, reviews |
| `/checkout/:slug` | Order confirmation; pays from the SeCoin balance |
| `/wishlist` | Saved packs (RLS-scoped) |
| `/account` + `/account/{purchases,secoin,security,settings}` | Account tabs |
| `/sign-in`, `/sign-up`, `/forgot-password`, `/reset-password` | Auth |
| `/verify-email`, `/auth/callback` | Email verification flow |
| `/admin` | Admin dashboard (server-verified role) |
| `/about`, `/support`, `/privacy`, `/terms` | Static pages |
| `*` | 404 |

Legacy aliases `/login`, `/signup`, `/daftar` redirect to the canonical auth pages.

## Environment variables

Client (safe to expose, prefixed `VITE_`):

```
VITE_SUPABASE_URL
VITE_SUPABASE_ANON_KEY
VITE_TURNSTILE_SITE_KEY      # empty = money actions disabled
```

Edge Function secrets (never in the bundle):

```
SUPABASE_URL
SUPABASE_ANON_KEY
SUPABASE_SERVICE_ROLE_KEY
SITE_URL
CAPTCHA_PROVIDER=turnstile
TURNSTILE_SECRET_KEY         # or HCAPTCHA_SECRET_KEY
ALLOW_CAPTCHA_BYPASS=false
PAYMENT_WEBHOOK_SECRET
AUTH_HOOK_SECRET
RESEND_API_KEY
EMAIL_FROM
CRON_SECRET
```

See `supabase/functions/README.md` for deployment and the secret checklist.

## Security model (short version)

* The browser never holds the service role key and never writes a balance.
  Wallet changes go through `security definer` RPCs that lock the wallet row,
  check the verified email, consume a single-use captcha proof and append to an
  immutable ledger.
* Captcha tokens are verified server-side (`captcha-verify`); the DB refuses any
  money RPC without a proof row.
* Prompts are not in the public bundle: `purchase_prompt(uuid)` returns content
  only to the buyer (or an admin) and logs the access.
* Admin status is re-read from `public.user_roles` on every `admin-actions` call.
* Payment callbacks are HMAC-signed, amount-checked and idempotent.
* The store keeps a strict CSP (no inline scripts except the theme bootstrap,
  hashed), HSTS, `X-Frame-Options: DENY`, and a `Permissions-Policy` that disables
  camera/mic/geo/payment APIs.

## Design system

`src/index.css` is the single source of truth: colour/space/type/motion tokens,
a `.glass` primitive (blur + saturate + hairline) and a `.liquid-refraction`
opt-in that enables an SVG displacement filter (`#liquid-glass`, mounted once by
`LiquidFilter.jsx`) **only** on Chromium builds that support
`backdrop-filter: url()`. Safari, Firefox and anyone asking for reduced
transparency get opaque surfaces instead. Glass is limited to the navbar, modals
and product cards; everything else is solid.

## Project layout

```
src/
  components/        Navbar, Footer, GlassPanel, Turnstile, EmailGate, ui/ (Modal, states)
  components/account/ Overview, Purchases, SeCoin, Security, Settings tabs
  context/           Theme, Auth, Account
  config/            site.js (copy, categories), secoin.js (economics)
  lib/               supabase client, captcha, secoin RPC helpers, validation rules
  pages/             route components
supabase/
  migrations/        numbered SQL migrations (single source of schema truth)
  functions/         Edge Functions + shared http helpers
tests/
  unit/              Vitest suites (routes, RPC contract, rules, guard rails)
  sql/               psql security suite + supabase stub
```
