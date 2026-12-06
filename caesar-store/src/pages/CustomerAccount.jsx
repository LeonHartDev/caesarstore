import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useSearchParams } from 'react-router-dom';
import GlassPanel from '../components/GlassPanel.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { supabase } from '../lib/supabase.js';
import { waLink, rupiah } from '../config/contact.js';
import { MAX_TOPUP, MIN_TOPUP, SECOIN_RUPIAH, TOPUP_PRESETS, SECOIN_ENABLED } from '../config/secoin.js';
import { BadgeList } from '../components/Badge.jsx';
import { fetchUserBadges } from '../lib/badges.js';
import { mediaUrl, onImageError } from '../lib/media.js';

const tabs = ['overview', 'purchases', 'secoin', 'settings'];
function Purchases({ orders, limit }) {
  if (!orders.length) return <p>No purchases yet. <Link to="/katalog">Browse the catalog</Link>.</p>;
  return <div className="account-form">{orders.slice(0, limit).map(order => <div className="order-card" key={order.id}><strong>{order.order_items?.map(item => `${item.products?.name || 'Product'} × ${item.quantity}`).join(', ') || 'Order'}</strong><p>{new Date(order.created_at).toLocaleDateString('en-GB')} · {rupiah(order.total)} · {order.status}</p>{order.status === 'paid' && <a href={waLink(`Hello, I need access to order ${order.id}.`)}>Request access via WhatsApp</a>}</div>)}</div>;
}
export default function CustomerAccount() {
  const { user, ready } = useAuth();
  const location = useLocation();
  const [params, setParams] = useSearchParams(); const tab = tabs.includes(params.get('tab')) ? params.get('tab') : 'overview';
  const [profile, setProfile] = useState(null); const [badges, setBadges] = useState([]); const [orders, setOrders] = useState(null); const [balance, setBalance] = useState(null); const [transactions, setTransactions] = useState(null); const [error, setError] = useState('');
  const suggestedAmount = Number(params.get('amount'));
  const [amount, setAmount] = useState(Number.isInteger(suggestedAmount) && suggestedAmount >= MIN_TOPUP && suggestedAmount <= MAX_TOPUP ? suggestedAmount : MIN_TOPUP); const topupKey = useRef(null); const [busy, setBusy] = useState(false); const [request, setRequest] = useState(null);
  useEffect(() => {
    topupKey.current = null; setRequest(null);
    if (!user) return undefined; let live = true;
    Promise.all([
      supabase.from('profiles').select('display_name,username,avatar_url,banner_url').eq('id', user.id).maybeSingle(),
      supabase.from('orders').select('id,created_at,total,status,order_items(quantity,products(name))').eq('user_id', user.id).order('created_at', { ascending: false }),
      SECOIN_ENABLED ? supabase.rpc('secoin_balance') : Promise.resolve({ data: null, error: null }),
      SECOIN_ENABLED ? supabase.from('secoin_transactions').select('id,type,amount,status,created_at').eq('user_id', user.id).order('created_at', { ascending: false }) : Promise.resolve({ data: null, error: null }),
    ]).then(([p, o, b, t]) => { if (!live) return; setProfile(p.data); setOrders(o.error ? false : o.data || []); setBalance(b.error ? null : b.data); setTransactions(t.error ? false : t.data || []); if (p.error || o.error || b.error || t.error) setError('Some account data is unavailable. Please try again later.'); });
    fetchUserBadges(supabase, user.id).then((rows) => { if (live) setBadges(rows); });
    return () => { live = false; };
  }, [user?.id]);
  if (!ready) return <section className="section container">Loading account…</section>;
  if (!user) return <Navigate to="/login" state={{ from: location.pathname + location.search }} replace />;
  async function topup(e) {
    e.preventDefault(); const n = Number(amount);
    if (!SECOIN_ENABLED) return setError('SeCoin is not available yet.');
    if (!Number.isInteger(n) || n < MIN_TOPUP || n > MAX_TOPUP) { setError(`Enter between ${MIN_TOPUP} and ${MAX_TOPUP} SeCoin.`); return; }
    setBusy(true); setError('');
    if (!topupKey.current || topupKey.current.amount !== n) topupKey.current = { amount: n, id: crypto.randomUUID() };
    try {
      const { data, error: err } = await supabase.rpc('secoin_request_topup', { p_amount: n, p_request: topupKey.current.id });
      if (err) return setError('Could not create top-up request. Retry with the same amount.');
      setRequest({ id: data, amount: n });
      const history = await supabase.from('secoin_transactions').select('id,type,amount,status,created_at').eq('user_id', user.id).order('created_at', { ascending: false });
      if (!history.error) setTransactions(history.data || []);
    } catch { setError('Connection failed. Retry with the same amount.'); }
    finally { setBusy(false); }
  }
  const cover = profile?.banner_url ? mediaUrl(profile.banner_url, '') : (badges.length > 0 ? '/developer-banner.jpg' : '');
  return <section className="section container account-layout"><div><div className="profile-banner" style={{ marginBottom: 8 }}>{cover ? <img src={cover} alt="Profile banner" onError={onImageError('')} /> : <div className="profile-banner-empty">No profile banner yet.</div>}</div><p className="meta">Your account</p><div className="account-identity"><div className="account-profile-photo">{profile?.avatar_url ? <img src={profile.avatar_url} alt="Your profile" /> : <span aria-hidden="true">{(profile?.display_name || profile?.username || user.email || 'A').slice(0, 1).toUpperCase()}</span>}</div><div><strong>{profile?.display_name || profile?.username || 'Your account'}</strong>{badges.length > 0 && <BadgeList badges={badges} />}<p>{user.email}</p><Link to="/akun">Edit profile</Link></div></div><h1 className="display account-title">Hello,<br />{profile?.display_name || profile?.username || 'there'}.</h1><p className="muted">Your purchases and account, in one place.</p><div className="account-summary"><span>SeCoin balance</span><strong>{SECOIN_ENABLED && balance !== null ? `${balance} SC` : 'Unavailable'}</strong>{!SECOIN_ENABLED && <small>SeCoin is not available yet.</small>}</div><nav className="account-quick-links" aria-label="Account information"><Link to="/privacy">Privacy Policy</Link><Link to="/tentang">About Caêsâr</Link><Link to="/kontak">Contact &amp; support</Link></nav></div><div><nav className="account-tabs" aria-label="Account sections">{tabs.map(key => <button key={key} aria-current={tab === key ? 'page' : undefined} onClick={() => setParams({ tab: key })}>{key[0].toUpperCase()+key.slice(1)}{tab === key && <span className="account-tab-indicator" />}</button>)}</nav><GlassPanel className="account-panel"><div className="account-form">
    {error && <p role="alert" className="error">{error}</p>}
    {tab === 'overview' && <><h2>Overview</h2><p>{user.email}</p><p>Balance: <strong>{balance ?? 'Unavailable'} {balance !== null && 'SeCoin'}</strong></p><h3>Recent purchases</h3>{orders === false ? <p>Purchases could not be loaded.</p> : orders ? <Purchases orders={orders} limit={3} /> : <p>Loading purchases…</p>}</>}
    {tab === 'purchases' && <><h2>Purchases</h2>{orders === false ? <p>Purchases could not be loaded.</p> : orders ? <Purchases orders={orders} /> : <p>Loading purchases…</p>}</>}
    {tab === 'secoin' && <><h2>SeCoin</h2><p>Balance: <strong>{balance ?? 'Unavailable'} {balance !== null && 'SeCoin'}</strong></p><p>{SECOIN_ENABLED ? `1 SeCoin = ${rupiah(SECOIN_RUPIAH)}. Top-ups require manual payment verification.` : "SeCoin is not available yet. Please do not send payment."}</p><form className="account-form" onSubmit={topup}><label>Amount in SeCoin<input className="account-input" type="number" min={MIN_TOPUP} max={MAX_TOPUP} step="1" value={amount} onChange={e => { setAmount(e.target.value); setRequest(null); }} /></label><div className="secoin-presets">{TOPUP_PRESETS.map(n => <button type="button" className="btn-ghost" key={n} onClick={() => { setAmount(n); setRequest(null); }}>{n}</button>)}</div><p>Total: {rupiah(Number(amount) * SECOIN_RUPIAH)}</p><button className="btn-solid secoin-action" disabled={!SECOIN_ENABLED || busy || !!request}>{busy ? 'Creating request…' : 'Request top up'}</button></form>{request && <p><a className="btn-solid secoin-action" href={waLink(`Hello, I would like to top up ${request.amount} SeCoin (${rupiah(request.amount * SECOIN_RUPIAH)}). User ID: ${user.id}. Request ID: ${request.id}.`)}>Continue on WhatsApp</a></p>}<h3>Transaction history</h3>{!SECOIN_ENABLED ? <p>Transaction history will be available when SeCoin launches.</p> : transactions === null ? <p>Loading transactions…</p> : transactions === false ? <p>Transactions could not be loaded.</p> : !transactions.length ? <p>No transactions yet.</p> : transactions.map(t => <div className="order-card" key={t.id}><strong>{t.type.replace('_', ' ')} · {t.amount > 0 ? '+' : ''}{t.amount} SC</strong><p>{new Date(t.created_at).toLocaleString('en-GB')} · {t.status}</p>{t.type === 'top_up' && t.status === 'pending' && <a href={waLink(`Hello, I would like to top up ${t.amount} SeCoin (${rupiah(t.amount * SECOIN_RUPIAH)}). User ID: ${user.id}. Request ID: ${t.id}.`)}>Continue on WhatsApp</a>}</div>)}</>}
    {tab === 'settings' && <><h2>Settings</h2><p>Update your profile, avatar, theme and email preferences in the existing account editor.</p><Link to="/privacy">Privacy Policy</Link><Link className="btn-ghost" to="/akun">Open account editor</Link><Link to="/akun?tab=keamanan">Change password</Link><p>Language and account deletion are not yet available here. Contact support for help.</p><a href={waLink('Hello, I need help with my account.')}>Contact support</a><button className="btn-ghost" onClick={() => supabase.auth.signOut()}>Sign out</button></>}
  </div></GlassPanel></div></section>;
}
