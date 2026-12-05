import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { supabase } from '../lib/supabase.js';
import { rupiah, AI_MODELS } from '../config/contact.js';

const CATEGORIES = ['Semua', 'Copywriting', 'Desain', 'Coding', 'Riset', 'Produktivitas'];
const PER_PAGE = 9;

export default function Catalog() {
  const [params, setParams] = useSearchParams();
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
  const category = params.get('kategori') || 'Semua';
  const model = params.get('model') || 'Semua';
  const q = (params.get('q') || '').toLowerCase();

  useEffect(() => {
    let alive = true;
    supabase
      .from('products')
      .select('id,slug,name,category,price,preview_text,rating,image_url,release_number,ai_models')
      .eq('is_active', true)
      .order('release_number', { ascending: false })
      .then(({ data, error: err }) => {
        if (!alive) return;
        if (err) setError('Katalog belum bisa dimuat. Coba lagi sebentar.');
        else setProducts(data || []);
        setLoading(false);
      });
    return () => { alive = false; };
  }, []);

  const counts = useMemo(() => {
    const c = { Semua: products.length };
    products.forEach((p) => { c[p.category] = (c[p.category] || 0) + 1; });
    return c;
  }, [products]);

  const modelCounts = useMemo(() => {
    const c = { Semua: products.length };
    AI_MODELS.forEach((m) => { c[m] = 0; });
    products.forEach((p) => (p.ai_models || []).forEach((m) => { c[m] = (c[m] || 0) + 1; }));
    return c;
  }, [products]);

  const filtered = useMemo(
    () => products.filter((p) =>
      (category === 'Semua' || p.category === category.toLowerCase()) &&
      (model === 'Semua' || (p.ai_models || []).includes(model)) &&
      (!q || p.name.toLowerCase().includes(q))),
    [products, category, model, q],
  );

  const pages = Math.max(1, Math.ceil(filtered.length / PER_PAGE));
  const current = Math.min(page, pages);
  const slice = filtered.slice((current - 1) * PER_PAGE, current * PER_PAGE);

  const setParam = (key, value, fallback) => {
    setPage(1);
    const next = new URLSearchParams(params);
    if (value === fallback) next.delete(key); else next.set(key, value);
    setParams(next);
  };

  return (
    <section className="section container">
      <div className="catalog-heading"><div><p className="meta">KOLEKSI DIGITAL</p><h1 className="display">Katalog</h1><p className="muted">Temukan prompt yang cocok untuk kebutuhanmu.</p></div>{!loading && !error && <span className="catalog-count">{filtered.length} produk</span>}</div>
      <div className="layout-catalog">
        <aside className="catalog-filters glass">
          <div aria-label="Kategori">
            <p className="meta" style={{ margin: '0 0 8px' }}>Kategori</p>
            <div className="cat-list">
              {CATEGORIES.map((c) => (
                <button
                  key={c}
                  type="button"
                  className="cat-btn"
                  aria-pressed={category === c}
                  onClick={() => setParam('kategori', c, 'Semua')}
                >
                  <span>{c}</span>
                  <span className="badge">{counts[c] || 0}</span>
                </button>
              ))}
            </div>
          </div>
          <div aria-label="Model AI">
            <p className="meta" style={{ margin: '0 0 8px' }}>Model AI</p>
            <div className="cat-list">
              {['Semua', ...AI_MODELS].map((m) => (
                <button
                  key={m}
                  type="button"
                  className="cat-btn"
                  aria-pressed={model === m}
                  onClick={() => setParam('model', m, 'Semua')}
                >
                  <span>{m}</span>
                  <span className="badge">{modelCounts[m] || 0}</span>
                </button>
              ))}
            </div>
          </div>
        </aside>
        <div>
          {loading && <p className="muted">Memuat katalog…</p>}
          {error && <p className="error">{error}</p>}
          {!loading && !error && filtered.length === 0 && (
            <p className="muted">Belum ada produk untuk filter ini.</p>
          )}
          <motion.div layout className="grid-cards">
            <AnimatePresence mode="popLayout">
              {slice.map((p, i) => (
                <motion.div
                  key={p.id}
                  layout
                  initial={{ opacity: 0, y: 16 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.96 }}
                  transition={{ duration: 0.25, ease: 'easeOut' }}
                  whileHover={{ y: -3 }}
                  style={{ '--rot': i % 2 ? '1.5deg' : '-1.2deg' }}
                >
                  <Link to={`/produk/${p.slug}`} className="sticker glass-card" style={{ transform: 'none' }}>
                    {p.image_url ? (
                      <img src={p.image_url} alt={`Sampul ${p.name}`} loading="lazy" />
                    ) : (
                      <div style={{ aspectRatio: '4 / 3', border: '1px dashed var(--line)', display: 'grid', placeItems: 'center' }} className="meta">Tanpa gambar</div>
                    )}
                    <span className="meta">No. {String(p.release_number).padStart(3, '0')} · {p.category}</span>
                    <strong style={{ fontSize: 18 }}>{p.name}</strong>
                    {(p.ai_models || []).length > 0 && (
                      <span>{p.ai_models.map((m) => <span key={m} className="tag">{m}</span>)}</span>
                    )}
                    <span className="accent" style={{ fontWeight: 700 }}>{rupiah(p.price)}</span>
                  </Link>
                </motion.div>
              ))}
            </AnimatePresence>
          </motion.div>
          {pages > 1 && (
            <nav className="pagination" aria-label="Halaman katalog">
              {Array.from({ length: pages }, (_, i) => i + 1).map((n) => (
                <button key={n} type="button" className={n === current ? 'btn-solid' : 'btn-ghost'} style={{ padding: '6px 14px' }} aria-current={n === current ? 'page' : undefined} onClick={() => setPage(n)}>
                  {n}
                </button>
              ))}
            </nav>
          )}
        </div>
      </div>
    </section>
  );
}
