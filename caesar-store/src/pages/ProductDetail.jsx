import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { supabase } from '../lib/supabase.js';
import { rupiah, waLink, orderMessage } from '../config/contact.js';
import { useAuth } from '../context/AuthContext.jsx';
import { SECOIN_ENABLED, SECOIN_CHECKOUT_ENABLED, SECOIN_RUPIAH, topupForShortfall } from '../config/secoin.js';

export default function ProductDetail() {
  const { slug } = useParams();
  const { user } = useAuth();
  const [balance, setBalance] = useState(null);
  const [checkoutError, setCheckoutError] = useState('');
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [order, setOrder] = useState(null);
  const [product, setProduct] = useState(null);
  const [state, setState] = useState('loading');

  useEffect(() => {
    let alive = true;
    setState('loading');
    supabase
      .from('products')
      .select('id,slug,name,category,price,description,preview_text,rating,image_url,release_number,ai_models' + (SECOIN_ENABLED ? ',secoin_price' : ''))
      .eq('slug', slug)
      .eq('is_active', true)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!alive) return;
        if (error) return setState('error');
        if (!data) return setState('notfound');
        setProduct(data);
        setState('ready');
      });
    return () => { alive = false; };
  }, [slug]);

  useEffect(() => {
    let alive = true;
    setBalance(null); setOrder(null); setCheckoutError('');
    if (SECOIN_ENABLED && user) supabase.rpc('secoin_balance').then(({ data, error }) => { if (alive && !error) setBalance(Number(data)); });
    return () => { alive = false; };
  }, [user?.id, slug]);

  async function checkout() {
    if (!SECOIN_ENABLED || !SECOIN_CHECKOUT_ENABLED || checkoutBusy) return;
    setCheckoutBusy(true); setCheckoutError('');
    try {
      const { data, error } = await supabase.rpc('secoin_checkout', { p_product: product.id, p_request: crypto.randomUUID() });
      if (error) { setCheckoutError('Checkout failed. Refresh your balance and try again.'); return; }
      setOrder(data);
      const result = await supabase.rpc('secoin_balance');
      if (!result.error) setBalance(Number(result.data));
    } catch { setCheckoutError('Connection failed. Please check your purchases before trying again.'); }
    finally { setCheckoutBusy(false); }
  }

  if (state === 'loading') return <section className="section container muted">Memuat produk…</section>;
  if (state === 'error') return <section className="section container error">Produk belum bisa dimuat.</section>;
  if (state === 'notfound') {
    return (
      <section className="section container">
        <h1 className="display">Produk tidak ditemukan</h1>
        <p><Link to="/katalog">Kembali ke katalog</Link></p>
      </section>
    );
  }

  return (
    <section className="section container" style={{ display: 'grid', gap: 40, gridTemplateColumns: 'minmax(0,1fr)' }}>
      <div style={{ display: 'grid', gap: 32 }}>
        <p className="meta">No. {String(product.release_number).padStart(3, '0')} · {product.category}</p>
        <h1 className="display" style={{ fontSize: 'clamp(40px, 6vw, 84px)' }}>{product.name}</h1>
        <p className="accent" style={{ fontSize: 28, fontWeight: 700, margin: 0 }}>{rupiah(product.price)}</p>
        {(product.ai_models || []).length > 0 && (
          <div>
            <p className="meta" style={{ margin: '0 0 8px' }}>Cocok untuk</p>
            {product.ai_models.map((m) => <span key={m} className="tag">{m}</span>)}
          </div>
        )}
        {product.description && <p style={{ maxWidth: '64ch', margin: 0 }}>{product.description}</p>}
        {SECOIN_ENABLED && product.secoin_price && <div className="account-form">
          <p><strong>{product.secoin_price} SeCoin</strong> · {rupiah(product.secoin_price * SECOIN_RUPIAH)} equivalent</p>
          {!SECOIN_CHECKOUT_ENABLED ? <p>SeCoin checkout is not available yet.</p> : !user ? <Link to="/login" state={{ from: `/produk/${slug}` }}>Sign in to pay with SeCoin</Link> : order ? <p>Purchase completed. <Link to="/account?tab=purchases">View purchases</Link></p> : balance === null ? <p>Balance unavailable. Please try again later.</p> : balance < product.secoin_price ? <p>Balance: {balance} SC. <Link to={`/account?tab=secoin&amount=${topupForShortfall(product.secoin_price, balance)}`}>Top up the shortfall</Link></p> : <button type="button" className="btn-ghost" disabled={checkoutBusy} onClick={checkout}>{checkoutBusy ? 'Processing…' : 'Pay with SeCoin'}</button>}
          {checkoutError && <p role="alert">{checkoutError}</p>}
        </div>}
        <div className="buy-cta">
          <a
            className="btn-solid"
            rel="noopener noreferrer"
            href={waLink(orderMessage({ name: product.name, qty: 1, total: new Intl.NumberFormat('id-ID').format(product.price) }))}
          >
            Pesan lewat WhatsApp
          </a>
          <p className="muted" style={{ fontSize: 14, margin: 0 }}>
            QRIS sedang tidak tersedia. Pembayaran diproses manual lewat WhatsApp.
          </p>
        </div>
      </div>
      {product.preview_text && (
        <div className="glass" style={{ padding: 24, borderRadius: 16 }}>
          <p className="meta">Contoh prompt</p>
          <pre style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit', margin: 0 }}>{product.preview_text}</pre>
        </div>
      )}
    </section>
  );
}
