import { useEffect, useRef } from 'react';
import { CAPTCHA_ENABLED, TURNSTILE_SITE_KEY } from '../lib/captcha.js';

const SCRIPT_ID = 'cf-turnstile-script';
const SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

/**
 * Renders a visible Turnstile widget for forms that need it inline (sign-up,
 * login after failures, password reset). The token is not trusted on its own: it
 * is exchanged for a server proof before any sensitive RPC runs.
 */
export default function Turnstile({ onToken, action = 'login', theme }) {
  const containerRef = useRef(null);
  const widgetRef = useRef(null);
  const callbackRef = useRef(onToken);
  callbackRef.current = onToken;

  useEffect(() => {
    if (!CAPTCHA_ENABLED || !containerRef.current) return undefined;
    let cancelled = false;
    let interval = null;

    if (!document.getElementById(SCRIPT_ID)) {
      const script = document.createElement('script');
      script.id = SCRIPT_ID;
      script.src = SCRIPT_SRC;
      script.async = true;
      document.head.appendChild(script);
    }

    const render = () => {
      if (cancelled || !window.turnstile || !containerRef.current || widgetRef.current !== null) return;
      containerRef.current.innerHTML = '';
      widgetRef.current = window.turnstile.render(containerRef.current, {
        sitekey: TURNSTILE_SITE_KEY,
        action,
        callback: (token) => callbackRef.current?.(token),
        'expired-callback': () => callbackRef.current?.(null),
        'error-callback': () => callbackRef.current?.(null),
        theme: theme ?? (document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light'),
      });
    };

    if (window.turnstile) render();
    else interval = setInterval(() => {
      if (window.turnstile) {
        clearInterval(interval);
        interval = null;
        render();
      }
    }, 200);

    return () => {
      cancelled = true;
      if (interval) clearInterval(interval);
      if (widgetRef.current !== null) {
        try { window.turnstile?.remove(widgetRef.current); } catch { /* already gone */ }
        widgetRef.current = null;
      }
    };
  }, [action, theme]);

  if (!CAPTCHA_ENABLED) {
    return (
      <p className="field-hint" role="note">
        Human verification is not configured here, so buying and top-ups stay disabled.
      </p>
    );
  }

  return <div ref={containerRef} className="turnstile-slot" aria-label="Human verification" />;
}
