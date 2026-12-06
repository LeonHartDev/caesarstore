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
      <div className="panel grid w-full gap-5 p-6 sm:p-8">
        <h1 className="display text-[44px]">Atur ulang password</h1>
        {sent ? (
          <p role="status">Jika email ini terdaftar, kami sudah mengirim tautan untuk mengatur ulang password.</p>
        ) : (
          <form onSubmit={onSubmit} noValidate className="grid gap-5">
            <label htmlFor="email" className="field-label">
              Email akun
              <input id="email" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" enterKeyHint="send"
                value={email} onChange={(e) => { setEmail(e.target.value); setError(''); }} className="field" />
            </label>
            {error && <p role="alert" className="error">{error}</p>}
            <button type="submit" disabled={busy} className="btn-solid btn-block">
              {busy ? 'Memproses…' : 'Kirim tautan'}
            </button>
          </form>
        )}
        <Link to="/login" className="text-link text-sm">Kembali ke masuk</Link>
      </div>
    </section>
  );
}
