import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { useAuth } from '../context/AuthContext.jsx';

// Wishlist is RLS-scoped: a row is only visible to its owner.
export function useWishlist() {
  const { user } = useAuth();
  const [ids, setIds] = useState(new Set());
  const [ready, setReady] = useState(false);

  const load = useCallback(async () => {
    if (!user) {
      setIds(new Set());
      setReady(true);
      return;
    }
    const { data } = await supabase.from('wishlists').select('product_id');
    setIds(new Set((data ?? []).map((row) => row.product_id)));
    setReady(true);
  }, [user]);

  useEffect(() => { load(); }, [load]);

  const toggle = useCallback(async (productId) => {
    if (!user) return { error: new Error('sign_in_required') };
    const has = ids.has(productId);
    setIds((prev) => {
      const next = new Set(prev);
      if (has) next.delete(productId);
      else next.add(productId);
      return next;
    });
    const { error } = has
      ? await supabase.from('wishlists').delete().eq('product_id', productId).eq('user_id', user.id)
      : await supabase.from('wishlists').insert({ product_id: productId, user_id: user.id });
    if (error) {
      await load();
      return { error };
    }
    return { error: null };
  }, [ids, load, user]);

  return { ids, ready, toggle, reload: load };
}
