import { describe, expect, test, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import LiquidFilter from '../../src/components/LiquidFilter.jsx';

const CHROME_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0 Safari/537.36';
const FIREFOX_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:123.0) Gecko/20100101 Firefox/123.0';

function setUserAgent(value) {
  Object.defineProperty(window.navigator, 'userAgent', { configurable: true, value });
}

beforeEach(() => {
  document.documentElement.className = '';
  setUserAgent(CHROME_UA);
});

describe('LiquidFilter', () => {
  test('renders an inert SVG defs holder', () => {
    const { container } = render(<LiquidFilter />);
    const svg = container.querySelector('svg.liquid-filter-defs');
    expect(svg).not.toBeNull();
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    expect(container.querySelector('filter#liquid-glass')).not.toBeNull();
    expect(container.querySelector('feDisplacementMap#liquid-displace')).not.toBeNull();
  });

  test('enables refraction only when the browser supports SVG backdrop filters', () => {
    render(<LiquidFilter />);
    // jsdom's CSS.supports returns false for unknown functions, so the class stays off
    // unless support is stubbed — which is exactly the progressive-enhancement rule.
    const supported = typeof CSS !== 'undefined' && CSS.supports('backdrop-filter', 'url(#liquid-glass)');
    expect(document.documentElement.classList.contains('liquid-refraction')).toBe(supported);
  });

  test('never enables the class on non-Chromium engines', () => {
    const original = CSS.supports;
    CSS.supports = () => true;
    setUserAgent(FIREFOX_UA);
    render(<LiquidFilter />);
    expect(document.documentElement.classList.contains('liquid-refraction')).toBe(false);
    CSS.supports = original;
  });

  test('the displacement map is embedded as a data URI, not fetched', () => {
    const { container } = render(<LiquidFilter />);
    const image = container.querySelector('feImage');
    expect(image.getAttribute('href').startsWith('data:image/svg+xml')).toBe(true);
  });
});
