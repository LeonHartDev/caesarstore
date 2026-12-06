import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Minimal toast queue. Rendered once per account screen so success and failure
 * are always visible instead of being swallowed by a silent catch.
 */
export function useToast() {
  const [toast, setToast] = useState(null);
  const timer = useRef(null);

  const clear = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    setToast(null);
  }, []);

  const show = useCallback((message, tone = 'ok', ms = 4000) => {
    if (!message) return;
    if (timer.current) clearTimeout(timer.current);
    setToast({ message, tone, id: Date.now() });
    timer.current = setTimeout(() => setToast(null), ms);
  }, []);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  return { toast, show, clear };
}
