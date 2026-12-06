import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { supabase } from '../lib/supabase.js';
import { formatDateTime, rupiah } from '../config/site.js';
import { formatSeCoin } from '../config/secoin.js';
import { useAuth } from '../context/AuthContext.jsx';
import GlassPanel from '../components/GlassPanel.jsx';
import { EmptyState, ErrorState, PageSkeleton, Skeleton } from '../components/ui/State.jsx';
import Modal from '../components/ui/Modal.jsx';

async function adminCall(payload) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.access_token) return { error: new Error('authentication_required') };
  const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/admin-actions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', Authorization: `Bearer ${session.access_token}` },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return { error: new Error(data.error ?? 'request_failed') };
  return { error: null, data };
}

function ReasonField({ value, onChange, label = 'Reason (audited, min 5 chars)' }) {
  return (
    <label className="field-label">
      {label}
      <input className="field" value={value} onChange={(event) => onChange(event.target.value)} minLength={5} maxLength={500} />
    </label>
  );
}

export default function Admin() {
  const { user, ready, isAdmin } = useAuth();
  const [dashboard, setDashboard] = useState(null);
  const [products, setProducts] = useState([]);
  const [topUps, setTopUps] = useState([]);
  const [ledger, setLedger] = useState([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState(null);

  const loadAll = useCallback(async () => {
    setError('');
    const [dash, prods, payments, txs] = await Promise.all([
      adminCall({ action: 'dashboard' }),
      supabase.from('products').select('id,name,slug,secoin_price,price,is_active').order('name'),
      supabase
        .from('payment_orders')
        .select('id,reference,user_id,secoin_amount,bonus_secoin,rupiah_amount,method,status,created_at')
        .eq('status', 'pending')
        .order('created_at', { ascending: true })
        .limit(50),
      supabase.rpc('admin_ledger', { p_limit: 100 }),
    ]);
    if (dash.error) {
      setError(dash.error.message === 'forbidden' ? 'forbidden' : 'The admin dashboard could not load.');
      return;
    }
    setDashboard(dash.data.result);
    setProducts(prods.data ?? []);
    setTopUps(payments.data ?? []);
    setLedger(txs.data ?? []);
  }, []);

  useEffect(() => {
    if (ready && user && isAdmin) loadAll();
  }, [ready, user, isAdmin, loadAll]);

  const run = async (payload, successMessage) => {
    setBusy(true);
    setError('');
    setNotice('');
    const { error: actionError } = await adminCall(payload);
    setBusy(false);
    if (actionError) {
      const message = actionError.message;
      setError(
        message === 'forbidden' ? 'Your admin access was rejected by the server.'
          : /not_found|unknown_reference/.test(message) ? 'That record no longer exists.'
            : /reason/.test(message) ? 'A reason of at least 5 characters is required.'
              : /insufficient/.test(message) ? 'The balance would go negative.'
                : 'The action failed. Nothing was changed.',
      );
      return false;
    }
    setNotice(successMessage);
    setDialog(null);
    await loadAll();
    return true;
  };

  const bestSellers = useMemo(() => dashboard?.best_sellers ?? [], [dashboard]);
  const series = useMemo(() => dashboard?.topups_series ?? [], [dashboard]);
  const maxSeries = Math.max(1, ...series.map((row) => Number(row.secoin)));

  if (!ready) return <section className="container section"><PageSkeleton rows={4} /></section>;
  if (!user) return <Navigate to="/sign-in?next=/admin" replace />;
  if (!isAdmin) {
    return (
      <section className="container section">
        <EmptyState title="Admins only" action={<Link to="/" className="btn btn--sm">Back home</Link>}>
          This area is not available for your account. Admin status is verified server-side on every action.
        </EmptyState>
      </section>
    );
  }

  return (
    <section className="container section">
      <div className="section-head">
        <div>
          <p className="eyebrow">Admin</p>
          <h1 className="h1">Store control</h1>
          <p>Every mutation here goes through admin-actions and is written to the audit log.</p>
        </div>
        <button type="button" className="btn btn--sm" onClick={loadAll} disabled={busy}>Refresh</button>
      </div>

      {error === 'forbidden' && <ErrorState>The server rejected your admin session. Sign in again.</ErrorState>}
      {error && error !== 'forbidden' && <div className="notice notice--accent" role="alert">{error}</div>}
      {notice && <div className="notice notice--ok" role="status">{notice}</div>}

      <div className="stat-grid">
        <div className="stat">
          <span className="stat-label">Revenue (paid orders)</span>
          <strong>{dashboard ? rupiah(dashboard.revenue_rupiah) : '—'}</strong>
          <span className="muted">all time</span>
        </div>
        <div className="stat">
          <span className="stat-label">Top-ups today</span>
          <strong>{dashboard ? formatSeCoin(dashboard.topups_today_secoin) : '—'}</strong>
          <span className="muted">SeCoin credited</span>
        </div>
        <div className="stat">
          <span className="stat-label">Purchases today</span>
          <strong>{dashboard?.purchases_today ?? '—'}</strong>
          <span className="muted">completed</span>
        </div>
        <div className="stat">
          <span className="stat-label">Customers</span>
          <strong>{dashboard?.users_total ?? '—'}</strong>
          <span className="muted">profiles</span>
        </div>
      </div>

      <div className="admin-grid">
        <GlassPanel className="admin-section">
          <div className="section-head" style={{ marginBottom: 0 }}>
            <div>
              <p className="eyebrow">Pending top-ups</p>
              <h2 className="h3">Confirm payments</h2>
            </div>
          </div>
          {topUps.length === 0 && <p className="muted" style={{ margin: 0 }}>Nothing waiting for confirmation.</p>}
          {topUps.map((order) => (
            <div key={order.id} className="list-row">
              <div style={{ minWidth: 0 }}>
                <strong className="mono" style={{ fontSize: 13 }}>{order.reference}</strong>
                <p className="muted" style={{ margin: 0, fontSize: 12 }}>
                  {rupiah(order.rupiah_amount)} · {formatSeCoin(order.secoin_amount + order.bonus_secoin)} SC · {formatDateTime(order.created_at)}
                </p>
              </div>
              <div className="row" style={{ gap: 6 }}>
                <button
                  type="button"
                  className="btn btn--sm"
                  onClick={() => setDialog({ type: 'confirm_topup', order })}
                >
                  Confirm
                </button>
              </div>
            </div>
          ))}
        </GlassPanel>

        <GlassPanel className="admin-section">
          <p className="eyebrow">Top-ups, last 7 days</p>
          <div className="bars" role="img" aria-label="SeCoin credited per day for the last seven days">
            {series.length === 0 && <Skeleton height={100} radius={10} />}
            {series.map((row) => (
              <div key={row.day} className="bar" style={{ height: `${Math.max(6, (Number(row.secoin) / maxSeries) * 100)}%` }} title={`${row.day}: ${formatSeCoin(row.secoin)} SC`} />
            ))}
          </div>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            {series.map((row) => (
              <span key={row.day} className="muted" style={{ fontSize: 10 }}>{new Date(row.day).toLocaleDateString('en-GB', { weekday: 'short' })}</span>
            ))}
          </div>

          <p className="eyebrow" style={{ marginTop: 8 }}>Best sellers</p>
          {bestSellers.length === 0 && <p className="muted" style={{ margin: 0 }}>No sales yet.</p>}
          {bestSellers.map((row) => (
            <div key={row.id} className="list-row">
              <span style={{ fontSize: 14 }}>{row.name}</span>
              <span className="mono" style={{ fontSize: 12 }}>{row.sales}</span>
            </div>
          ))}
        </GlassPanel>

        <GlassPanel className="admin-section">
          <p className="eyebrow">Prices</p>
          <h2 className="h3">Set SeCoin prices</h2>
          {products.map((product) => (
            <div key={product.id} className="list-row">
              <span style={{ minWidth: 0, fontSize: 14 }}>{product.name}</span>
              <div className="row" style={{ gap: 8 }}>
                <span className="mono" style={{ fontSize: 13 }}>{product.secoin_price ?? '—'}</span>
                <button type="button" className="btn btn--sm" onClick={() => setDialog({ type: 'set_price', product })}>
                  Edit
                </button>
              </div>
            </div>
          ))}
        </GlassPanel>

        <GlassPanel className="admin-section">
          <p className="eyebrow">Wallet</p>
          <h2 className="h3">Adjust a balance</h2>
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>
            Adjustments are idempotent per admin session and always audited.
          </p>
          <button type="button" className="btn btn--sm" style={{ justifySelf: 'start' }} onClick={() => setDialog({ type: 'adjust_balance' })}>
            New adjustment
          </button>
          <button type="button" className="btn btn--quiet btn--sm" style={{ justifySelf: 'start' }} onClick={() => setDialog({ type: 'refund' })}>
            Refund an order
          </button>
        </GlassPanel>
      </div>

      <div className="stack">
        <p className="eyebrow" style={{ margin: 0 }}>Ledger (latest 100)</p>
        {ledger.length === 0 && <p className="muted" style={{ margin: 0 }}>No transactions recorded.</p>}
        {ledger.length > 0 && (
          <div className="table-wrap panel" style={{ padding: 0 }}>
            <table className="table">
              <thead>
                <tr><th scope="col">When</th><th scope="col">User</th><th scope="col">Type</th><th scope="col">Amount</th><th scope="col">Reference</th></tr>
              </thead>
              <tbody>
                {ledger.map((row) => (
                  <tr key={row.id}>
                    <td>{formatDateTime(row.created_at)}</td>
                    <td className="mono" style={{ fontSize: 11 }}>{row.user_id.slice(0, 8)}…</td>
                    <td>{row.type}</td>
                    <td className="mono" style={{ textAlign: 'right' }}>{row.amount > 0 ? '+' : ''}{formatSeCoin(row.amount)}</td>
                    <td className="muted" style={{ fontSize: 11 }}>{row.reference}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {dialog?.type === 'set_price' && (
        <SetPriceModal product={dialog.product} busy={busy} onClose={() => setDialog(null)} onSubmit={run} />
      )}
      {dialog?.type === 'confirm_topup' && (
        <ReasonModal
          title={`Confirm ${dialog.order.reference}`}
          description={`Credit ${formatSeCoin(dialog.order.secoin_amount + dialog.order.bonus_secoin)} SeCoin after verifying the payment.`}
          submitLabel="Confirm payment"
          busy={busy}
          onClose={() => setDialog(null)}
          onSubmit={(reason) => run({ action: 'confirm_topup', reference: dialog.order.reference, reason }, 'Top-up confirmed.')}
        />
      )}
      {dialog?.type === 'adjust_balance' && (
        <AdjustModal busy={busy} onClose={() => setDialog(null)} onSubmit={run} />
      )}
      {dialog?.type === 'refund' && (
        <ReasonModal
          title="Refund an order"
          description="Enter the ledger reference of the purchase (e.g. checkout:<uuid>). The SeCoin returns to the buyer."
          submitLabel="Refund"
          busy={busy}
          onClose={() => setDialog(null)}
          onSubmit={(reason, reference) => run({ action: 'refund', reference, reason }, 'Refund recorded.')}
          needsReference
        />
      )}
    </section>
  );
}

function SetPriceModal({ product, busy, onClose, onSubmit }) {
  const [price, setPrice] = useState(product.secoin_price ?? '');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');

  const submit = (event) => {
    event.preventDefault();
    setError('');
    if (price !== '' && (!Number.isInteger(Number(price)) || Number(price) < 1 || Number(price) > 100000)) {
      return setError('Price must be a whole number between 1 and 100000, or empty to hide the product.');
    }
    if (reason.trim().length < 5) return setError('Write a reason of at least 5 characters.');
    onSubmit({
      action: 'set_price',
      product_id: product.id,
      secoin_price: price === '' ? null : Number(price),
      reason: reason.trim(),
    }, 'SeCoin price updated.');
    return undefined;
  };

  return (
    <Modal title={`Price · ${product.name}`} onClose={onClose} id="set-price">
      <form className="form" onSubmit={submit} noValidate>
        <label className="field-label">
          SeCoin price
          <input className="field" type="number" min={1} max={100000} value={price} onChange={(event) => setPrice(event.target.value)} />
          <span className="field-hint">Leave empty to stop selling this pack.</span>
        </label>
        <ReasonField value={reason} onChange={setReason} />
        {error && <p className="error" role="alert">{error}</p>}
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn--quiet btn--sm" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn--solid btn--sm" disabled={busy}>{busy ? 'Saving…' : 'Save price'}</button>
        </div>
      </form>
    </Modal>
  );
}

function AdjustModal({ busy, onClose, onSubmit }) {
  const [userId, setUserId] = useState('');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [doneOnce, setDoneOnce] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId.trim())) {
      return setError('Paste the full user UUID from the ledger or your support ticket.');
    }
    if (!Number.isInteger(Number(amount)) || Number(amount) === 0 || Math.abs(Number(amount)) > 100000) {
      return setError('Amount must be a non-zero whole number up to 100000.');
    }
    if (reason.trim().length < 5) return setError('Write a reason of at least 5 characters.');
    if (doneOnce) return setError('This adjustment was submitted. Close and reopen to start a new one.');
    const ok = await onSubmit({
      action: 'adjust_balance',
      user_id: userId.trim(),
      amount: Number(amount),
      reason: reason.trim(),
    }, 'Balance adjusted.');
    if (ok) setDoneOnce(true);
    return undefined;
  };

  return (
    <Modal title="Adjust a balance" onClose={onClose} id="adjust">
      <form className="form" onSubmit={submit} noValidate>
        <label className="field-label">
          User ID (UUID)
          <input className="field mono" value={userId} onChange={(event) => setUserId(event.target.value)} spellCheck={false} autoComplete="off" />
        </label>
        <label className="field-label">
          Amount in SeCoin (use - to deduct)
          <input className="field" type="number" value={amount} onChange={(event) => setAmount(event.target.value)} />
        </label>
        <ReasonField value={reason} onChange={setReason} />
        {error && <p className="error" role="alert">{error}</p>}
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn--quiet btn--sm" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn--solid btn--sm" disabled={busy}>{busy ? 'Saving…' : 'Apply adjustment'}</button>
        </div>
      </form>
    </Modal>
  );
}

function ReasonModal({ title, description, submitLabel, needsReference = false, danger = false, busy, onClose, onSubmit }) {
  const [reason, setReason] = useState('');
  const [reference, setReference] = useState('');
  const [error, setError] = useState('');

  const submit = (event) => {
    event.preventDefault();
    setError('');
    if (reason.trim().length < 5) return setError('Write a reason of at least 5 characters.');
    if (needsReference && !reference.trim()) return setError('Enter the ledger reference.');
    onSubmit(reason.trim(), reference.trim());
    return undefined;
  };

  return (
    <Modal title={title} onClose={onClose} id="reason">
      <p style={{ margin: 0, fontSize: 14 }}>{description}</p>
      <form className="form" onSubmit={submit} noValidate>
        {needsReference && (
          <label className="field-label">
            Reference
            <input className="field mono" value={reference} onChange={(event) => setReference(event.target.value)} placeholder="checkout:…" autoComplete="off" />
          </label>
        )}
        <ReasonField value={reason} onChange={setReason} />
        {error && <p className="error" role="alert">{error}</p>}
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn--quiet btn--sm" onClick={onClose}>Cancel</button>
          <button type="submit" className={`btn btn--sm ${danger ? 'btn--danger' : 'btn--solid'}`} disabled={busy}>
            {busy ? 'Working…' : submitLabel}
          </button>
        </div>
      </form>
    </Modal>
  );
}
