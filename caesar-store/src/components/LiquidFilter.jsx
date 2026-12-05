import { useEffect } from 'react';

// The displacement map is neutral in the center and changes only near the rim.
// Red and green encode the horizontal and vertical offsets respectively.
const map = `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256"><defs><linearGradient id="x"><stop offset="0" stop-color="rgb(0,0,0)"/><stop offset="10%" stop-color="rgb(128,0,0)"/><stop offset="90%" stop-color="rgb(128,0,0)"/><stop offset="100%" stop-color="rgb(255,0,0)"/></linearGradient><linearGradient id="y" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="rgb(0,0,0)"/><stop offset="10%" stop-color="rgb(0,128,0)"/><stop offset="90%" stop-color="rgb(0,128,0)"/><stop offset="100%" stop-color="rgb(0,255,0)"/></linearGradient></defs><rect width="256" height="256" fill="url(#x)"/><rect width="256" height="256" fill="url(#y)" style="mix-blend-mode:screen"/></svg>`;
const mapUrl = `data:image/svg+xml,${encodeURIComponent(map)}`;

export default function LiquidFilter() {
  useEffect(() => {
    // CSS.supports alone accepts url() in browsers that cannot render backdrop SVG filters.
    const chromium = /(?:Chrome|Chromium|Edg)\//.test(navigator.userAgent) && !/(?:CriOS|EdgiOS)/.test(navigator.userAgent);
    const syncTokens = () => {
      const tokens = getComputedStyle(document.documentElement);
      document.getElementById('liquid-displace')?.setAttribute('scale', tokens.getPropertyValue('--liquid-displacement').trim() || '30');
      document.getElementById('liquid-blur')?.setAttribute('stdDeviation', tokens.getPropertyValue('--liquid-filter-blur').trim() || '0.6');
    };
    syncTokens();
    window.addEventListener('resize', syncTokens, { passive: true });
    if (chromium && CSS.supports('backdrop-filter', 'url(#liquid-glass)')) {
      document.documentElement.classList.add('liquid-refraction');
    }
    return () => { window.removeEventListener('resize', syncTokens); document.documentElement.classList.remove('liquid-refraction'); };
  }, []);

  return (
    <svg aria-hidden="true" focusable="false" width="0" height="0" className="liquid-filter-defs">
      <defs>
        <filter id="liquid-glass" x="0%" y="0%" width="100%" height="100%" colorInterpolationFilters="sRGB">
          <feGaussianBlur id="liquid-blur" in="SourceGraphic" stdDeviation="0.6" result="softened" />
          <feImage href={mapUrl} x="0" y="0" width="100%" height="100%" preserveAspectRatio="none" result="edge-map" />
          <feDisplacementMap id="liquid-displace" in="softened" in2="edge-map" scale="30" xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </defs>
    </svg>
  );
}
