import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { supabase } from '../lib/supabase.js';
import { SECOIN_ENABLED } from '../config/secoin.js';

export default function AccountAccess() {
  const { user, ready } = useAuth();
  const { pathname, search } = useLocation();
  const [balance, setBalance] = useState(null);
  const [avatar, setAvatar] = useState(null);
  useEffect(() => {
    let live = true;
    setBalance(null); setAvatar(null);
    if (!user) return undefined;
    Promise.all([SECOIN_ENABLED ? supabase.rpc('secoin_balance') : Promise.resolve({ data: null, error: null }), supabase.from('profiles').select('avatar_url').eq('id', user.id).maybeSingle()]).then(([wallet, profile]) => {
      if (live) { setBalance(wallet.error ? null : wallet.data); setAvatar(profile.data?.avatar_url || null); }
    });
    return () => { live = false; };
  }, [user, pathname, search]);
  return <div className="account-access">
    <Link className="secoin-pill" to={user ? '/account?tab=secoin' : '/login'} aria-label={user ? `SeCoin balance ${balance ?? 'unavailable'}` : 'Sign in to view SeCoin balance'}>SC <strong>{user ? (balance ?? '—') : '—'}</strong></Link>
    {!ready ? <span className="account-link">Account</span> : user ? <Link to="/account" className="account-link">{avatar && <img src={avatar} alt="" className="account-avatar-small" />}<span>Account</span></Link> : <Link to="/login" className="account-link">Sign in</Link>}
  </div>;
}
