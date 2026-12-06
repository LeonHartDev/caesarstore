import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { flushSync } from 'react-dom';

const ThemeContext = createContext(null);

export const THEME_KEY = 'caesar:theme';
export const THEME_PENDING_KEY = 'caesar:theme:pending';

let memoryPendingTheme = null;

export function isTheme(value) {
  return value === 'light' || value === 'dark';
}

export function readStoredTheme() {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (isTheme(saved)) return saved;
  } catch { /* private mode / blocked storage */ }
  try {
    const match = document.cookie.match(/(?:^|; )theme=(light|dark)/);
    if (match && isTheme(match[1])) return match[1];
  } catch { /* blocked cookies */ }
  return null;
}

function readInitialTheme() {
  const stored = readStoredTheme();
  if (stored) return stored;
  const attr = document.documentElement.getAttribute('data-theme');
  return isTheme(attr) ? attr : 'light';
}

function persistTheme(t) {
  if (!isTheme(t)) return;
  try {
    localStorage.setItem(THEME_KEY, t);
  } catch { /* private mode / blocked storage */ }
  try {
    const secure = typeof window !== 'undefined' && window.location?.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `theme=${t}; path=/; max-age=31536000; SameSite=Lax${secure}`;
  } catch { /* blocked cookies */ }
}

export function writeTheme(t) {
  if (!isTheme(t)) return;
  document.documentElement.setAttribute('data-theme', t);
  persistTheme(t);
}

export function markPendingTheme(t) {
  if (!isTheme(t)) return;
  memoryPendingTheme = t;
  try {
    localStorage.setItem(THEME_PENDING_KEY, t);
  } catch { /* private mode */ }
}

export function readPendingTheme() {
  try {
    const value = localStorage.getItem(THEME_PENDING_KEY);
    if (isTheme(value)) return value;
  } catch { /* private mode */ }
  return isTheme(memoryPendingTheme) ? memoryPendingTheme : null;
}

export function clearPendingTheme(expected) {
  if (!expected || memoryPendingTheme === expected) {
    memoryPendingTheme = null;
  }
  try {
    const current = localStorage.getItem(THEME_PENDING_KEY);
    if (!expected || current === expected) {
      localStorage.removeItem(THEME_PENDING_KEY);
    }
  } catch { /* private mode */ }
}

export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(readInitialTheme);

  // Keep the DOM attribute aligned even when the pre-paint inline script cannot run.
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  // Mirror theme toggles made in another open tab.
  useEffect(() => {
    const onStorage = (event) => {
      if (event.key !== THEME_KEY || !isTheme(event.newValue)) return;
      document.documentElement.setAttribute('data-theme', event.newValue);
      setTheme(event.newValue);
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // Lets any screen force a theme (e.g. syncing from the signed-in profile).
  const set = useCallback((next) => {
    if (!isTheme(next)) return;
    writeTheme(next);
    setTheme(next);
  }, []);

  // origin: { x, y } button center used for the circular reveal transition.
  const toggle = useCallback(
    (origin) => {
      const next = theme === 'dark' ? 'light' : 'dark';
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      // Persist synchronously before startViewTransition (whose callback runs async)
      // so rapid refreshes or fast profile PATCH calls never see stale storage.
      markPendingTheme(next);
      persistTheme(next);

      const applyDom = () => {
        document.documentElement.setAttribute('data-theme', next);
        setTheme(next);
      };

      if (!document.startViewTransition || reduce) {
        applyDom();
        return next;
      }

      const x = origin?.x ?? window.innerWidth / 2;
      const y = origin?.y ?? window.innerHeight / 2;
      const r = Math.hypot(
        Math.max(x, window.innerWidth - x),
        Math.max(y, window.innerHeight - y),
      );

      let transition;
      try {
        transition = document.startViewTransition(() => {
          flushSync(applyDom);
        });
      } catch {
        applyDom();
        return next;
      }

      transition.ready
        .then(() => {
          document.documentElement.animate(
            {
              clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`],
            },
            {
              duration: 250,
              easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
              pseudoElement: '::view-transition-new(root)',
            },
          );
        })
        .catch(() => {});

      return next;
    },
    [theme],
  );

  const value = useMemo(() => ({ theme, toggle, set }), [theme, toggle, set]);

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
