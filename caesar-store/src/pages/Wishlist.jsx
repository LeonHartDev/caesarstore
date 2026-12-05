import { useEffect, useState } from 'react';
import { useWishlist } from '../hooks/useWishlist.js';
import { supabase } from '../lib/supabase.js';
import ProductCard from '../components/ProductCard.jsx';
import { CardSkeleton, EmptyState } from '../components/ui/State.jsx';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

const FIELD = 'id,slug,name,category,price,secoin_price,description,preview_text,image_url,sales_count';

export default function Wishlist() {
  const { user, ready } = useAuth();
  const { ids, ready: wishReady } = useWishlist();
  const [products, setProducts] = useState(null);

  useEffect(() => {
    if (!wishReady) return undefined;
    if (!user || ids.size === 0) {
      setProducts([]);
      return undefined;
    }
    let alive = true;
    supabase
      .from('products')
      .select(FIELD)
      .in('id', [...ids])
      .eq('is_active', true)
      .then(({ data }) => { if (alive) setProducts(data ?? []); });
    return () => { alive = false; };
  }, [wishReady, user, ids]);

  if (!ready) return null;

  if (!user) {
    return (
      <section className="container section">
        <EmptyState
          title="Sign in to see your wishlist"
          action={<Link to="/sign-in?next=/wishlist" className="btn btn--solid btn--sm">Sign in</Link>}
        >
          Saved packs follow your account across devices.
        </EmptyState>
      </section>
    );
  }

  return (
    <section className="container section">
      <div className="section-head">
        <div>
          <p className="eyebrow">Saved</p>
          <h1 className="h1">Wishlist</h1>
          <p>Packs you bookmarked. Nothing here reserves stock — prompts are unlimited.</p>
        </div>
      </div>

      {products === null && (
        <div className="grid-cards">{[0, 1, 2].map((i) => <CardSkeleton key={i} />)}</div>
      )}
      {products?.length === 0 && (
        <EmptyState
          title="Nothing saved yet"
          action={<Link to="/catalog" className="btn btn--sm">Browse catalog</Link>}
        >
          Tap “Save to wishlist” on any product.
        </EmptyState>
      )}
      {products?.length > 0 && (
        <div className="grid-cards">
          {products.map((product) => <ProductCard key={product.id} product={product} />)}
        </div>
      )}
    </section>
  );
}
