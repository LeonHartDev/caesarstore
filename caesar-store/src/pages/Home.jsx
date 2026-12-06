import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase, isSupabaseConfigured } from '../lib/supabase.js';
import { DEMO_PRODUCTS } from '../config/demo.js';
import { AI_MODELS, CATEGORIES, rupiah } from '../config/site.js';
import { SECOIN_RUPIAH } from '../config/secoin.js';
import { CardSkeleton, EmptyState, ErrorState } from '../components/ui/State.jsx';
import ProductCard from '../components/ProductCard.jsx';

const HERO_IMAGE = 'https://files.catbox.moe/w0rdfp.jpg';

const STEPS = [
  { n: '01', title: 'Top up SeCoin', body: 'Pick an amount, pay by QRIS or WhatsApp, get SeCoin when the payment clears.' },
  { n: '02', title: 'Buy a pack', body: 'One click with your balance. No subscription, no card details, no upsell.' },
  { n: '03', title: 'Read the prompt', body: 'The full prompt unlocks in your account the moment the order is paid.' },
];

export default function Home() {
  const [products, setProducts] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setProducts([...DEMO_PRODUCTS].sort((a, b) => b.sales_count - a.sales_count).slice(0, 3));
      return undefined;
    }
    let alive = true;
    supabase
      .from('products')
      .select('id,slug,name,category,price,secoin_price,description,preview_text,image_url,sales_count')
      .eq('is_active', true)
      .order('sales_count', { ascending: false })
      .limit(3)
      .then(({ data, error: err }) => {
        if (!alive) return;
        if (err) setError('The catalog could not load right now.');
        else setProducts(data ?? []);
      });
    return () => { alive = false; };
  }, []);

  return (
    <>
      <section className="container hero">
        <div className="hero-copy">
          <p className="eyebrow">Prompt store · No. 001</p>
          <h1 className="h1">
            Prompts that
            <br />
            <span className="accent">do the work.</span>
          </h1>
          <p className="lead">
            Tested prompt packs for ChatGPT, Claude, Gemini and more. Written by humans,
            priced in SeCoin, delivered the second you pay.
          </p>
          <div className="row">
            <Link to="/catalog" className="btn btn--solid">Browse the catalog</Link>
            <Link to="/sign-up" className="btn btn--ghost">Create an account</Link>
          </div>
          <p className="muted" style={{ fontSize: 13, margin: 0 }}>
            1 SeCoin = {rupiah(SECOIN_RUPIAH)} · Secure checkout · Instant access
          </p>
        </div>
        <figure className="hero-image" style={{ margin: 0 }}>
          <img src={HERO_IMAGE} alt="Caêsâr prompt collection" fetchpriority="high" />
          <figcaption>New drops every month</figcaption>
        </figure>
      </section>

      <div className="marquee-wrap" aria-hidden="true" style={{ marginTop: 56 }}>
        <div className="marquee-track">
          {[...AI_MODELS, ...AI_MODELS].map((model, index) => (
            <span key={`${model}-${index}`} className="marquee-item">
              {model}<span> —</span>
            </span>
          ))}
        </div>
      </div>

      <section className="container section">
        <div className="section-head">
          <div>
            <p className="eyebrow">Best sellers</p>
            <h2 className="h2">Start with what works</h2>
            <p>The packs customers finish using first.</p>
          </div>
          <Link to="/catalog" className="btn btn--ghost btn--sm">All products</Link>
        </div>

        {error && <ErrorState>{error}</ErrorState>}
        {!error && products === null && (
          <div className="grid-cards">
            {[0, 1, 2].map((i) => <CardSkeleton key={i} />)}
          </div>
        )}
        {!error && products?.length === 0 && (
          <EmptyState title="The shelves are being stocked">
            New prompt packs land soon. Create an account and you will see them first.
          </EmptyState>
        )}
        {!error && products?.length > 0 && (
          <div className="grid-cards">
            {products.map((product) => <ProductCard key={product.id} product={product} />)}
          </div>
        )}
      </section>

      <section className="container section" style={{ paddingTop: 0 }}>
        <div className="section-head">
          <div>
            <p className="eyebrow">How it works</p>
            <h2 className="h2">Three steps, no noise</h2>
          </div>
        </div>
        <div className="grid-cards" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))' }}>
          {STEPS.map((step) => (
            <div key={step.n} className="panel" style={{ display: 'grid', gap: 8 }}>
              <span className="mono muted">{step.n}</span>
              <h3 className="h3">{step.title}</h3>
              <p className="muted" style={{ margin: 0, fontSize: 14 }}>{step.body}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="container section" style={{ paddingTop: 0 }}>
        <div className="section-head">
          <div>
            <p className="eyebrow">Categories</p>
            <h2 className="h2">Find your craft</h2>
          </div>
        </div>
        <div className="row">
          {CATEGORIES.filter((c) => c.id !== 'all').map((category) => (
            <Link
              key={category.id}
              to={`/catalog?category=${category.id}`}
              className="chip chip--static"
              style={{ textDecoration: 'none', minHeight: 44 }}
            >
              {category.label}
            </Link>
          ))}
        </div>
        <p className="muted" style={{ marginTop: 24, fontSize: 14 }}>
          Every purchase writes one ledger entry — your balance is always auditable.
        </p>
      </section>
    </>
  );
}
