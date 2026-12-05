import { useCallback, useEffect, useState } from 'react';
import GlassPanel from './GlassPanel.jsx';
import { supabase } from '../lib/supabase.js';

export default function AdminSeCoin() {
  const [entries, setEntries] = useState(null); const [error, setError] = useState('');
  const [userId, setUserId] = useState(''); const [amount, setAmount] = useState(''); const [reason, setReason] = useState(''); const [busy, setBusy] = useState(false);
  const load = useCallback(async () => { const { data, error: err } = await supabase.rpc('secoin_admin_transactions'); if (err) setError(err.message); else { setEntries(data || []); setError(''); } }, []);
  useEffect(() => { load(); }, [load]);
  async function confirm(id) {
    const why = window.prompt('Enter payment verification details (at least 5 characters):');
    if (!why || why.trim().length < 5) return;
    setBusy(true); const { error: err } = await supabase.rpc('secoin_admin_confirm', { p_transaction: id, p_reason: why }); setBusy(false);
    if (err) setError(err.message); else await load();
  }
  async function adjust(e) {
    e.preventDefault(); setBusy(true);
    const { error: err } = await supabase.rpc('secoin_admin_adjust', { p_user: userId.trim(), p_amount: Number(amount), p_reason: reason, p_request: crypto.randomUUID() });
    setBusy(false); if (err) setError(err.message); else { setUserId(''); setAmount(''); setReason(''); await load(); }
  }
  return <GlassPanel className="account-panel"><div className="account-form"><h2>SeCoin administration</h2><p>Confirm top-ups only after independently verifying the payment. Adjustments are recorded in the audit log.</p>{error && <p role="alert" className="error">{error}</p>}<form className="account-form" onSubmit={adjust}><label>User ID<input className="field" value={userId} onChange={e => setUserId(e.target.value)} required /></label><label>Adjustment (+ or − SeCoin)<input className="field" type="number" step="1" value={amount} onChange={e => setAmount(e.target.value)} required /></label><label>Reason<input className="field" minLength={5} maxLength={500} value={reason} onChange={e => setReason(e.target.value)} required /></label><button className="btn-solid" disabled={busy}>Apply adjustment</button></form><h3>Transactions</h3>{entries === null ? <p>Loading…</p> : !entries.length ? <p>No transactions.</p> : entries.map(t => <div className="order-card" key={t.id}><strong>{t.type} · {t.amount} SC · {t.status}</strong><p>User: {t.user_id}</p><p>{new Date(t.created_at).toLocaleString('en-GB')}</p><p>Reference: {t.id}</p>{t.type === 'top_up' && t.status === 'pending' && <button disabled={busy} className="btn-ghost" onClick={() => confirm(t.id)}>Confirm payment</button>}</div>)}</div></GlassPanel>;
}
