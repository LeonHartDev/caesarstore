import { useRef } from 'react';
import { useTheme } from '../context/ThemeContext.jsx';
import { useAuth } from '../context/AuthContext.jsx';

export default function ThemeToggle({ onToggle }) {
  const { theme, toggle } = useTheme();
  const auth = useAuth();
  const ref = useRef(null);
  const dark = theme === 'dark';

  const onClick = () => {
    const rect = ref.current.getBoundingClientRect();
    const origin = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    if (onToggle) {
      onToggle(origin);
      return;
    }
    const next = toggle(origin);
    if (auth?.user && next) {
      Promise.resolve(auth.updateProfile({ theme: next })).catch(() => {});
    }
  };

  return (
    <button
      ref={ref}
      type="button"
      onClick={onClick}
      className="icon-btn"
      aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'}
      title={dark ? 'Light theme' : 'Dark theme'}
    >
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {dark ? (
          <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
        ) : (
          <>
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
          </>
        )}
      </svg>
    </button>
  );
}
