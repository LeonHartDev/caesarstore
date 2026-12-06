import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { supabase, isSupabaseConfigured } from '../lib/supabase.js';
import { DEMO_PRODUCTS } from '../config/demo.js';
import { AI_MODELS, CATEGORIES, SORTS } from '../config/site.js';
import ProductCard from '../components/ProductCard.jsx';
import { CardSkeleton, EmptyState, ErrorState } from '../components/ui/State.jsx';

const PER_PAGE = 9;
const FIELD = 'id,slug,name,category,price,secoin_price,description,preview_text,image_url,sales_count,created_at';

export default function Catalog() {
  const [params, setParams] = useSearchParams();
  const [products, setProducts] = useState(null);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);

  const category = params.get('category') ?? 'all';
  const model = params.get('model') ?? 'all';
  const sort = params.get('sort') ?? 'new';
  const q = (params.get('q') ?? '').trim().toLowerCase();

  useEffect(() => {
    setError('');
    if (!isSupabaseConfigured) {
      setProducts(DEMO_PRODUCTS);
      return undefined;
    }
    let alive = true;
    supabase
      .from('products')
      .select(FIELD)
      .eq('is_active', true)
      .order('created_at', { ascending: false })
      .then(({ data, error: err }) => {
        if (!alive) return;
        if (err) setError('The catalog could not load. Please try again.');
        else setProducts(data ?? []);
      });
    return () => { alive = false; };
  }, []);

  const counts = useMemo(() => {
    const base = { all: products?.length ?? 0 };
    (products ?? []).forEach((product) => {
      base[product.category] = (base[product.category] ?? 0) + 1;
    });
    return base;
  }, [products]);

  const filtered = useMemo(() => {
    const list = (products ?? []).filter((product) => (
      (category === 'all' || product.category === category)
      && (model === 'all' || (product.ai_models ?? []).includes(model))
      && (!q || product.name.toLowerCase().includes(q)
        || (product.description ?? '').toLowerCase().includes(q))
    ));
    const sorters = {
      new: (a, b) => new Date(b.created_at) - new Date(a.created_at),
      'price-asc': (a, b) => a.price - b.price,
      'price-desc': (a, b) => b.price - a.price,
      popular: (a, b) => (b.sales_count ?? 0) - (a.sales_count ?? 0),
    };
    return [...list].sort(sorters[sort] ?? sorters.new);
  }, [products, category, model, q, sort]);

  const pages = Math.max(1, Math.ceil(filtered.length / PER_PAGE));
  const current = Math.min(page, pages);
  const visible = filtered.slice((current - 1) * PER_PAGE, current * PER_PAGE);

  const setParam = (key, value, fallback) => {
    setPage(1);
    const next = new URLSearchParams(params);
    if (!value || value === fallback) next.delete(key);
    else next.set(key, value);
    setParams(next, { replace: true });
  };

  return (
    <section className="container section">
      <div className="section-head">
        <div>
          <p className="eyebrow">Catalog</p>
          <h1 className="h1">Prompt packs</h1>
          <p>Every pack ships with the full prompt, usage notes and example output.</p>
        </div>
        {products && (
          <span className="muted" style={{ fontWeight: 700, fontSize: 13 }}>
            {filtered.length} of {products.length} products
          </span>
        )}
      </div>

      <div className="catalog-layout">
        <aside className="filters" aria-label="Filters">
          <div className="filter-group">
            <h2 className="filter-title">Category</h2>
            <div className="chip-row chip-row--scroll">
              {CATEGORIES.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="chip"
                  aria-pressed={category === item.id}
                  onClick={() => setParam('category', item.id, 'all')}
                >
                  {item.label}
                  <span className="muted">{counts[item.id] ?? 0}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="filter-group">
            <h2 className="filter-title">AI model</h2>
            <div className="chip-row chip-row--scroll">
              <button type="button" className="chip" aria-pressed={model === 'all'} onClick={() => setParam('model', 'all', 'all')}>
                All
              </button>
              {AI_MODELS.map((name) => (
                <button
                  key={name}
                  type="button"
                  className="chip"
                  aria-pressed={model === name}
                  onClick={() => setParam('model', name, 'all')}
                >
                  {name}
                </button>
              ))}
            </div>
          </div>

          <div className="filter-group">
            <h2 className="filter-title">Sort</h2>
            <div className="chip-row">
              {SORTS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="chip"
                  aria-pressed={sort === item.id}
                  onClick={() => setParam('sort', item.id, 'new')}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {(category !== 'all' || model !== 'all' || q || sort !== 'new') && (
            <button type="button" className="btn btn--quiet btn--sm" onClick={() => { setParams({}); setPage(1); }}>
              Reset filters
            </button>
          )}
        </aside>

        <div className="stack-lg">
          {q && (
            <p className="muted" style={{ margin: 0, fontSize: 14 }}>
              Results for “{q}”. <button type="button" className="btn btn--quiet btn--sm" onClick={() => setParam('q', '', '')}>Clear</button>
            </p>
          )}
          {error && <ErrorState onRetry={() => window.location.reload()}>{error}</ErrorState>}
          {!error && products === null && (
            <div className="grid-cards">{[0, 1, 2, 3, 4, 5].map((i) => <CardSkeleton key={i} />)}</div>
          )}
          {!error && products !== null && filtered.length === 0 && (
            <EmptyState
              title="No products match these filters"
              action={<button type="button" className="btn btn--sm" onClick={() => setParams({})}>Clear filters</button>}
            >
              Try another category or model.
            </EmptyState>
          )}
          {visible.length > 0 && (
            <div className="grid-cards">
              {visible.map((product) => <ProductCard key={product.id} product={product} />)}
            </div>
          )}
          {pages > 1 && (
            <nav className="pagination" aria-label="Pagination">
              {Array.from({ length: pages }, (_, i) => i + 1).map((number) => (
                <button
                  key={number}
                  type="button"
                  className="chip"
                  aria-pressed={number === current}
                  onClick={() => { setPage(number); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
                >
                  {number}
                </button>
              ))}
            </nav>
          )}
        </div>
      </div>
    </section>
  );
}
