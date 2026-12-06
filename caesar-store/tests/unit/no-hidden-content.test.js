import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';
import { describe, expect, test } from 'vitest';

// Guard rails for the two promises that matter most:
// 1. Every page keeps the account cluster reachable (no hiding it in a menu).
// 2. The service role key never appears in the client bundle sources.

const SRC = join(process.cwd(), 'src');

function walk(dir, files = []) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, files);
    else if (['.js', '.jsx', '.css'].includes(extname(full))) files.push(full);
  }
  return files;
}

const files = walk(SRC);

describe('client safety', () => {
  test('no service role key or secret env names in the browser source', () => {
    for (const file of files) {
      const text = readFileSync(file, 'utf8');
      expect(text, file).not.toMatch(/SERVICE_ROLE_KEY/);
      expect(text, file).not.toMatch(/service_role/);
      expect(text, file).not.toMatch(/PAYMENT_WEBHOOK_SECRET|AUTH_HOOK_SECRET|CRON_SECRET|RESEND_API_KEY/);
    }
  });

  test('only the anon key is read from the client environment', () => {
    const keys = new Set();
    for (const file of files) {
      const text = readFileSync(file, 'utf8');
      for (const match of text.matchAll(/import\.meta\.env\.([A-Z0-9_]+)/g)) keys.add(match[1]);
    }
    // VITE_SITE_URL is the public origin used to build auth redirect links; it is
    // not a secret and it is the single base URL required by the reset flow.
    expect([...keys].sort()).toEqual([
      'VITE_SITE_URL',
      'VITE_SUPABASE_ANON_KEY',
      'VITE_SUPABASE_URL',
      'VITE_TURNSTILE_SITE_KEY',
    ]);
  });

  test('nothing writes a balance directly; flows go through RPCs', () => {
    for (const file of files) {
      const text = readFileSync(file, 'utf8');
      expect(text, file).not.toMatch(/from\('secoin_transactions'\)\.insert/);
      expect(text, file).not.toMatch(/from\('secoin_purchases'\)\.insert/);
      expect(text, file).not.toMatch(/from\('payment_orders'\)\.update/);
    }
  });

  test('the navbar account cluster is rendered outside the menu sheet', () => {
    const navbar = readFileSync(join(SRC, 'components', 'Navbar.jsx'), 'utf8');
    const clusterAt = navbar.indexOf('<AccountCluster />');
    const menuAt = navbar.indexOf('{menuOpen && createPortal(');
    expect(clusterAt).toBeGreaterThan(-1);
    expect(menuAt).toBeGreaterThan(clusterAt);
  });

  test('glass is limited to the navbar, modal and cards', () => {
    const panels = files.filter((file) => file.endsWith('.jsx'));
    for (const file of panels) {
      const text = readFileSync(file, 'utf8');
      // glass--strong belongs to the modal and navbar only
      if (text.includes('glass--strong') && !file.endsWith('GlassPanel.jsx')) {
        expect(file, file).toMatch(/Modal\.jsx|Navbar\.jsx/);
      }
    }
  });
});
