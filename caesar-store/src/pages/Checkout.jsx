import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { supabase } from '../lib/supabase.js';
import { rupiah, waLink } from '../config/site.js';
import { formatSeCoin, topupForShortfall } from '../config/secoin.js';
import { buyProduct, explainRpcError } from '../lib/secoin.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useAccount } from '../context/AccountContext.jsx';
import GlassPanel from '../components/GlassPanel.jsx';
import EmailGate from '../components/EmailGate.jsx';
import { ErrorState, PageSkeleton } from '../components/ui/State.jsx';

export default function Checkout() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const { user, ready, emailVerified } = useAuth();
  const { balance, owns, refresh } = useAccount();
  const [product, setProduct] = useState(null);
  const [state, setState] = useState('loading');
  const [voucher, setVoucher] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const idempotency = useRef(null);

  useEffect(() => {
    let alive = true;
    supabase
      .from('products')
      .select('id,slug,name,price,secoin_price,image_url,is_active,ai_models')
      .eq('slug', slug)
      .maybeSingle()
      .then(({ data, error: err }) => {
        if (!alive) return;
        if (err) return setState('error');
        if (!data?.is_active || !data.secoin_price) return setState('missing');
        setProduct(data);
        setState('ready');
      });
    return () => { alive = false; };
  }, [slug]);

  useEffect(() => {
    if (ready && !user) navigate(`/sign-in?next=/checkout/${slug}`, { replace: true });
  }, [ready, user, navigate, slug]);

  const shortfall = product ? Math.max((product.secoin_price ?? 0) - (balance ?? 0), 0) : 0;
  const owned = product ? owns(product.id) : false;

  const onPay = async () => {
    if (!product) return;
    setError('');
    setBusy(true);
    if (!idempotency.current) idempotency.current = crypto.randomUUID();
    try {
      const { data, error: rpcError } = await buyProduct({
        productId: product.id,
        requestId: idempotency.current,
        voucher: voucher.trim().toUpperCase(),
      });
      if (rpcError) {
        setError(explainRpcError(rpcError));
        return;
      }
      const orderId = data?.order_id;
      await refresh();
      navigate(`/account/purchases?order=${encodeURIComponent(orderId ?? '')}`, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Payment could not start. Try again.');
    } finally {
      setBusy(false);
    }
  };

  if (state === 'loading' || !ready) {
    return <section className="container section"><PageSkeleton rows={2} /></section>;
  }
  if (state === 'error') {
    return <section className="container section"><ErrorState onRetry={() => window.location.reload()}>Checkout could not load.</ErrorState></section>;
  }
  if (state === 'missing') {
    return (
      <section className="container section">
        <ErrorState>This product is not available for purchase.</ErrorState>
      </section>
    );
  }

  return (
    <section className="container section" style={{ maxWidth: 760 }}>
      <p className="eyebrow">Checkout</p>
      <h1 className="h2" style={{ marginBottom: 24 }}>Confirm your order</h1>

      {owned && (
        <div className="notice" style={{ marginBottom: 16 }}>
          You already own this pack. Open it from <Link to="/account/purchases">your purchases</Link>.
        </div>
      )}

      {user && !emailVerified && (
        <div style={{ marginBottom: 16 }}>
          <EmailGate />
        </div>
      )}

      <GlassPanel className="stack" style={{ padding: 22 }}>
        <div className="list-row">
          <div>
            <strong>{product.name}</strong>
            <p className="muted" style={{ margin: 0, fontSize: 13 }}>
              {(product.ai_models ?? []).join(' · ') || 'Prompt pack'}
            </p>
          </div>
          <strong>{rupiah(product.price)}</strong>
        </div>
        <div className="list-row">
          <span className="muted">SeCoin price</span>
          <span className="mono">{formatSeCoin(product.secoin_price)} SC</span>
        </div>
        <div className="list-row">
          <span className="muted">Your balance</span>
          <span className="mono">{balance === null ? '—' : `${formatSeCoin(balance)} SC`}</span>
        </div>
        {shortfall > 0 && (
          <div className="list-row">
            <span className="muted">Missing</span>
            <strong className="accent">{formatSeCoin(shortfall)} SC</strong>
          </div>
        )}

        <label className="field-label">
          Voucher (optional)
          <input
            className="field"
            value={voucher}
            onChange={(event) => setVoucher(event.target.value.toUpperCase())}
            placeholder="WELCOME10"
            maxLength={32}
            autoComplete="off"
          />
        </label>

        <p className="field-hint">
          A quick human check runs automatically when you press pay.
        </p>

        {error && <p className="error" role="alert">{error}</p>}

        {user && emailVerified && !owned && (
          shortfall > 0 ? (
            <Link
              to={`/account/secoin?amount=${topupForShortfall(product.secoin_price, balance ?? 0)}`}
              className="btn btn--primary btn--block"
            >
              Top up {formatSeCoin(topupForShortfall(product.secoin_price, balance ?? 0))} SC to pay
            </Link>
          ) : (
            <button type="button" className="btn btn--primary btn--block" onClick={onPay} disabled={busy}>
              {busy ? 'Processing…' : `Pay ${formatSeCoin(product.secoin_price)} SeCoin`}
            </button>
          )
        )}

        <p className="muted" style={{ fontSize: 12, margin: 0 }}>
          Balance changes only server-side. If something fails, no SeCoin leaves your wallet.
          Need help? <a href={waLink(`Hello, I need help with checkout for ${product.name}.`)} target="_blank" rel="noopener noreferrer">Message support</a>.
        </p>
      </GlassPanel>
    </section>
  );
}
