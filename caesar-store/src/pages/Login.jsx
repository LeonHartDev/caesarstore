import { useState } from 'react';
import { Link, Navigate, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { normalizeEmail, validateEmail } from '../lib/authRules.js';

export default function Login() {
  const { user, isAdmin, signIn, resendSignup, ready } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const destination = typeof location.state?.from === 'string' && (/^\/(account|akun|produk)(?:[/?]|$)/.test(location.state.from)) ? location.state.from : '/katalog';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [unconfirmed, setUnconfirmed] = useState(false);
  const [busy, setBusy] = useState(false);

  if (ready && user) return <Navigate to={location.state?.from ? destination : isAdmin ? '/admin' : '/katalog'} replace />;

  const onSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setUnconfirmed(false);
    const emailErr = validateEmail(email);
    if (emailErr) return setError(emailErr);
    if (!password) return setError('Isi password kamu.');

    setBusy(true);
    const { error: err } = await signIn(normalizeEmail(email), password);
    setBusy(false);
    if (err) {
      if (/email not confirmed/i.test(err.message)) {
        setUnconfirmed(true);
        return setError('Email kamu belum dikonfirmasi. Klik tautan di email konfirmasi.');
      }
      return setError('Email atau password salah.');
    }
    navigate(destination, { replace: true });
  };

  const resend = async () => {
    await resendSignup(normalizeEmail(email));
    setError('Jika email ini bisa dipakai, kami sudah mengirim ulang tautan konfirmasi.');
    setUnconfirmed(false);
  };

  return (
    <section className="mx-auto grid max-w-md place-items-center px-4 py-12">
      <form onSubmit={onSubmit} noValidate className="grid w-full gap-5 rounded-2xl border border-[var(--line)] bg-[var(--card)] p-6 sm:p-8">
        <p className="text-xs uppercase tracking-[0.14em] text-[var(--muted)]">Masuk</p>
        <h1 className="font-display text-4xl uppercase leading-none">Caêsâr</h1>

        <label htmlFor="email" className="grid gap-1.5 text-sm font-bold">
          Email
          <input id="email" name="email" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false}
            enterKeyHint="next" value={email} onChange={(e) => setEmail(e.target.value)}
            className="font-[inherit] min-h-11 rounded-xl border border-[var(--line)] bg-[var(--card)] px-3.5 py-3 text-base font-normal text-[var(--fg)]" />
        </label>

        <label htmlFor="password" className="grid gap-1.5 text-sm font-bold">
          Password
          <input id="password" name="password" type="password" autoComplete="current-password" enterKeyHint="go"
            value={password} onChange={(e) => setPassword(e.target.value)}
            className="font-[inherit] min-h-11 rounded-xl border border-[var(--line)] bg-[var(--card)] px-3.5 py-3 text-base font-normal text-[var(--fg)]" />
        </label>

        <div className="flex justify-end">
          <Link to="/lupa-password" className="inline-flex min-h-11 items-center text-sm underline">Lupa password?</Link>
        </div>

        {error && <p role="alert" className="text-sm text-[var(--accent)]">{error}</p>}
        {unconfirmed && (
          <button type="button" onClick={resend} className="min-h-11 rounded-full border border-[var(--fg)] px-5 font-bold">
            Kirim ulang email konfirmasi
          </button>
        )}

        <button type="submit" disabled={busy}
          className="min-h-12 rounded-full bg-[var(--fg)] px-6 text-base font-bold text-[var(--bg)] disabled:opacity-70">
          {busy ? 'Memproses…' : 'Masuk'}
        </button>

        <p className="text-sm text-[var(--muted)]">
          Belum punya akun? <Link to="/signup" className="font-bold text-[var(--fg)] underline">Daftar</Link>
        </p>
      </form>
    </section>
  );
}
