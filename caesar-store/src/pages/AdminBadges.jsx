import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import Panel from '../components/Panel.jsx';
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
    return <section className="section container"><p role="alert" className="error">Halaman ini khusus admin.</p></section>;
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

  const field = 'field';

  return (
    <section className="section container stack-lg">
      <div className="stack-sm">
        <p className="meta">Panel admin · <Link to="/admin" className="link-target underline">Kembali ke produk</Link></p>
        <h1 className="display page-title">Badge</h1>
        <p className="muted">Badge tampil di profil, halaman akun, dan navbar. Setiap perubahan dicatat di log admin.</p>
      </div>

      {notice && <p role="status" className="account-message">{notice}</p>}
      {error && <p role="alert" className="error">{error}</p>}

      <ul className="stack-sm">
        {rows.map((row) => (
          <li key={row.user_id} className="admin-row">
            <div className="admin-row-main">
              <p className="admin-row-title">{row.email}</p>
              <p className="meta">{row.display_name ? `${row.display_name} · ` : ''}{row.username ? `@${row.username}` : 'tanpa username'}</p>
            </div>
            <div className="admin-row-actions">
              {row.badges.map((b) => (
                <span key={b.id} className="badge-manage">
                  <Badge id={b.id} label={b.label} tone={b.tone} />
                  <button type="button" disabled={busy} onClick={() => revoke(row, b.id)} className="btn-ghost btn-compact" aria-label={`Cabut badge ${b.label} dari ${row.email}`}>Cabut</button>
                </span>
              ))}
            </div>
          </li>
        ))}
        {rows.length === 0 && <li className="muted">Belum ada badge yang diberikan.</li>}
      </ul>

      <Panel as="form" onSubmit={grant} className="account-panel account-form">
        <p className="meta">Beri badge</p>
        <label htmlFor="badge-email">
          Email yang sudah terdaftar dan dikonfirmasi
          <input id="badge-email" type="email" inputMode="email" autoComplete="off" autoCapitalize="none" spellCheck={false} value={email} onChange={(e) => setEmail(e.target.value)} className={field} required />
        </label>
        <label htmlFor="badge-kind">
          Badge
          <select id="badge-kind" value={badge} onChange={(e) => setBadge(e.target.value)} className={field}>
            {KNOWN_BADGES.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
          </select>
        </label>
        <button type="submit" className="btn-solid" disabled={busy || !email.trim()}>
          {busy ? 'Menyimpan…' : 'Beri badge'}
        </button>
      </Panel>
    </section>
  );
}
