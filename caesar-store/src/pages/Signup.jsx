import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { useAuth } from '../context/AuthContext.jsx';
import { supabase } from '../lib/supabase.js';
import {
  MIN_PASSWORD, normalizeEmail, validateEmail, validateUsername, passwordScore, STRENGTH_LABELS,
} from '../lib/authRules.js';

const SHAKE = { x: [0, -6, 6, -4, 4, 0] };

function Field({ label, error, children, id, hint }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      key={error || 'ok'}
      animate={error && !reduce ? SHAKE : undefined}
      transition={{ duration: 0.25 }}
      className="grid gap-1.5"
    >
      <label htmlFor={id} className="text-sm font-bold">{label}</label>
      {children}
      {hint && !error && <p className="text-xs text-[var(--muted)]">{hint}</p>}
      {error && <p role="alert" className="text-sm text-[var(--accent)]">{error}</p>}
    </motion.div>
  );
}

const inputCls = 'font-[inherit] w-full min-h-11 rounded-xl border border-[var(--line)] bg-[var(--card)] px-3.5 py-3 text-base text-[var(--fg)] focus-visible:outline-2 focus-visible:outline-[var(--accent)] focus-visible:outline-offset-2';

export default function Signup() {
  const { user, ready, signUp } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ email: '', username: '', displayName: '', password: '', confirm: '', agree: false, marketing: false, website: '' });
  const [errors, setErrors] = useState({});
  const [usernameState, setUsernameState] = useState('idle'); // idle | checking | ok | taken
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [formError, setFormError] = useState('');

  // Cek ketersediaan username dengan debounce
  useEffect(() => {
    const u = form.username.trim().toLowerCase();
    if (!u || validateUsername(u)) { setUsernameState('idle'); return undefined; }
    setUsernameState('checking');
    const t = setTimeout(async () => {
      const { data, error } = await supabase.rpc('username_available', { candidate: u });
      if (error) return setUsernameState('idle');
      setUsernameState(data ? 'ok' : 'taken');
    }, 400);
    return () => clearTimeout(t);
  }, [form.username]);

  if (ready && user) return <Navigate to="/katalog" replace />;

  const set = (k) => (e) => {
    const v = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    setForm((f) => ({ ...f, [k]: v }));
    setErrors((er) => ({ ...er, [k]: undefined }));
  };

  const validate = () => {
    const e = {};
    e.email = validateEmail(form.email);
    e.username = validateUsername(form.username.trim().toLowerCase());
    if (!e.username && usernameState === 'taken') e.username = 'Username sudah dipakai.';
    if (form.displayName.trim().length > 80) e.displayName = 'Nama tampilan maksimal 80 karakter.';
    if (form.password.length < MIN_PASSWORD) e.password = `Password minimal ${MIN_PASSWORD} karakter.`;
    if (form.password !== form.confirm) e.confirm = 'Konfirmasi password tidak sama.';
    if (!form.agree) e.agree = 'Centang persetujuan Syarat dan Kebijakan Privasi untuk melanjutkan.';
    Object.keys(e).forEach((k) => { if (!e[k]) delete e[k]; });
    return e;
  };

  const onSubmit = async (e) => {
    e.preventDefault();
    setFormError('');
    // Honeypot: bot yang mengisi field tersembunyi dianggap berhasil tanpa mengirim apa pun
    if (form.website) return setDone(true);

    const errs = validate();
    setErrors(errs);
    if (Object.keys(errs).length) {
      const first = document.querySelector('[role="alert"]');
      first?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }

    setBusy(true);
    const email = normalizeEmail(form.email);
    const { error } = await signUp(
      email,
      form.password,
      form.username.trim().toLowerCase(),
      form.displayName.trim(),
      form.marketing,
    );
    setBusy(false);

    if (error) {
      const msg = error.message || '';
      if (/invalid_username/i.test(msg)) return setErrors({ username: 'Username tidak valid.' });
      if (/profiles_username_key|duplicate key/i.test(msg)) return setErrors({ username: 'Username sudah dipakai.' });
      if (/rate limit|too many|over_email_send_rate_limit/i.test(msg)) {
        return setFormError('Terlalu banyak percobaan. Tunggu beberapa menit lalu coba lagi.');
      }
      if (/password/i.test(msg) && /short|weak|least/i.test(msg)) {
        return setErrors({ password: `Password minimal ${MIN_PASSWORD} karakter dan lebih sulit ditebak.` });
      }
      return setFormError('Pendaftaran belum berhasil. Coba lagi sebentar.');
    }

    // Respons generik: tidak membocorkan apakah email sudah terdaftar
    setDone(true);
    navigate('/cek-email', { state: { email }, replace: true });
  };

  if (done) {
    return (
      <section className="mx-auto grid max-w-md place-items-center px-4 py-16">
        <div className="w-full rounded-2xl border border-[var(--line)] bg-[var(--card)] p-7 text-center">
          <p className="text-sm font-bold text-[var(--muted)]">Cek email kamu</p>
          <p className="mt-2 text-base">Jika email ini bisa dipakai, kami sudah mengirim tautan konfirmasi.</p>
        </div>
      </section>
    );
  }

  const score = passwordScore(form.password);
  const barColors = ['bg-[var(--accent)]', 'bg-[var(--accent)]', 'bg-amber-500', 'bg-emerald-500', 'bg-emerald-600'];

  return (
    <section className="mx-auto grid max-w-md place-items-center px-4 py-12">
      <form onSubmit={onSubmit} noValidate className="grid w-full gap-5 rounded-2xl border border-[var(--line)] bg-[var(--card)] p-6 sm:p-8">
        <p className="text-xs uppercase tracking-[0.14em] text-[var(--muted)]">Daftar</p>
        <h1 className="display text-[44px]">Buat akun</h1>

        <Field id="email" label="Email" error={errors.email} hint="Pakai email aktif. Kami kirim tautan konfirmasi ke sini.">
          <input id="email" name="email" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false}
            enterKeyHint="next" className={inputCls} value={form.email} onChange={set('email')} maxLength={254} />
        </Field>

        <Field id="username" label="Username" error={errors.username}
          hint={usernameState === 'checking' ? 'Mengecek ketersediaan…' : usernameState === 'ok' ? 'Username tersedia.' : '3–20 karakter: huruf kecil, angka, garis bawah.'}>
          <input id="username" name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} enterKeyHint="next"
            className={inputCls} value={form.username} onChange={set('username')} maxLength={20} />
        </Field>

        <Field id="displayName" label="Nama tampilan (opsional)" error={errors.displayName}>
          <input id="displayName" name="name" autoComplete="name" enterKeyHint="next" className={inputCls} value={form.displayName} onChange={set('displayName')} maxLength={80} />
        </Field>

        <Field id="password" label={`Password (minimal ${MIN_PASSWORD} karakter)`} error={errors.password}>
          <input id="password" name="password" type="password" autoComplete="new-password" enterKeyHint="next" className={inputCls}
            value={form.password} onChange={set('password')} />
          <div className="mt-1 grid gap-1" aria-live="polite">
            <div className="flex h-1.5 gap-1" aria-hidden="true">
              {[0, 1, 2, 3].map((i) => (
                <span key={i} className={`flex-1 rounded-full ${i < score ? barColors[score] : 'bg-[var(--line)]'} transition-colors`} />
              ))}
            </div>
            {form.password && <p className="text-xs text-[var(--muted)]">Kekuatan: {STRENGTH_LABELS[score]}</p>}
          </div>
        </Field>

        <Field id="confirm" label="Ulangi password" error={errors.confirm}>
          <input id="confirm" name="confirm" type="password" autoComplete="new-password" enterKeyHint="go" className={inputCls}
            value={form.confirm} onChange={set('confirm')} />
        </Field>

        <div className="grid gap-3">
          <label className="flex min-h-11 items-start gap-3 text-sm">
            <input type="checkbox" className="mt-1 size-5 shrink-0" checked={form.agree} onChange={set('agree')} />
            <span>Saya setuju dengan <Link to="/tentang" className="underline">Syarat</Link> dan <Link to="/tentang" className="underline">Kebijakan Privasi</Link>.</span>
          </label>
          {errors.agree && <p role="alert" className="text-sm text-[var(--accent)]">{errors.agree}</p>}
          <label className="flex min-h-11 items-start gap-3 text-sm text-[var(--muted)]">
            <input type="checkbox" className="mt-1 size-5 shrink-0" checked={form.marketing} onChange={set('marketing')} />
            <span>Kirim saya kabar produk baru lewat email (opsional).</span>
          </label>
        </div>

        {/* Honeypot: disembunyikan dari pengguna dan pembaca layar */}
        <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
          <label>Website<input name="website" tabIndex={-1} autoComplete="off" value={form.website} onChange={set('website')} /></label>
        </div>

        {formError && <p role="alert" className="text-sm text-[var(--accent)]">{formError}</p>}

        <button type="submit" disabled={busy}
          className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-[var(--fg)] px-6 text-base font-bold text-[var(--bg)] disabled:opacity-70">
          <AnimatePresence mode="wait" initial={false}>
            {busy ? (
              <motion.span key="spin" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                className="size-5 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden="true" />
            ) : (
              <motion.span key="label" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>Buat akun</motion.span>
            )}
          </AnimatePresence>
          <span className="sr-only">{busy ? 'Memproses' : ''}</span>
        </button>

        <p className="text-sm text-[var(--muted)]">
          Sudah punya akun? <Link to="/login" className="font-bold text-[var(--fg)] underline">Masuk</Link>
        </p>
      </form>
    </section>
  );
}
