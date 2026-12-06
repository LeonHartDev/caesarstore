import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { supabase } from '../lib/supabase.js';
import { AI_MODELS } from '../config/contact.js';
import { useMediaQuery } from '../lib/useMediaQuery.js';
import ProductCard from '../components/ProductCard.jsx';

const CATEGORIES = ['Semua', 'Copywriting', 'Desain', 'Coding', 'Riset', 'Produktivitas'];
const PER_PAGE = 9;

export default function Catalog() {
  const [params, setParams] = useSearchParams();
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const isDesktop = useMediaQuery('(min-width: 1024px)');
  const category = params.get('kategori') || 'Semua';
  const model = params.get('model') || 'Semua';
  const q = (params.get('q') || '').toLowerCase();

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError('');
    supabase
      .from('products')
      .select('id,slug,name,category,price,image_url,release_number,ai_models')
      .eq('is_active', true)
      .order('release_number', { ascending: false })
      .then(({ data, error: err }) => {
        if (!alive) return;
        if (err) setError('Katalog belum bisa dimuat. Periksa koneksi lalu coba lagi.');
        else setProducts(data || []);
        setLoading(false);
      });
    return () => { alive = false; };
  }, [reload]);

  const counts = useMemo(() => {
    const c = { semua: products.length };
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
  const activeFilters = (category !== 'Semua' ? 1 : 0) + (model !== 'Semua' ? 1 : 0) + (q ? 1 : 0);

  const setParam = (key, value, fallback) => {
    setPage(1);
    const next = new URLSearchParams(params);
    if (value === fallback) next.delete(key); else next.set(key, value);
    setParams(next);
  };

  const resetFilters = () => {
    setPage(1);
    setParams(new URLSearchParams());
  };

  return (
    <section className="section container">
      <div className="section-head">
        <div>
          <h1 className="display">Katalog</h1>
          <p className="muted">{q ? `Hasil pencarian untuk “${q}”.` : 'Temukan prompt yang cocok untuk kebutuhanmu.'}</p>
        </div>
        {!loading && !error && <span className="meta">{filtered.length} produk</span>}
      </div>
      <div className="layout-catalog">
        <aside className="catalog-filters" aria-label="Filter katalog">
          <button type="button" className="btn-ghost filter-toggle" aria-expanded={filtersOpen} aria-controls="filter-groups" onClick={() => setFiltersOpen((o) => !o)}>
            Filter
            {activeFilters > 0 && <span className="badge">{activeFilters}</span>}
          </button>
          <div id="filter-groups" className="catalog-filters" hidden={!isDesktop && !filtersOpen}>
            <div className="filter-group">
              <h2 className="meta">Kategori</h2>
              <div className="cat-list">
                {CATEGORIES.map((c) => (
                  <button key={c} type="button" className="cat-btn" aria-pressed={category === c} onClick={() => setParam('kategori', c, 'Semua')}>
                    <span>{c}</span>
                    <span className="badge">{counts[c.toLowerCase()] || 0}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="filter-group">
              <h2 className="meta">Model AI</h2>
              <div className="cat-list">
                {['Semua', ...AI_MODELS].map((m) => (
                  <button key={m} type="button" className="cat-btn" aria-pressed={model === m} onClick={() => setParam('model', m, 'Semua')}>
                    <span>{m}</span>
                    <span className="badge">{modelCounts[m] || 0}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </aside>
        <div className={loading ? 'loading-slot' : undefined}>
          {loading && <p className="muted" role="status">Memuat katalog…</p>}
          {error && (
            <div className="state">
              <p className="error" role="alert">{error}</p>
              <button type="button" className="btn-ghost" onClick={() => setReload((n) => n + 1)}>Coba lagi</button>
            </div>
          )}
          {!loading && !error && products.length === 0 && (
            <div className="state"><p>Belum ada produk di katalog.</p></div>
          )}
          {!loading && !error && products.length > 0 && filtered.length === 0 && (
            <div className="state">
              <p>Tidak ada produk untuk filter ini.</p>
              <button type="button" className="btn-ghost" onClick={resetFilters}>Hapus filter</button>
            </div>
          )}
          {!loading && !error && filtered.length > 0 && (
            <div className="grid-cards">
              {slice.map((p) => <ProductCard key={p.id} product={p} />)}
            </div>
          )}
          {!loading && !error && pages > 1 && (
            <nav className="pagination" aria-label="Halaman katalog">
              {Array.from({ length: pages }, (_, i) => i + 1).map((n) => (
                <button key={n} type="button" className={n === current ? 'btn-solid' : 'btn-ghost'} aria-current={n === current ? 'page' : undefined} aria-label={`Halaman ${n}`} onClick={() => setPage(n)}>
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
