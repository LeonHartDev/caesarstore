import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { normalizeEmail, validateEmail } from '../lib/authRules.js';

export default function ForgotPassword() {
  const { requestPasswordReset } = useAuth();
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e) => {
    e.preventDefault();
    const err = validateEmail(email);
    if (err) return setError(err);
    setBusy(true);
    await requestPasswordReset(normalizeEmail(email));
    setBusy(false);
    setSent(true); // respons generik: tidak membocorkan apakah email terdaftar
  };

  return (
    <section className="mx-auto grid max-w-md place-items-center px-4 py-12">
      <div className="grid w-full gap-5 rounded-2xl border border-[var(--line)] bg-[var(--card)] p-6 sm:p-8">
        <p className="text-xs uppercase tracking-[0.14em] text-[var(--muted)]">Lupa password</p>
        <h1 className="display text-[44px]">Atur ulang</h1>
        {sent ? (
          <p role="status" className="text-base">Jika email ini terdaftar, kami sudah mengirim tautan untuk mengatur ulang password.</p>
        ) : (
          <form onSubmit={onSubmit} noValidate className="grid gap-5">
            <label htmlFor="email" className="grid gap-1.5 text-sm font-bold">
              Email akun
              <input id="email" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" enterKeyHint="send"
                value={email} onChange={(e) => { setEmail(e.target.value); setError(''); }}
                className="font-[inherit] min-h-11 rounded-xl border border-[var(--line)] bg-[var(--card)] px-3.5 py-3 text-base font-normal text-[var(--fg)]" />
            </label>
            {error && <p role="alert" className="text-sm text-[var(--accent)]">{error}</p>}
            <button type="submit" disabled={busy} className="min-h-12 rounded-full bg-[var(--fg)] px-6 font-bold text-[var(--bg)] disabled:opacity-70">
              {busy ? 'Memproses…' : 'Kirim tautan'}
            </button>
          </form>
        )}
        <Link to="/login" className="text-sm underline">Kembali ke masuk</Link>
      </div>
    </section>
  );
}
