import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { supabase } from '../lib/supabase.js';
import { fetchUserBadges } from '../lib/badges.js';
import { Badge } from './Badge.jsx';

export default function AccountAccess() {
  const { user, isAdmin, ready, signOut } = useAuth();
  const [avatar, setAvatar] = useState(null);
  const [topBadge, setTopBadge] = useState(null);

  useEffect(() => {
    let live = true;
    if (!user) { setAvatar(null); setTopBadge(null); return undefined; }
    // Dimuat ulang saat profil disimpan, supaya foto baru langsung tampil di header
    const load = () => supabase.from('profiles').select('avatar_url').eq('id', user.id).maybeSingle().then(({ data }) => { if (live) setAvatar(data?.avatar_url || null); });
    load();
    fetchUserBadges(supabase, user.id).then((rows) => { if (live) setTopBadge(rows[0] || null); });
    window.addEventListener('caesar:profile-updated', load);
    return () => { live = false; window.removeEventListener('caesar:profile-updated', load); };
  }, [user]);

  if (!ready) return null;

  if (!user) {
    return (
      <div className="auth-cluster">
        <Link to="/login" className="btn-ghost btn-compact">Masuk</Link>
        <Link to="/daftar" className="btn-solid btn-compact">Daftar</Link>
      </div>
    );
  }

  return (
    <div className="auth-cluster">
      {isAdmin && <Link to="/admin" className="btn-ghost btn-compact">Admin</Link>}
      <Link to="/akun" className="btn-ghost btn-compact">
        {avatar && <img src={avatar} alt="" width={26} height={26} className="account-avatar-small" />}
        Akun
        {topBadge && <Badge id={topBadge.id} label={topBadge.label} tone={topBadge.tone} className="badge-nav" />}
      </Link>
      <button type="button" className="btn-ghost btn-compact" onClick={signOut}>Keluar</button>
    </div>
  );
}
