import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { supabase, isSupabaseConfigured } from '../lib/supabase.js';
import { demoProduct } from '../config/demo.js';
import { rupiah, formatDate } from '../config/site.js';
import { formatSeCoin } from '../config/secoin.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useAccount } from '../context/AccountContext.jsx';
import { useWishlist } from '../hooks/useWishlist.js';
import GlassPanel from '../components/GlassPanel.jsx';
import EmailGate from '../components/EmailGate.jsx';
import { EmptyState, ErrorState, PageSkeleton } from '../components/ui/State.jsx';

function Preview({ text, ratio }) {
  if (!text) return null;
  const visible = Math.max(80, Math.round(text.length * (ratio / 100)));
  const head = text.slice(0, visible);
  const locked = text.length > visible;
  return (
    <div className="preview-box">
      <pre className="preview-text">{head}{locked ? '…' : ''}</pre>
      {locked && <div className="preview-blur">Rest unlocks after purchase</div>}
    </div>
  );
}

export default function ProductDetail() {
  const { slug } = useParams();
  const { user, emailVerified } = useAuth();
  const { balance, owns, refresh } = useAccount();
  const wishlist = useWishlist();
  const [product, setProduct] = useState(null);
  const [reviews, setReviews] = useState([]);
  const [state, setState] = useState('loading');

  useEffect(() => {
    let alive = true;
    setState('loading');
    if (!isSupabaseConfigured) {
      const demo = demoProduct(slug);
      if (!demo) setState('missing');
      else {
        setProduct(demo);
        setState('ready');
      }
      return () => { alive = false; };
    }
    supabase
      .from('products')
      .select('id,slug,name,category,price,secoin_price,description,preview_text,preview_ratio,image_url,sales_count,is_active,created_at,ai_models,is_bundle')
      .eq('slug', slug)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!alive) return;
        if (error) return setState('error');
        if (!data || !data.is_active) return setState('missing');
        setProduct(data);
        setState('ready');
        supabase
          .from('reviews')
          .select('id,rating,body,author_label,created_at')
          .eq('product_id', data.id)
          .order('created_at', { ascending: false })
          .limit(6)
          .then(({ data: rows }) => { if (alive) setReviews(rows ?? []); });
      });
    return () => { alive = false; };
  }, [slug]);

  const wishlisted = product ? wishlist.ids.has(product.id) : false;
  const owned = product ? owns(product.id) : false;
  const enough = product?.secoin_price != null && balance != null && balance >= product.secoin_price;
  const averageRating = useMemo(() => {
    if (!reviews.length) return null;
    return (reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length).toFixed(1);
  }, [reviews]);

  if (state === 'loading') {
    return <section className="container section"><PageSkeleton rows={2} /></section>;
  }
  if (state === 'error') {
    return (
      <section className="container section">
        <ErrorState onRetry={() => window.location.reload()}>The product page could not load.</ErrorState>
      </section>
    );
  }
  if (state === 'missing') {
    return (
      <section className="container section">
        <EmptyState title="Product not found" action={<Link to="/catalog" className="btn btn--sm">Back to catalog</Link>}>
          It may have been removed or renamed.
        </EmptyState>
      </section>
    );
  }

  return (
    <section className="container section">
      <nav className="muted" aria-label="Breadcrumb" style={{ fontSize: 13, marginBottom: 18 }}>
        <Link to="/catalog" style={{ textDecoration: 'none' }}>Catalog</Link>
        <span> / </span>
        <span>{product.category}</span>
      </nav>

      <div className="product-layout">
        <div className="stack-lg">
          <div className="product-media">
            {product.image_url
              ? <img src={product.image_url} alt={`${product.name} cover`} />
              : <div className="card-img--empty" style={{ height: '100%', display: 'grid', placeItems: 'center' }}>No cover</div>}
          </div>

          <div className="stack">
            <div className="row" style={{ gap: 6 }}>
              <span className="badge">{product.category}</span>
              {product.is_bundle && <span className="badge badge--accent">Bundle</span>}
              {(product.ai_models ?? []).map((model) => <span key={model} className="tag">{model}</span>)}
            </div>
            <h1 className="h2" style={{ fontSize: 'clamp(28px, 4.4vw, 52px)' }}>{product.name}</h1>
            {averageRating && (
              <p className="muted" style={{ margin: 0, fontSize: 14 }}>
                {averageRating}/5 from {reviews.length} verified {reviews.length === 1 ? 'buyer' : 'buyers'}
                {' · '}published {formatDate(product.created_at)}
              </p>
            )}
            {product.description && <p className="lead" style={{ fontWeight: 500 }}>{product.description}</p>}
          </div>

          <div className="stack">
            <div className="section-head" style={{ marginBottom: 0 }}>
              <div>
                <p className="eyebrow">Preview</p>
                <h2 className="h3">A taste of the prompt</h2>
              </div>
            </div>
            <Preview text={product.preview_text} ratio={product.preview_ratio ?? 30} />
          </div>

          <div className="stack" id="reviews">
            <p className="eyebrow">Reviews</p>
            {reviews.length === 0 && <p className="muted" style={{ margin: 0 }}>No verified reviews yet.</p>}
            {reviews.map((review) => (
              <div key={review.id} className="panel">
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <strong>{review.author_label}</strong>
                  <span className="badge badge--ok">Verified buyer · {review.rating}/5</span>
                </div>
                <p style={{ margin: '8px 0 0', fontSize: 14 }}>{review.body}</p>
                <p className="muted" style={{ margin: '6px 0 0', fontSize: 12 }}>{formatDate(review.created_at)}</p>
              </div>
            ))}
            {owned && (
              <Link to={`/account/purchases`} className="btn btn--ghost btn--sm" style={{ justifySelf: 'start' }}>
                Write a review from your account
              </Link>
            )}
          </div>
        </div>

        <GlassPanel as="aside" className="stack product-buy" style={{ padding: 22 }} aria-label="Purchase">
          <p className="eyebrow">Price</p>
          <div className="price-line">
            <strong>{rupiah(product.price)}</strong>
            {product.secoin_price
              ? <span className="muted" style={{ fontWeight: 700 }}>{formatSeCoin(product.secoin_price)} SeCoin</span>
              : <span className="badge badge--warn">Not on sale yet</span>}
          </div>

          {owned ? (
            <div className="gate-banner" style={{ borderColor: 'var(--line-strong)', background: 'var(--card)' }}>
              <strong>You own this pack</strong>
              <p>Open it from your account to copy the full prompt.</p>
              <Link to="/account/purchases" className="btn btn--sm" style={{ justifySelf: 'start' }}>Open my purchases</Link>
            </div>
          ) : (
            <>
              {!user && (
                <div className="gate-banner" style={{ borderColor: 'var(--line-strong)', background: 'var(--card)' }}>
                  <strong>Sign in to buy</strong>
                  <p>Your library follows you across devices.</p>
                  <div className="row">
                    <Link to={`/sign-in?next=/product/${product.slug}`} className="btn btn--sm btn--solid">Sign in</Link>
                    <Link to="/sign-up" className="btn btn--sm">Create account</Link>
                  </div>
                </div>
              )}
              {user && !emailVerified && <EmailGate />}
              {user && emailVerified && product.secoin_price && (
                <>
                  {balance !== null && (
                    <p className="muted" style={{ margin: 0, fontSize: 13 }}>
                      Your balance: <strong>{formatSeCoin(balance)} SC</strong>
                    </p>
                  )}
                  {enough ? (
                    <Link to={`/checkout/${product.slug}`} className="btn btn--primary btn--block">
                      Buy with SeCoin
                    </Link>
                  ) : (
                    <Link
                      to={`/account/secoin?amount=${Math.max(product.secoin_price - (balance ?? 0), 10)}`}
                      className="btn btn--primary btn--block"
                    >
                      Top up {formatSeCoin(Math.max(product.secoin_price - (balance ?? 0), 0))} SC
                    </Link>
                  )}
                  {!enough && (
                    <p className="muted" style={{ margin: 0, fontSize: 12 }}>
                      Short of {formatSeCoin(Math.max(product.secoin_price - (balance ?? 0), 0))} SeCoin — the top-up form
                      opens with the amount filled in.
                    </p>
                  )}
                </>
              )}
              {user && emailVerified && !product.secoin_price && (
                <p className="notice">This pack is not purchasable yet. Check back soon.</p>
              )}
            </>
          )}

          <hr className="divider" />

          <div className="row" style={{ justifyContent: 'space-between' }}>
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              aria-pressed={wishlisted}
              onClick={() => (user ? wishlist.toggle(product.id) : window.location.assign('/sign-in'))}
            >
              {wishlisted ? 'Saved to wishlist' : 'Save to wishlist'}
            </button>
            <Link to="/support" className="btn btn--quiet btn--sm">Questions?</Link>
          </div>

          <ul className="muted" style={{ margin: 0, paddingLeft: 18, fontSize: 13, display: 'grid', gap: 4 }}>
            <li>Full prompt + usage notes unlocked instantly.</li>
            <li>Lifetime access from your account.</li>
            <li>Paid with SeCoin balance — no card stored.</li>
          </ul>
          {refresh && owned && (
            <button type="button" className="btn btn--quiet btn--sm" onClick={refresh}>Refresh library</button>
          )}
        </GlassPanel>
      </div>
    </section>
  );
}
