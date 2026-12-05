import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { supabase } from '../lib/supabase.js';
import { rupiah, waLink, orderMessage } from '../config/contact.js';

export default function ProductDetail() {
  const { slug } = useParams();
  const [product, setProduct] = useState(null);
  const [state, setState] = useState('loading');

  useEffect(() => {
    let alive = true;
    setState('loading');
    supabase
      .from('products')
      .select('id,slug,name,category,price,description,preview_text,rating,image_url,release_number,ai_models')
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
