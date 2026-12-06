import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { supabase } from '../lib/supabase.js';
import { MIN_PASSWORD, passwordScore, STRENGTH_LABELS } from '../lib/authRules.js';

export default function ResetPassword() {
  const { updatePassword } = useAuth();
  const navigate = useNavigate();
  const [status, setStatus] = useState('checking'); // checking | ready | invalid | done
  const [pw, setPw] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    supabase.auth.getSession().then(({ data }) => {
      if (alive) setStatus(data.session ? 'ready' : 'invalid');
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY' && alive) setStatus('ready');
    });
    return () => { alive = false; sub.subscription.unsubscribe(); };
  }, []);

  const onSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (pw.length < MIN_PASSWORD) return setError(`Password minimal ${MIN_PASSWORD} karakter.`);
    if (pw !== confirm) return setError('Konfirmasi password tidak sama.');
    setBusy(true);
    const { error: err } = await updatePassword(pw);
    setBusy(false);
    if (err) return setError('Password belum bisa diubah. Minta tautan baru lalu coba lagi.');
    setStatus('done');
    setTimeout(() => navigate('/katalog', { replace: true }), 1200);
  };

  const score = passwordScore(pw);

  return (
    <section className="mx-auto grid max-w-md place-items-center px-4 py-12">
      <div className="panel grid w-full gap-5 p-6 sm:p-8">
        <h1 className="display text-[44px]">Atur password</h1>

        {status === 'checking' && <p className="muted" role="status">Memeriksa tautan…</p>}
        {status === 'invalid' && (
          <>
            <p role="alert" className="error">Tautan tidak valid atau sudah kedaluwarsa.</p>
            <Link to="/lupa-password" className="text-link">Minta tautan baru</Link>
          </>
        )}
        {status === 'done' && <p role="status">Password sudah diubah. Mengalihkan…</p>}
        {status === 'ready' && (
          <form onSubmit={onSubmit} noValidate className="grid gap-5">
            <label htmlFor="pw" className="field-label">
              Password baru (minimal {MIN_PASSWORD} karakter)
              <input id="pw" type="password" autoComplete="new-password" enterKeyHint="next" value={pw} onChange={(e) => setPw(e.target.value)} className="field" />
              {pw && <span className="text-xs font-normal text-[var(--muted)]">Kekuatan: {STRENGTH_LABELS[score]}</span>}
            </label>
            <label htmlFor="pw2" className="field-label">
              Ulangi password
              <input id="pw2" type="password" autoComplete="new-password" enterKeyHint="go" value={confirm} onChange={(e) => setConfirm(e.target.value)} className="field" />
            </label>
            {error && <p role="alert" className="error">{error}</p>}
            <button type="submit" disabled={busy} className="btn-solid btn-block">
              {busy ? 'Menyimpan…' : 'Simpan password'}
            </button>
          </form>
        )}
      </div>
    </section>
  );
}
