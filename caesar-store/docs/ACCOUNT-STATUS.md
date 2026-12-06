# Status implementasi akun (FASE 2 + FASE 3)

Ringkasan singkat supaya siapa pun yang melanjutkan tahu persis apa yang sudah
terpasang, apa yang terbukti, dan apa yang masih butuh tindakan manual.

## Yang sudah live

| Bagian | Status | Catatan |
| --- | --- | --- |
| Migrasi DB (self-service akun) | ✅ | Locale/display_name, trigger profil v3, FK anonimisasi, bucket `avatars` + 4 policy, `user_sessions`, `account_sessions()`, kuota captcha, `username_available()` |
| Antrean hapus akun | ✅ | `account_deletions`, RPC request/cancel/state/withdrawable, `purge_due_account_deletions`, cron `caesar-account-deletions` tiap 5 menit |
| `account-actions` | ✅ v3 | `list_sessions`, `change_password`, `revoke_all`, `delete_account`, `undo_delete` |
| `captcha-verify` | ✅ v2 | Turnstile server-side, bypass dimatikan (`ALLOW_CAPTCHA_BYPASS=false`) |
| `admin-actions` | ✅ v2 | Menjalankan RPC sebagai JWT pemanggil (service role hanya untuk lookup/audit) |
| `payments-webhook` | ✅ v3 | HMAC `x-signature: sha256=…`, dedupe `webhook:<event_id>`, peta error 404/409 |
| `send-emails` | ✅ v3 | 5 jenis email, dijaga `CRON_SECRET` bila diisi |
| `auth-hook` | ✅ v7 | **Standard Webhooks** (`webhook-id`/`-timestamp`/`-signature`, secret `v1,whsec_…`), rate limit signup + email, kirim email auth lewat Resend |
| Frontend akun | ✅ | Tab `/account/<tab>`, avatar, username, sesi, ganti password, hapus akun dengan konfirmasi `DELETE` |
| Produksi Vercel | ✅ | `dpl_8i5L22PGnqor3Q7Z9os4GTK9RZjn` (commit `044f3c5`) ter-alias ke `caesarstore.dexxdev.my.id` |

## Bukti yang dijalankan

- **Unit/komponen:** 37/37 (`npm test`), termasuk 10 uji tanda tangan + render
  email `auth-hook`.
- **Browser (FASE 3):** 36/36 — Chromium 158 menjalankan *build produksi* dengan
  backend Supabase tiruan, mencakup layout 360/412 px, semua tab, persistensi
  profil, unggah avatar (termasuk navbar), kontrak ganti password, logout,
  lupa/reset password, dan modal hapus akun.
  Jalankan: `node scripts/phase3-evidence.mjs` (lihat komentar di file untuk
  variabel lingkungan yang dibutuhkan).
- **Database:** 73/73 pemeriksaan SQL (izin, RLS, kuota, antrean hapus).
- **Smoke produksi:** `https://caesarstore.dexxdev.my.id/account` mengembalikan
  halaman sign-in dengan `?next=/account`, yaitu guard rute bekerja.
- **Data live:** 3 user/3 profil, bucket `avatars` ada dengan 4 policy,
  `account_deletions` kosong (belum ada permintaan), cron job terdaftar,
  9 RPC akun/pembayaran tersedia.

## Yang masih manual (butuh dashboard Supabase)

Connector yang dipakai agen tidak mengekspos dua pengaturan ini, jadi harus
dinyalakan lewat Dashboard → Authentication:

1. **Auth → Hooks**
   - *Before User Created* → `https://virscqjtbesydsyudgrs.supabase.co/functions/v1/auth-hook`
   - *Send Email* → URL yang sama
   - Secret untuk keduanya: `AUTH_HOOK_SECRET` (format `v1,whsec_…`) yang sudah
     tersimpan di Edge Function Secrets.
2. **Auth → Providers → Email → Password minimum length: 10**
   (frontend sudah memakai `MIN_PASSWORD = 10`, server masih 6 sampai diubah).

Catatan: saat memperbarui `site_url`/`uri_allow_list` lewat connector, Supabase
mengembalikan beberapa field opsional lain ke nilai default (`rate_limit_email_sent`,
`sms_provider`, `security_captcha_provider`). Ketiganya tidak dipakai toko ini
(SMS mati, captcha ditangani Turnstile sendiri, email dibatasi di `auth-hook` dan
di database), tetapi sebaiknya diisi ulang saat membuka dashboard.

Selama hook *Send Email* belum aktif, Supabase masih memakai SMTP bawaannya;
begitu diaktifkan, semua email auth dikirim lewat Resend sehingga
`RESEND_API_KEY` dan `EMAIL_FROM` wajib diisi.

## Variabel rahasia yang sudah diset

`SITE_URL`, `ALLOW_CAPTCHA_BYPASS=false`, `AUTH_HOOK_SECRET`,
`PAYMENT_WEBHOOK_SECRET`, `CRON_SECRET`. Belum: `RESEND_API_KEY`, `EMAIL_FROM`
(butuh akun Resend dan domain terverifikasi).

## Menjaga sumber dan deploy tetap sama

```bash
node scripts/bundle-functions.mjs          # inline _shared ke supabase/.deploy/
node scripts/function-fingerprints.mjs     # hash isi yang akan di-deploy
```

Bila hash berubah setelah deploy, artinya sumber di repo sudah berbeda dari
yang live dan perlu di-deploy ulang.
