import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { supabase } from '../lib/supabase.js';
import { KNOWN_BADGES, normalizeBadges } from '../lib/badges.js';
import { Badge } from '../components/Badge.jsx';

const ERRORS = {
  forbidden: 'Akun ini tidak punya akses admin. Login ulang setelah hook JWT aktif.',
  user_not_found_or_unconfirmed: 'Email belum terdaftar atau belum dikonfirmasi.',
  unknown_badge: 'Badge tidak dikenal.',
};

const friendly = (msg = '') => {
  const key = Object.keys(ERRORS).find((k) => msg.includes(k));
  return key ? ERRORS[key] : 'Perubahan belum tersimpan. Coba lagi sebentar.';
};

export default function AdminBadges() {
  const { user, isAdmin, ready } = useAuth();
  const [rows, setRows] = useState([]);
  const [email, setEmail] = useState('');
  const [badge, setBadge] = useState(KNOWN_BADGES[0].id);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const { data, error: err } = await supabase.rpc('admin_badge_list');
    if (err) return setError(friendly(err.message));
    setRows((data || []).map((row) => ({ ...row, badges: normalizeBadges(row.badges) })));
  }, []);

  useEffect(() => { if (isAdmin) load(); }, [isAdmin, load]);

  if (ready && !user) return <Navigate to="/login" replace />;
  if (ready && !isAdmin) {
    return <section className="mx-auto max-w-3xl px-4 py-12"><p role="alert" className="text-[var(--accent)]">Halaman ini khusus admin.</p></section>;
  }

  async function grant(e) {
    e.preventDefault();
    setNotice(''); setError(''); setBusy(true);
    const { error: err } = await supabase.rpc('admin_badge_grant', { p_email: email.trim().toLowerCase(), p_badge: badge });
    setBusy(false);
    if (err) return setError(friendly(err.message));
    setNotice('Badge ditambahkan.');
    setEmail('');
    load();
  }

  async function revoke(row, badgeId) {
    setNotice(''); setError(''); setBusy(true);
    const { error: err } = await supabase.rpc('admin_badge_revoke', { p_user: row.user_id, p_badge: badgeId });
    setBusy(false);
    if (err) return setError(friendly(err.message));
    setNotice('Badge dicabut.');
    load();
  }

  const field = 'min-h-11 w-full rounded-xl border border-[var(--line)] bg-[var(--card)] px-3.5 py-3 text-base text-[var(--fg)]';

  return (
    <section className="mx-auto grid max-w-3xl gap-8 px-4 py-10 sm:px-6">
      <div className="grid gap-2">
        <Link to="/admin" className="text-sm underline">← Kembali ke panel admin</Link>
        <p className="text-xs uppercase tracking-[0.14em] text-[var(--muted)]">Panel admin</p>
        <h1 className="display text-[44px]">Badge</h1>
        <p className="text-sm text-[var(--muted)]">Badge tampil di profil, halaman akun, dan navbar. Setiap perubahan dicatat di log admin.</p>
      </div>

      {notice && <p role="status" className="text-sm">{notice}</p>}
      {error && <p role="alert" className="text-sm text-[var(--accent)]">{error}</p>}

      <ul className="grid gap-3">
        {rows.map((row) => (
          <li key={row.user_id} className="grid gap-3 rounded-xl border border-[var(--line)] bg-[var(--card)] p-4">
            <div className="min-w-0">
              <p className="break-all font-bold">{row.email}</p>
              <p className="text-xs text-[var(--muted)]">{row.display_name ? `${row.display_name} · ` : ''}{row.username ? `@${row.username}` : 'tanpa username'}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {row.badges.map((b) => (
                <span key={b.id} className="inline-flex items-center gap-2">
                  <Badge id={b.id} label={b.label} tone={b.tone} />
                  <button type="button" disabled={busy} onClick={() => revoke(row, b.id)} className="min-h-9 rounded-full border border-[var(--line)] px-3 text-xs font-bold disabled:opacity-50" aria-label={`Cabut badge ${b.label} dari ${row.email}`}>Cabut</button>
                </span>
              ))}
            </div>
          </li>
        ))}
        {rows.length === 0 && <li className="text-sm text-[var(--muted)]">Belum ada badge yang diberikan.</li>}
      </ul>

      <form onSubmit={grant} className="grid gap-4 rounded-2xl border border-[var(--line)] bg-[var(--card)] p-5">
        <p className="text-xs uppercase tracking-[0.14em] text-[var(--muted)]">Beri badge</p>
        <label htmlFor="badge-email" className="grid gap-1.5 text-sm font-bold">
          Email yang sudah terdaftar dan dikonfirmasi
          <input id="badge-email" type="email" inputMode="email" autoComplete="off" autoCapitalize="none" spellCheck={false} value={email} onChange={(e) => setEmail(e.target.value)} className={field} required />
        </label>
        <label htmlFor="badge-kind" className="grid gap-1.5 text-sm font-bold">
          Badge
          <select id="badge-kind" value={badge} onChange={(e) => setBadge(e.target.value)} className={field}>
            {KNOWN_BADGES.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
          </select>
        </label>
        <button type="submit" disabled={busy || !email.trim()} className="min-h-12 rounded-full bg-[var(--fg)] px-6 font-bold text-[var(--bg)] disabled:opacity-70">
          {busy ? 'Menyimpan…' : 'Beri badge'}
        </button>
      </form>
    </section>
  );
}
