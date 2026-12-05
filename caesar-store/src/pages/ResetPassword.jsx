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
  const field = 'font-[inherit] min-h-11 rounded-xl border border-[var(--line)] bg-[var(--card)] px-3.5 py-3 text-base font-normal text-[var(--fg)]';

  return (
    <section className="mx-auto grid max-w-md place-items-center px-4 py-12">
      <div className="grid w-full gap-5 rounded-2xl border border-[var(--line)] bg-[var(--card)] p-6 sm:p-8">
        <p className="text-xs uppercase tracking-[0.14em] text-[var(--muted)]">Password baru</p>
        <h1 className="display text-[44px]">Atur password</h1>

        {status === 'checking' && <p className="text-[var(--muted)]">Memeriksa tautan…</p>}
        {status === 'invalid' && (
          <>
            <p role="alert" className="text-[var(--accent)]">Tautan tidak valid atau sudah kedaluwarsa.</p>
            <Link to="/lupa-password" className="font-bold underline">Minta tautan baru</Link>
          </>
        )}
        {status === 'done' && <p role="status" className="text-base">Password sudah diubah. Mengalihkan…</p>}
        {status === 'ready' && (
          <form onSubmit={onSubmit} noValidate className="grid gap-5">
            <label htmlFor="pw" className="grid gap-1.5 text-sm font-bold">
              Password baru (minimal {MIN_PASSWORD} karakter)
              <input id="pw" type="password" autoComplete="new-password" enterKeyHint="next" value={pw} onChange={(e) => setPw(e.target.value)} className={field} />
              {pw && <span className="text-xs font-normal text-[var(--muted)]">Kekuatan: {STRENGTH_LABELS[score]}</span>}
            </label>
            <label htmlFor="pw2" className="grid gap-1.5 text-sm font-bold">
              Ulangi password
              <input id="pw2" type="password" autoComplete="new-password" enterKeyHint="go" value={confirm} onChange={(e) => setConfirm(e.target.value)} className={field} />
            </label>
            {error && <p role="alert" className="text-sm text-[var(--accent)]">{error}</p>}
            <button type="submit" disabled={busy} className="min-h-12 rounded-full bg-[var(--fg)] px-6 font-bold text-[var(--bg)] disabled:opacity-70">
              {busy ? 'Menyimpan…' : 'Simpan password'}
            </button>
          </form>
        )}
      </div>
    </section>
  );
}
