import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { useAuth } from './AuthContext.jsx';

// Balance and purchase state shared by the navbar, product pages and /account.
// Everything here is read-only: mutations go through RPCs / Edge Functions.
const AccountContext = createContext(null);

export function AccountProvider({ children }) {
  const { user, profileVersion } = useAuth();
  const [balance, setBalance] = useState(null);
  const [balanceError, setBalanceError] = useState('');
  const [purchasedIds, setPurchasedIds] = useState(new Set());
  const [loading, setLoading] = useState(false);
  const [version, setVersion] = useState(0);

  const refresh = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    let alive = true;
    if (!user) {
      setBalance(null);
      setBalanceError('');
      setPurchasedIds(new Set());
      return undefined;
    }
    setLoading(true);
    Promise.all([
      supabase.rpc('secoin_balance'),
      supabase.from('secoin_purchases').select('product_id'),
    ]).then(([balanceRes, purchasesRes]) => {
      if (!alive) return;
      if (balanceRes.error) {
        setBalanceError(balanceRes.error.message);
        setBalance(null);
      } else {
        setBalanceError('');
        setBalance(Number(balanceRes.data ?? 0));
      }
      setPurchasedIds(new Set((purchasesRes.data ?? []).map((row) => row.product_id)));
      setLoading(false);
    }).catch((error) => {
      if (!alive) return;
      setBalanceError(error instanceof Error ? error.message : 'balance_unavailable');
      setLoading(false);
    });
    return () => { alive = false; };
  }, [user, version, profileVersion]);

  const value = useMemo(() => ({
    balance,
    balanceError,
    loading,
    purchasedIds,
    owns: (id) => purchasedIds.has(id),
    refresh,
  }), [balance, balanceError, loading, purchasedIds, refresh]);

  return <AccountContext.Provider value={value}>{children}</AccountContext.Provider>;
}

export function useAccount() {
  return useContext(AccountContext);
}
