import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { supabase } from '../lib/supabase.js';
import { validateEmail, normalizeEmail } from '../lib/authRules.js';

const RPC_ERRORS = {
  forbidden: 'Akun ini tidak punya akses admin. Pastikan hook JWT sudah aktif lalu login ulang.',
  user_not_found_or_unconfirmed: 'Email belum terdaftar atau belum dikonfirmasi. Minta orang itu daftar dan konfirmasi dulu.',
  cannot_remove_self: 'Kamu tidak bisa menghapus akses admin milikmu sendiri.',
  last_admin: 'Tidak bisa menghapus admin terakhir.',
};

const friendly = (msg = '') => {
  const key = Object.keys(RPC_ERRORS).find((k) => msg.includes(k));
  return key ? RPC_ERRORS[key] : 'Perubahan belum tersimpan. Coba lagi sebentar.';
};

export default function AdminAccess() {
  const { user, isAdmin, ready } = useAuth();
  const [admins, setAdmins] = useState([]);
  const [email, setEmail] = useState('');
  const [emailErr, setEmailErr] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(null); // { userId, email }
  const [password, setPassword] = useState('');

  const load = useCallback(async () => {
    const { data, error: err } = await supabase.rpc('admin_list');
    if (err) return setError(friendly(err.message));
    setAdmins(data || []);
  }, []);

  useEffect(() => { if (isAdmin) load(); }, [isAdmin, load]);

  if (ready && !user) return <Navigate to="/login" replace />;
  if (ready && !isAdmin) {
    return <section className="mx-auto max-w-3xl px-4 py-12"><p role="alert" className="text-[var(--accent)]">Halaman ini khusus admin.</p></section>;
  }

  const addAdmin = async (e) => {
    e.preventDefault();
    setNotice(''); setError('');
    const err = validateEmail(email);
    if (err) return setEmailErr(err);
    setBusy(true);
    const { error: rpcErr } = await supabase.rpc('admin_grant', { p_email: normalizeEmail(email) });
    setBusy(false);
    if (rpcErr) return setError(friendly(rpcErr.message));
    setEmail('');
    setNotice('Admin ditambahkan.');
    load();
  };

  const revoke = async () => {
    setError('');
    if (!password) return setError('Masukkan password kamu untuk konfirmasi.');
    setBusy(true);
    // Verifikasi ulang password sebelum aksi destruktif
    const { error: authErr } = await supabase.auth.signInWithPassword({ email: user.email, password });
    if (authErr) { setBusy(false); return setError('Password salah. Akses admin tidak dihapus.'); }
    const { error: rpcErr } = await supabase.rpc('admin_revoke', { p_user: confirm.userId });
    setBusy(false);
    setPassword('');
    setConfirm(null);
    if (rpcErr) return setError(friendly(rpcErr.message));
    setNotice('Akses admin dicabut.');
    load();
  };

  const field = 'min-h-11 w-full rounded-xl border border-[var(--line)] bg-[var(--card)] px-3.5 py-3 text-base text-[var(--fg)]';

  return (
    <section className="mx-auto grid max-w-3xl gap-8 px-4 py-10 sm:px-6">
      <div className="grid gap-2">
        <Link to="/admin" className="text-sm underline">← Kembali ke produk</Link>
        <p className="text-xs uppercase tracking-[0.14em] text-[var(--muted)]">Panel admin</p>
        <h1 className="display text-[44px]">Admin</h1>
        <p className="text-sm text-[var(--muted)]">Hanya akun yang sudah terdaftar dan terkonfirmasi bisa dijadikan admin. Setiap perubahan dicatat.</p>
      </div>

      {notice && <p role="status" className="text-sm">{notice}</p>}
      {error && <p role="alert" className="text-sm text-[var(--accent)]">{error}</p>}

      <ul className="grid gap-3">
        {admins.map((a) => (
          <li key={a.user_id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--line)] bg-[var(--card)] p-4">
            <div className="min-w-0">
              <p className="break-all font-bold">{a.email}</p>
              <p className="text-xs text-[var(--muted)]">{a.username ? `@${a.username} · ` : ''}sejak {new Date(a.granted_at).toLocaleDateString('id-ID')}</p>
            </div>
            {a.user_id !== user.id && (
              <button type="button" onClick={() => { setConfirm({ userId: a.user_id, email: a.email }); setError(''); }}
                className="min-h-11 rounded-full border border-[var(--fg)] px-4 text-sm font-bold">
                Cabut akses
              </button>
            )}
            {a.user_id === user.id && <span className="text-xs text-[var(--muted)]">Kamu</span>}
          </li>
        ))}
        {admins.length === 0 && <li className="text-sm text-[var(--muted)]">Belum ada data admin.</li>}
      </ul>

      <form onSubmit={addAdmin} noValidate className="grid gap-4 rounded-2xl border border-[var(--line)] bg-[var(--card)] p-5">
        <p className="text-xs uppercase tracking-[0.14em] text-[var(--muted)]">Tambah admin</p>
        <label htmlFor="admin-email" className="grid gap-1.5 text-sm font-bold">
          Email yang sudah terdaftar dan dikonfirmasi
          <input id="admin-email" type="email" inputMode="email" autoComplete="off" autoCapitalize="none" spellCheck={false}
            value={email} onChange={(e) => { setEmail(e.target.value); setEmailErr(''); }} className={field} />
        </label>
        {emailErr && <p role="alert" className="text-sm text-[var(--accent)]">{emailErr}</p>}
        <button type="submit" disabled={busy} className="min-h-12 rounded-full bg-[var(--fg)] px-6 font-bold text-[var(--bg)] disabled:opacity-70">
          {busy ? 'Menyimpan…' : 'Tambah admin'}
        </button>
      </form>

      {confirm && (
        <div role="dialog" aria-modal="true" aria-labelledby="revoke-title"
          className="fixed inset-0 z-[90] grid place-items-end justify-items-stretch bg-black/50 sm:place-items-center sm:p-5">
          <div className="grid gap-4 rounded-t-3xl bg-[var(--card)] p-6 pb-[calc(24px+env(safe-area-inset-bottom))] sm:max-w-md sm:rounded-3xl">
            <h2 id="revoke-title" className="display text-3xl">Cabut akses?</h2>
            <p className="text-sm">Admin <strong className="break-all">{confirm.email}</strong> akan kehilangan akses. Masukkan password kamu untuk konfirmasi.</p>
            <label htmlFor="reauth" className="grid gap-1.5 text-sm font-bold">
              Password kamu
              <input id="reauth" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className={field} />
            </label>
            {error && <p role="alert" className="text-sm text-[var(--accent)]">{error}</p>}
            <div className="flex flex-wrap justify-end gap-3">
              <button type="button" onClick={() => { setConfirm(null); setPassword(''); setError(''); }} className="min-h-11 rounded-full px-5 font-bold">Batal</button>
              <button type="button" onClick={revoke} disabled={busy} className="min-h-11 rounded-full bg-[var(--accent)] px-5 font-bold text-white disabled:opacity-70">
                {busy ? 'Memproses…' : 'Cabut akses'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
