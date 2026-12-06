// Single source of truth for every redirect URL Supabase Auth sends back to.
// Set VITE_SITE_URL on Vercel to the public origin; the fallbacks keep preview
// deployments and local development working without a rebuild.
const raw = (import.meta.env.VITE_SITE_URL || '').trim();

function currentOrigin() {
  if (typeof window === 'undefined') return '';
  return window.location.origin;
}

export const SITE_URL = (raw || currentOrigin()).replace(/\/+$/, '');

export const authRedirect = (path) => `${SITE_URL}${path.startsWith('/') ? path : `/${path}`}`;

// Where Supabase sends the user after clicking a link in an email.
export const EMAIL_LINKS = {
  confirm: authRedirect('/auth/callback?next=/account'),
  recovery: authRedirect('/reset-password'),
  emailChange: authRedirect('/auth/callback?next=/account/settings'),
};
