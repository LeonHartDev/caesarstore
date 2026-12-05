import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../../lib/supabase.js';
import { loadPurchases } from '../../lib/library.js';
import { formatSeCoin } from '../../config/secoin.js';
import { formatDate, rupiah } from '../../config/site.js';
import { rupiahFor } from '../../config/secoin.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useAccount } from '../../context/AccountContext.jsx';
import { Skeleton } from '../ui/State.jsx';
import EmailGate from '../EmailGate.jsx';

export default function OverviewTab({ onNavigate }) {
  const { user, emailVerified, avatarUrl, displayName } = useAuth();
  const { balance, purchasedIds } = useAccount();
  const [latest, setLatest] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    if (!user) return undefined;
    loadPurchases(user.id).then(({ rows }) => {
      if (!alive) return;
      setLatest(rows[0] ?? null);
      setLoading(false);
    });
    return () => { alive = false; };
  }, [user, purchasedIds.size]);

  return (
    <>
      <div className="section-head" style={{ marginBottom: 0 }}>
        <div>
          <p className="eyebrow">Overview</p>
          <h1 className="h2" style={{ fontSize: 'clamp(26px, 3.6vw, 40px)' }}>Hello, {displayName}</h1>
          <p>Your balance, library and account health at a glance.</p>
        </div>
      </div>

      {!emailVerified && <EmailGate />}

      <div className="stat-grid">
        <div className="stat">
          <span className="stat-label">SeCoin balance</span>
          <strong>{balance === null ? '—' : formatSeCoin(balance)}</strong>
          <span className="muted">worth {rupiah(rupiahFor(balance ?? 0))}</span>
          <button type="button" className="btn btn--sm" onClick={() => onNavigate('secoin')}>Top up</button>
        </div>
        <div className="stat">
          <span className="stat-label">Purchases</span>
          <strong>{purchasedIds.size}</strong>
          <span className="muted">packs in your library</span>
          <button type="button" className="btn btn--sm" onClick={() => onNavigate('purchases')}>Open library</button>
        </div>
        <div className="stat">
          <span className="stat-label">Last purchase</span>
          {loading ? <Skeleton width={120} height={24} /> : (
            <>
              <strong style={{ fontSize: 18 }}>{latest?.product?.name ?? 'None yet'}</strong>
              <span className="muted">{latest ? formatDate(latest.created_at) : 'Buy your first pack'}</span>
            </>
          )}
          <Link to="/catalog" className="btn btn--sm">Browse catalog</Link>
        </div>
      </div>

      <div className="panel stack">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <div>
            <p className="eyebrow">Profile</p>
            <h2 className="h3">Keep your details current</h2>
          </div>
          <span className="identity-avatar" style={{ width: 48, height: 48, fontSize: 18 }}>
            {avatarUrl ? <img src={avatarUrl} alt="" /> : displayName.slice(0, 1).toUpperCase()}
          </span>
        </div>
        <div className="list">
          <div className="list-row"><span className="muted">Email</span><strong style={{ wordBreak: 'break-all' }}>{user.email}</strong></div>
          <div className="list-row"><span className="muted">Verification</span><span className={`badge ${emailVerified ? 'badge--ok' : 'badge--warn'}`}>{emailVerified ? 'Verified' : 'Pending'}</span></div>
          <div className="list-row"><span className="muted">User ID</span><span className="mono truncated">{user.id}</span></div>
        </div>
        <div className="row">
          <button type="button" className="btn btn--sm" onClick={() => onNavigate('settings')}>Edit profile</button>
          <button type="button" className="btn btn--quiet btn--sm" onClick={() => onNavigate('security')}>Security</button>
        </div>
      </div>
    </>
  );
}
