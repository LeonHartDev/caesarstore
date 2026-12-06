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
      <form onSubmit={onSubmit} noValidate className="panel grid w-full gap-5 p-6 sm:p-8">
        <h1 className="display text-[44px]">Masuk</h1>

        <label htmlFor="email" className="field-label">
          Email
          <input id="email" name="email" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false}
            enterKeyHint="next" value={email} onChange={(e) => setEmail(e.target.value)} className="field" />
        </label>

        <label htmlFor="password" className="field-label">
          Password
          <input id="password" name="password" type="password" autoComplete="current-password" enterKeyHint="go"
            value={password} onChange={(e) => setPassword(e.target.value)} className="field" />
        </label>

        <div className="flex justify-end">
          <Link to="/lupa-password" className="text-link text-sm">Lupa password?</Link>
        </div>

        {error && <p role="alert" className="error">{error}</p>}
        {unconfirmed && (
          <button type="button" onClick={resend} className="btn-ghost">
            Kirim ulang email konfirmasi
          </button>
        )}

        <button type="submit" disabled={busy} className="btn-solid btn-block">
          {busy ? 'Memproses…' : 'Masuk'}
        </button>

        <p className="text-sm muted">
          Belum punya akun? <Link to="/daftar" className="link-target font-bold text-[var(--fg)] underline">Daftar</Link>
        </p>
      </form>
    </section>
  );
}
