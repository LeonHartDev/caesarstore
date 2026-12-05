import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useAccount } from '../context/AccountContext.jsx';
import { PageSkeleton } from '../components/ui/State.jsx';
import OverviewTab from '../components/account/OverviewTab.jsx';
import PurchasesTab from '../components/account/PurchasesTab.jsx';
import SeCoinTab from '../components/account/SeCoinTab.jsx';
import SecurityTab from '../components/account/SecurityTab.jsx';
import SettingsTab from '../components/account/SettingsTab.jsx';

const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'purchases', label: 'Purchases' },
  { id: 'secoin', label: 'SeCoin' },
  { id: 'security', label: 'Security' },
  { id: 'settings', label: 'Settings' },
];

export default function Account() {
  const { user, ready, emailVerified, displayName, avatarUrl } = useAuth();
  const { balance } = useAccount();
  const { tab: tabParam } = useParams();
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const tab = TABS.some((item) => item.id === tabParam) ? tabParam : 'overview';

  useEffect(() => {
    if (ready && !user) {
      navigate(`/sign-in?next=${encodeURIComponent(location.pathname + location.search)}`, { replace: true });
    }
  }, [ready, user, location, navigate]);

  const selectTab = (id) => {
    navigate(id === 'overview' ? '/account' : `/account/${id}${params.toString() ? `?${params}` : ''}`, { replace: true });
    setParams(params, { replace: true });
  };

  const initialTopUp = useMemo(() => {
    const amount = Number(params.get('amount'));
    return Number.isFinite(amount) && amount >= 10 ? amount : null;
  }, [params]);

  if (!ready) {
    return <section className="container section"><PageSkeleton rows={3} /></section>;
  }
  if (!user) return <Navigate to="/sign-in" replace />;

  return (
    <section className="container section">
      <div className="account-layout">
        <aside className="account-side">
          <div className="identity">
            <span className="identity-avatar">
              {avatarUrl ? <img src={avatarUrl} alt="" /> : (displayName || 'A').slice(0, 1).toUpperCase()}
            </span>
            <div style={{ minWidth: 0 }}>
              <strong>{displayName}</strong>
              <span>{user.email}</span>
              <div style={{ marginTop: 4, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {emailVerified
                  ? <span className="badge badge--ok">Email verified</span>
                  : <span className="badge badge--warn">Email not verified</span>}
              </div>
            </div>
          </div>

          <nav className="account-tabs" role="tablist" aria-label="Account sections" aria-orientation="vertical">
            {TABS.map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                id={`tab-${item.id}`}
                aria-selected={tab === item.id}
                aria-controls={`panel-${item.id}`}
                className="account-tab"
                onClick={() => selectTab(item.id)}
              >
                {item.label}
                {item.id === 'secoin' && balance !== null && (
                  <span className="mono" style={{ opacity: 0.7, fontSize: 11 }}>{balance} SC</span>
                )}
              </button>
            ))}
          </nav>

          <div className="panel" style={{ display: 'grid', gap: 6 }}>
            <span className="eyebrow">Need help?</span>
            <Link to="/support" className="btn btn--quiet btn--sm" style={{ justifySelf: 'start' }}>Support & FAQ</Link>
            <Link to="/privacy" className="btn btn--quiet btn--sm" style={{ justifySelf: 'start' }}>Privacy policy</Link>
          </div>
        </aside>

        <div
          role="tabpanel"
          id={`panel-${tab}`}
          aria-labelledby={`tab-${tab}`}
          className="stack-lg"
          style={{ minWidth: 0 }}
        >
          {tab === 'overview' && <OverviewTab onNavigate={selectTab} />}
          {tab === 'purchases' && <PurchasesTab />}
          {tab === 'secoin' && <SeCoinTab initialAmount={initialTopUp} />}
          {tab === 'security' && <SecurityTab />}
          {tab === 'settings' && <SettingsTab />}
        </div>
      </div>
    </section>
  );
}

