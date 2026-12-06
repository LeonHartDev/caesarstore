# Migrations

Files run in filename order (`tests/run-db-tests.mjs` sorts by name).

| File | Purpose |
| --- | --- |
| `0000_prod_reconcile.sql` | Bridges the legacy prototype schema on the live project (`virscqjtbesydsyudgrs`) to the repo schema. No-op on a fresh database. |
| `0001_init.sql` | Core schema: profiles, products, orders, grants, RLS policies. |
| `0001_products_final.sql` | Normalises prototype leftovers after `0001_init` (release_number nullable, is_active default/not null, stale `secoin_price` guard). |
| `20261205090000_auth_roles.sql` | `user_roles`, admin helpers, `custom_access_token_hook`. |
| `20261205095000_account_profiles.sql` | Profile update surface (`account_*` RPCs, username rules). |
| `20261205100000_secoin_ledger.sql` | SeCoin ledger, wallet locks, balance RPCs. |
| `20261206150000_upgrade_accounts_secoin.sql` | Security layer (captcha, rate limits, security log), payment orders, vouchers, checkout, reviews, wishlists, admin analytics. |

## Live lineage note

The live database was migrated through the Supabase connector, which caps a
single migration payload at roughly 11 KB. The last file above (~41 KB) was
therefore applied in four sequential chunks:

1. security core (functions, captcha/rate-limit/security-log/app_config, products grants)
2. payment flows (payment orders, top-up, mark-paid, vouchers)
3. checkout, prompts, reviews, wishlists, sessions
4. account scrub, admin dashboard/ledger/adjust/refund, order status, seeds

Each chunk ran in its own transaction and only contains `create or replace` /
`if not exists` / idempotent DML, so re-running the consolidated file on the
same database is safe. The resulting schema was verified against a local clone
built from this repo: 26 tables, 30 routines, 27 policies, 169 columns.
