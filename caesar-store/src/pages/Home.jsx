import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Panel from '../components/Panel.jsx';
import ProductCard from '../components/ProductCard.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { supabase } from '../lib/supabase.js';
import { AI_MODELS } from '../config/contact.js';

const PHOTO = 'https://files.catbox.moe/w0rdfp.jpg';
const LATEST = 4;
const MODEL_LIST = `${AI_MODELS.slice(0, -1).join(', ')}, dan ${AI_MODELS[AI_MODELS.length - 1]}`;

export default function Home() {
  const { user } = useAuth();
  const [products, setProducts] = useState(null);

  useEffect(() => {
    let alive = true;
    supabase
      .from('products')
      .select('id,slug,name,category,price,image_url,release_number,ai_models')
      .eq('is_active', true)
      .order('release_number', { ascending: false })
      .limit(LATEST)
      .then(({ data, error }) => { if (alive) setProducts(error ? false : data || []); });
    return () => { alive = false; };
  }, []);

  return (
    <div className="section container home-page">
      <Panel as="section" className="home-hero" aria-labelledby="hero-title">
        <div className="home-copy">
          <h1 id="hero-title" className="display">Ide lebih cepat.<br />Hasil lebih baik.</h1>
          <p className="home-description">Temukan prompt AI siap pakai untuk membantu pekerjaan dan ide kreatifmu.</p>
          <div className="home-actions">
            <Link to="/katalog" className="btn-solid">Jelajahi katalog</Link>
            <Link to={user ? '/akun' : '/daftar'} className="btn-ghost">{user ? 'Akun saya' : 'Buat akun'}</Link>
          </div>
          <p className="home-models">Cocok untuk {MODEL_LIST}.</p>
        </div>
        <div className="home-image">
          <img src={PHOTO} alt="" width={960} height={1200} fetchpriority="high" />
        </div>
      </Panel>

      <section aria-labelledby="terbaru" className={products === null ? 'loading-slot' : undefined}>
        <div className="section-head">
          <h2 id="terbaru" className="display">Terbaru di katalog</h2>
          <Link to="/katalog" className="text-link">Lihat semua produk</Link>
        </div>
        {products === null && <p className="muted" role="status">Memuat produk terbaru…</p>}
        {products === false && <p className="error">Produk terbaru belum bisa dimuat. <Link to="/katalog">Buka katalog</Link>.</p>}
        {products?.length === 0 && <p className="muted">Belum ada produk. Katalog terisi saat produk pertama rilis.</p>}
        {products?.length > 0 && (
          <div className="grid-cards home-grid">
            {products.map((p) => <ProductCard key={p.id} product={p} />)}
          </div>
        )}
      </section>
    </div>
  );
}
