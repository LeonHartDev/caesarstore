import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { supabase } from '../lib/supabase.js';
import { useAuth } from '../context/AuthContext.jsx';
import { validateEmail, normalizeEmail } from '../lib/authRules.js';
import Panel from '../components/Panel.jsx';
import { useDialog } from '../lib/useDialog.js';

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

function RevokeDialog({ email, password, setPassword, error, busy, onCancel, onConfirm }) {
  const ref = useRef(null);
  const cancelRef = useRef(null);
  useDialog(ref, onCancel, cancelRef);
  return (
    <div className="modal-backdrop">
      <Panel ref={ref} className="modal" role="dialog" aria-modal="true" aria-labelledby="revoke-title">
        <h2 id="revoke-title" className="display text-[28px]">Cabut akses?</h2>
        <p className="text-sm">Admin <strong className="break-all">{email}</strong> akan kehilangan akses. Masukkan password kamu untuk konfirmasi.</p>
        <label htmlFor="reauth" className="field-label">
          Password kamu
          <input id="reauth" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className="field" />
        </label>
        {error && <p role="alert" className="error">{error}</p>}
        <div className="modal-actions">
          <button ref={cancelRef} type="button" onClick={onCancel} className="btn-ghost">Batal</button>
          <button type="button" onClick={onConfirm} disabled={busy} className="btn-accent">{busy ? 'Memproses…' : 'Cabut akses'}</button>
        </div>
      </Panel>
    </div>
  );
}

export default function AdminAccess() {
  const { user, isAdmin, ready } = useAuth();
  const [admins, setAdmins] = useState(null);
  // A failed load is not an empty list: the error message stands alone instead of "Belum ada data admin."
  const [listFailed, setListFailed] = useState(false);
  const [email, setEmail] = useState('');
  const [emailErr, setEmailErr] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(null); // { userId, email }
  const [password, setPassword] = useState('');

  const load = useCallback(async () => {
    const { data, error: err } = await supabase.rpc('admin_list');
    if (err) { setError(friendly(err.message)); setAdmins([]); setListFailed(true); return; }
    setAdmins(data || []);
    setListFailed(false);
  }, []);

  useEffect(() => { if (isAdmin) load(); }, [isAdmin, load]);

  const closeConfirm = useCallback(() => { setConfirm(null); setPassword(''); setError(''); }, []);

  if (!ready) return <section className="section container"><p className="muted" role="status">Memuat…</p></section>;
  if (!user) return <Navigate to="/login" replace />;
  if (!isAdmin) {
    return (
      <section className="section container stack-lg">
        <h1 className="display page-title">Khusus admin</h1>
        <p role="alert" className="error">Halaman ini khusus admin.</p>
        <Link to="/katalog" className="text-link">Kembali ke katalog</Link>
      </section>
    );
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

  return (
    <section className="mx-auto grid max-w-3xl gap-8 px-4 py-10 sm:px-6">
      <div className="grid gap-2">
        {/* The only arrow in the interface: it points back, it is not button decoration. */}
        <Link to="/admin" className="text-link text-sm">← Kembali ke produk</Link>
        <p className="meta">Panel admin</p>
        <h1 className="display text-[44px]">Kelola admin</h1>
        <p className="text-sm muted">Hanya akun yang sudah terdaftar dan terkonfirmasi bisa dijadikan admin. Setiap perubahan dicatat.</p>
      </div>

      {notice && <p role="status" className="text-sm">{notice}</p>}
      {error && <p role="alert" className="error">{error}</p>}

      <ul className="grid gap-3">
        {admins?.map((a) => (
          <li key={a.user_id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--line)] bg-[var(--card)] p-4">
            <div className="min-w-0">
              <p className="break-all font-bold">{a.email}</p>
              <p className="text-xs text-[var(--muted)]">{a.username ? `@${a.username} · ` : ''}sejak {new Date(a.granted_at).toLocaleDateString('id-ID')}</p>
            </div>
            {a.user_id !== user.id ? (
              <button type="button" onClick={() => { setConfirm({ userId: a.user_id, email: a.email }); setError(''); }} className="btn-ghost btn-compact">
                Cabut akses
              </button>
            ) : <span className="text-xs text-[var(--muted)]">Kamu</span>}
          </li>
        ))}
        {admins === null && <li className="text-sm muted">Memuat daftar admin…</li>}
        {admins?.length === 0 && !listFailed && <li className="text-sm muted">Belum ada data admin.</li>}
      </ul>

      <form onSubmit={addAdmin} noValidate className="panel grid gap-4 p-5">
        <p className="meta">Tambah admin</p>
        <label htmlFor="admin-email" className="field-label">
          Email yang sudah terdaftar dan dikonfirmasi
          <input id="admin-email" type="email" inputMode="email" autoComplete="off" autoCapitalize="none" spellCheck={false}
            value={email} onChange={(e) => { setEmail(e.target.value); setEmailErr(''); }} className="field" />
        </label>
        {emailErr && <p role="alert" className="error">{emailErr}</p>}
        <button type="submit" disabled={busy} className="btn-solid justify-self-start">
          {busy ? 'Menyimpan…' : 'Tambah admin'}
        </button>
      </form>

      {confirm && (
        <RevokeDialog
          email={confirm.email}
          password={password}
          setPassword={setPassword}
          error={error}
          busy={busy}
          onCancel={closeConfirm}
          onConfirm={revoke}
        />
      )}
    </section>
  );
}
