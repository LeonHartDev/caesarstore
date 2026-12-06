import { createContext, useCallback, useContext, useState } from 'react';
import { flushSync } from 'react-dom';

const ThemeContext = createContext(null);

function writeTheme(t) {
  document.documentElement.setAttribute('data-theme', t);
  // Simpan lewat cookie, bukan localStorage/sessionStorage
  document.cookie = `theme=${t}; path=/; max-age=31536000; SameSite=Lax`;
}

export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(
    () => document.documentElement.getAttribute('data-theme') || 'light',
  );

  // Lets any screen force a theme (the account settings panel syncs the profile).
  const set = useCallback((next) => {
    writeTheme(next);
    setTheme(next);
  }, []);

  // origin: { x, y } titik pusat tombol, dipakai sebagai pusat circular reveal
  const toggle = useCallback(
    (origin) => {
      const next = theme === 'dark' ? 'light' : 'dark';
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      const apply = () => {
        writeTheme(next);
        setTheme(next);
      };

      if (!document.startViewTransition || reduce) {
        apply();
        return;
      }

      const x = origin?.x ?? window.innerWidth / 2;
      const y = origin?.y ?? window.innerHeight / 2;
      const r = Math.hypot(
        Math.max(x, window.innerWidth - x),
        Math.max(y, window.innerHeight - y),
      );

      const transition = document.startViewTransition(() => {
        flushSync(apply);
      });

      transition.ready.then(() => {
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
      });
    },
    [theme],
  );

  return (
    <ThemeContext.Provider value={{ theme, toggle, set }}>{children}</ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
