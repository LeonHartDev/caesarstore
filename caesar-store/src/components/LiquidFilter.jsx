import { useEffect } from 'react';

// SVG displacement map for the glass rim. Neutral (128,128) in the middle;
// the red/green channels encode horizontal/vertical offsets only near the edges.
function displacementMap() {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
    <defs>
      <linearGradient id="x" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stop-color="rgb(0,128,128)"/>
        <stop offset="9%" stop-color="rgb(128,128,128)"/>
        <stop offset="91%" stop-color="rgb(128,128,128)"/>
        <stop offset="100%" stop-color="rgb(255,128,128)"/>
      </linearGradient>
      <linearGradient id="y" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="rgb(128,0,128)"/>
        <stop offset="9%" stop-color="rgb(128,128,128)"/>
        <stop offset="91%" stop-color="rgb(128,128,128)"/>
        <stop offset="100%" stop-color="rgb(128,255,128)"/>
      </linearGradient>
    </defs>
    <rect width="256" height="256" fill="url(#x)"/>
    <rect width="256" height="256" fill="url(#y)" style="mix-blend-mode:screen"/>
  </svg>`;
}

const MAP_URL = `data:image/svg+xml,${encodeURIComponent(displacementMap())}`;

function supportsBackdropFilterUrl() {
  if (typeof CSS === 'undefined' || typeof CSS.supports !== 'function') return false;
  if (!CSS.supports('backdrop-filter', 'url(#liquid-glass)')) return false;
  // Blink is the only engine that renders SVG filters inside backdrop-filter today.
  const ua = navigator.userAgent;
  const chromium = /(?:Chrome|Chromium|Edg)\//.test(ua) && !/(?:CriOS|EdgiOS|OPiOS)/.test(ua);
  const reducedTransparency = window.matchMedia('(prefers-reduced-transparency: reduce)').matches;
  return chromium && !reducedTransparency;
}

/**
 * Mounts the refraction filter once. The class `.liquid-refraction` is only added
 * on Chromium with SVG backdrop support; Safari/Firefox keep the CSS blur fallback
 * that lives in index.css.
 */
export default function LiquidFilter() {
  useEffect(() => {
    const root = document.documentElement;
    if (!supportsBackdropFilterUrl()) return undefined;

    const sync = () => {
      const tokens = getComputedStyle(root);
      const scale = tokens.getPropertyValue('--glass-displacement').trim() || '26';
      const softness = tokens.getPropertyValue('--glass-filter-blur').trim() || '0.5';
      document.getElementById('liquid-displace')?.setAttribute('scale', scale);
      document.getElementById('liquid-soften')?.setAttribute('stdDeviation', softness);
    };

    root.classList.add('liquid-refraction');
    sync();
    const media = window.matchMedia('(prefers-reduced-transparency: reduce)');
    const onPref = () => root.classList.toggle('liquid-refraction', !media.matches);
    media.addEventListener?.('change', onPref);
    window.addEventListener('resize', sync, { passive: true });

    return () => {
      root.classList.remove('liquid-refraction');
      media.removeEventListener?.('change', onPref);
      window.removeEventListener('resize', sync);
    };
  }, []);

  return (
    <svg className="liquid-filter-defs" aria-hidden="true" focusable="false" width="0" height="0">
      <defs>
        <filter id="liquid-glass" x="0%" y="0%" width="100%" height="100%" colorInterpolationFilters="sRGB">
          <feGaussianBlur id="liquid-soften" in="SourceGraphic" stdDeviation="0.5" result="soft" />
          <feImage href={MAP_URL} x="0" y="0" width="100%" height="100%" preserveAspectRatio="none" result="rim" />
          <feDisplacementMap id="liquid-displace" in="soft" in2="rim" scale="26" xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </defs>
    </svg>
  );
}
