import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../../lib/supabase.js';
import { formatDateTime, rupiah, waLink, topupWhatsAppMessage } from '../../config/site.js';
import {
  MIN_TOPUP, MAX_TOPUP, TOPUP_PRESETS, SECOIN_RUPIAH, bonusFor, formatSeCoin, rupiahFor,
} from '../../config/secoin.js';
import { requestTopUp, loadLedger, loadTopUps, explainRpcError } from '../../lib/secoin.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useAccount } from '../../context/AccountContext.jsx';
import { EmptyState, Skeleton, ErrorState } from '../ui/State.jsx';
import Modal from '../ui/Modal.jsx';
import EmailGate from '../EmailGate.jsx';

const METHODS = [
  { id: 'qris', label: 'QRIS', hint: 'Scan with any Indonesian bank app' },
  { id: 'whatsapp', label: 'WhatsApp', hint: 'Send proof of transfer to support' },
];

const STATUS_BADGE = { pending: 'badge--warn', paid: 'badge--ok', expired: '', cancelled: '' };

export default function SeCoinTab({ initialAmount }) {
  const { emailVerified } = useAuth();
  const { balance, refresh } = useAccount();
  const [amount, setAmount] = useState(initialAmount ?? 50);
  const [method, setMethod] = useState('qris');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [topUps, setTopUps] = useState(null);
  const [ledger, setLedger] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [created, setCreated] = useState(null);
  const idempotency = useRef(null);

  const load = useCallback(async () => {
    setLoadError('');
    const [tops, txs] = await Promise.all([loadTopUps(), loadLedger(100)]);
    if (tops.error || txs.error) setLoadError('Your wallet history could not load.');
    setTopUps(tops.data);
    setLedger(txs.data);
  }, []);

  useEffect(() => { load(); }, [load]);

  const bonus = bonusFor(amount);
  const total = Number(amount) + bonus;
  const invalidAmount = !Number.isInteger(Number(amount)) || Number(amount) < MIN_TOPUP || Number(amount) > MAX_TOPUP;

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    if (invalidAmount) return setError(`Enter a whole number between ${MIN_TOPUP} and ${formatSeCoin(MAX_TOPUP)} SeCoin.`);
    setBusy(true);
    if (!idempotency.current) idempotency.current = crypto.randomUUID();
    try {
      const { data, error: rpcError } = await requestTopUp({
        amount: Number(amount),
        method,
        requestId: idempotency.current,
      });
      if (rpcError) {
        setError(explainRpcError(rpcError));
        return;
      }
      idempotency.current = null;
      setCreated(data);
      await load();
      refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The top-up could not start.');
    } finally {
      setBusy(false);
    }
  };

  const pendingCount = (topUps ?? []).filter((row) => row.status === 'pending').length;

  return (
    <>
      <div className="section-head" style={{ marginBottom: 0 }}>
        <div>
          <p className="eyebrow">SeCoin</p>
          <h2 className="h2" style={{ fontSize: 'clamp(24px, 3vw, 34px)' }}>Balance & top-ups</h2>
          <p>1 SeCoin = {rupiah(SECOIN_RUPIAH)}. Top-ups credit your balance after confirmation.</p>
        </div>
      </div>

      <div className="stat-grid">
        <div className="stat">
          <span className="stat-label">Current balance</span>
          <strong>{balance === null ? '—' : formatSeCoin(balance)}</strong>
          <span className="muted">SeCoin available</span>
        </div>
        <div className="stat">
          <span className="stat-label">Pending top-ups</span>
          <strong>{topUps === null ? '—' : pendingCount}</strong>
          <span className="muted">max 3 open at a time</span>
        </div>
        <div className="stat">
          <span className="stat-label">All-time topped up</span>
          <strong>
            {ledger === null ? '—' : formatSeCoin(ledger.filter((r) => r.type === 'top_up' && r.status === 'completed').reduce((sum, r) => sum + r.amount, 0))}
          </strong>
          <span className="muted">completed top-ups</span>
        </div>
      </div>

      {!emailVerified && <EmailGate compact />}

      <div className="panel stack">
        <div>
          <p className="eyebrow">New top-up</p>
          <h3 className="h3">Add SeCoin</h3>
        </div>

        {!emailVerified ? (
          <p className="muted" style={{ margin: 0, fontSize: 14 }}>Verify your email above to start a top-up.</p>
        ) : (
          <form className="form" onSubmit={submit} noValidate>
            <div className="chip-row">
              {TOPUP_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  className="chip"
                  aria-pressed={Number(amount) === preset}
                  onClick={() => setAmount(preset)}
                >
                  {preset}
                </button>
              ))}
            </div>

            <label className="field-label">
              Amount in SeCoin
              <input
                className="field"
                type="number"
                inputMode="numeric"
                min={MIN_TOPUP}
                max={MAX_TOPUP}
                step={1}
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
              />
              <span className="field-hint">
                {invalidAmount ? `Between ${MIN_TOPUP} and ${formatSeCoin(MAX_TOPUP)} SeCoin.` : (
                  <>Pay {rupiah(rupiahFor(amount))}{bonus > 0 ? ` · +${bonus} bonus SeCoin` : ''} · You receive {formatSeCoin(total)} SC</>
                )}
              </span>
            </label>

            <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
              <legend className="field-label">Payment method</legend>
              <div className="chip-row">
                {METHODS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className="chip"
                    aria-pressed={method === item.id}
                    onClick={() => setMethod(item.id)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <span className="field-hint">{METHODS.find((m) => m.id === method)?.hint}</span>
            </fieldset>

            {error && <p className="error" role="alert">{error}</p>}
            <button type="submit" className="btn btn--primary" disabled={busy || invalidAmount || pendingCount >= 3}>
              {busy ? 'Creating…' : `Create ${formatSeCoin(total)} SC top-up`}
            </button>
            {pendingCount >= 3 && (
              <span className="field-hint">You already have three open top-ups. Finish or wait for one to expire.</span>
            )}
          </form>
        )}
      </div>

      <div className="stack">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <p className="eyebrow" style={{ margin: 0 }}>Top-up requests</p>
          <button type="button" className="btn btn--quiet btn--sm" onClick={load}>Refresh</button>
        </div>
        {loadError && <ErrorState>{loadError}</ErrorState>}
        {topUps === null && <Skeleton height={70} radius={14} />}
        {topUps?.length === 0 && <EmptyState title="No top-up requests yet">Create one above to get a payment reference.</EmptyState>}
        {topUps?.map((row) => (
          <div key={row.id} className="table-row panel" style={{ display: 'grid', gap: 6 }}>
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <strong className="mono">{row.reference}</strong>
              <span className={`badge ${STATUS_BADGE[row.status] ?? ''}`}>{row.status}</span>
            </div>
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <span className="muted" style={{ fontSize: 13 }}>
                {formatDateTime(row.created_at)} · {row.method.toUpperCase()} · {rupiah(row.rupiah_amount)}
              </span>
              <span className="mono" style={{ fontSize: 13 }}>
                {formatSeCoin(row.secoin_amount)}{row.bonus_secoin ? ` + ${row.bonus_secoin}` : ''} SC
              </span>
            </div>
          </div>
        ))}
      </div>

      <div className="stack">
        <p className="eyebrow" style={{ margin: 0 }}>Ledger</p>
        {ledger === null && <Skeleton height={70} radius={14} />}
        {ledger?.length === 0 && <p className="muted" style={{ margin: 0 }}>No transactions yet.</p>}
        {ledger && ledger.length > 0 && (
          <div className="table-wrap panel" style={{ padding: 0 }}>
            <table className="table">
              <caption className="sr-only">SeCoin ledger, newest first</caption>
              <thead>
                <tr><th scope="col">Date</th><th scope="col">Type</th><th scope="col">Detail</th><th scope="col">Amount</th></tr>
              </thead>
              <tbody>
                {ledger.map((row) => (
                  <tr key={row.id}>
                    <td>{formatDateTime(row.created_at)}</td>
                    <td><span className="badge">{row.type.replace('_', ' ')}</span></td>
                    <td className="muted" style={{ fontSize: 12 }}>{row.reason ?? row.reference}</td>
                    <td className="mono" style={{ textAlign: 'right', color: row.amount > 0 ? 'var(--ok)' : 'inherit' }}>
                      {row.amount > 0 ? '+' : ''}{formatSeCoin(row.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {created && (
        <TopUpModal
          order={created}
          onClose={() => { setCreated(null); load(); refresh(); }}
        />
      )}
    </>
  );
}

function TopUpModal({ order, onClose }) {
  const { user } = useAuth();
  const [copied, setCopied] = useState(false);
  const total = order.secoin_amount + (order.bonus_secoin ?? 0);
  const qrPayload = order.qr_payload ?? '';

  const msg = topupWhatsAppMessage({
    userId: user?.id ?? '',
    reference: order.reference,
    secoin: total,
    rupiah: order.rupiah_amount,
  });

  return (
    <Modal
      title="Finish your top-up"
      onClose={onClose}
      id="topup"
      footer={<button type="button" className="btn btn--quiet btn--sm" onClick={onClose}>Done</button>}
    >
      <p style={{ margin: 0, fontSize: 14 }}>
        Pay <strong>{rupiah(order.rupiah_amount)}</strong> to receive <strong>{formatSeCoin(total)} SeCoin</strong>.
      </p>
      <div className="list-row">
        <span className="muted">Reference</span>
        <span className="row" style={{ gap: 8 }}>
          <strong className="mono">{order.reference}</strong>
          <button
            type="button"
            className="btn btn--quiet btn--sm"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(order.reference);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              } catch { setCopied(false); }
            }}
          >
            {copied ? 'Copied' : 'Copy'}
          </button>
        </span>
      </div>
      {order.expires_at && (
        <p className="muted" style={{ margin: 0, fontSize: 12 }}>
          Expires {formatDateTime(order.expires_at)}. Pay before then or create a new request.
        </p>
      )}
      {order.method === 'qris' && (
        qrPayload ? (
          <div className="qr-box">
            <img
              src={`https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(qrPayload)}`}
              alt={`QRIS payment code for ${order.reference}`}
              width={220}
              height={220}
            />
            <p className="muted" style={{ fontSize: 12, margin: 0 }}>
              Scan with your bank app, then include the reference in the payment note.
            </p>
          </div>
        ) : (
          <p className="notice">
            QRIS code is not published yet. Send the reference to support to receive the code.
          </p>
        )
      )}
      <a
        className="btn btn--solid btn--block"
        href={waLink(msg)}
        target="_blank"
        rel="noopener noreferrer"
      >
        Send proof on WhatsApp
      </a>
      <p className="muted" style={{ margin: 0, fontSize: 12 }}>
        SeCoin is credited once the payment is confirmed — never before. Keep the reference safe.
      </p>
      <Link to="/support" className="btn btn--quiet btn--sm" style={{ justifySelf: 'start' }}>Need help?</Link>
    </Modal>
  );
}
