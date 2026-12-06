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
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let alive = true;
    setState('loading');
    supabase
      .from('products')
      .select('id,slug,name,category,price,description,preview_text,image_url,release_number,ai_models' + (SECOIN_ENABLED ? ',secoin_price' : ''))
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
  }, [slug, reload]);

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
      if (error) { setCheckoutError('Checkout gagal. Muat ulang saldo lalu coba lagi.'); return; }
      setOrder(data);
      const result = await supabase.rpc('secoin_balance');
      if (!result.error) setBalance(Number(result.data));
    } catch { setCheckoutError('Koneksi gagal. Periksa pesananmu sebelum mencoba lagi.'); }
    finally { setCheckoutBusy(false); }
  }

  if (state === 'loading') return <section className="section container"><p className="muted" role="status">Memuat produk…</p></section>;
  if (state === 'error') {
    return (
      <section className="section container">
        <div className="state">
          <p className="error" role="alert">Produk belum bisa dimuat. Periksa koneksi lalu coba lagi.</p>
          <button type="button" className="btn-ghost" onClick={() => setReload((n) => n + 1)}>Coba lagi</button>
        </div>
      </section>
    );
  }
  if (state === 'notfound') {
    return (
      <section className="section container">
        <h1 className="display page-title">Produk tidak ditemukan</h1>
        <p>Produk ini mungkin sudah tidak dijual. <Link to="/katalog" className="text-link">Kembali ke katalog</Link>.</p>
      </section>
    );
  }

  const models = product.ai_models || [];

  return (
    <section className="section container">
      <div className="product-layout">
        {product.image_url && (
          <figure className="product-figure">
            <img src={product.image_url} alt={`Sampul ${product.name}`} width={640} height={480} fetchpriority="high" />
          </figure>
        )}
        <div className="product-info">
          <p className="meta">No. {String(product.release_number).padStart(3, '0')} · {product.category}</p>
          <h1 className="display">{product.name}</h1>
          <p className="product-price">{rupiah(product.price)}</p>
          {models.length > 0 && (
            <div>
              <p className="meta">Cocok untuk</p>
              {models.map((m) => <span key={m} className="tag">{m}</span>)}
            </div>
          )}
          {product.description && <p className="product-description">{product.description}</p>}
          {SECOIN_ENABLED && product.secoin_price && (
            <div className="account-form">
              <p><strong>{product.secoin_price} SeCoin</strong> · setara {rupiah(product.secoin_price * SECOIN_RUPIAH)}</p>
              {!SECOIN_CHECKOUT_ENABLED ? <p>Checkout dengan SeCoin belum tersedia.</p>
                : !user ? <Link to="/login" state={{ from: `/produk/${slug}` }}>Masuk untuk membayar dengan SeCoin</Link>
                : order ? <p>Pembelian berhasil. <Link to="/akun?tab=pesanan">Lihat pesanan</Link></p>
                : balance === null ? <p>Saldo belum bisa dimuat. Coba lagi sebentar.</p>
                : balance < product.secoin_price ? <p>Saldo: {balance} SC. <a href={waLink(`Halo Caêsâr, saya ingin isi ulang ${topupForShortfall(product.secoin_price, balance)} SeCoin.`)} rel="noopener noreferrer">Isi ulang lewat WhatsApp</a></p>
                : <button type="button" className="btn-ghost" disabled={checkoutBusy} onClick={checkout}>{checkoutBusy ? 'Memproses…' : 'Bayar dengan SeCoin'}</button>}
              {checkoutError && <p role="alert" className="error">{checkoutError}</p>}
            </div>
          )}
          <div className="buy-cta">
            <a
              className="btn-solid"
              rel="noopener noreferrer"
              href={waLink(orderMessage({ name: product.name, qty: 1, total: new Intl.NumberFormat('id-ID').format(product.price) }))}
            >
              Pesan lewat WhatsApp
            </a>
            <p>QRIS sedang tidak tersedia. Pembayaran diproses manual lewat WhatsApp.</p>
          </div>
        </div>
        {product.preview_text && (
          <div className="panel product-preview">
            <p className="meta">Contoh prompt</p>
            <pre>{product.preview_text}</pre>
          </div>
        )}
      </div>
    </section>
  );
}
