// Client-side validation mirrors the server. The server is still authoritative.
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const USERNAME_RE = /^[a-z0-9_]{3,20}$/;
export const MIN_PASSWORD = 10;

// Generic copy for auth screens: never reveal whether an address exists.
export const GENERIC_AUTH_ERROR = 'We could not sign you in with those details. Check your email and password.';
export const GENERIC_RESET_MESSAGE = 'If this email is registered, we have sent a reset link.';

export function normalizeEmail(value) {
  return value.trim().toLowerCase();
}

export function validateEmail(value) {
  const email = normalizeEmail(value);
  if (!email) return 'Enter your email address.';
  if (email.length > 254) return 'Email is too long.';
  if (!EMAIL_RE.test(email)) return 'Enter a valid email address.';
  return '';
}

export function validateUsername(value) {
  if (!USERNAME_RE.test(value)) return 'Username: 3–20 characters, lowercase letters, numbers or underscores.';
  return '';
}

export function validatePassword(value) {
  if (typeof value !== 'string' || value.length < MIN_PASSWORD) return `Use at least ${MIN_PASSWORD} characters.`;
  if (value.length > 200) return 'Password is too long.';
  if (!/[a-z]/.test(value) || !/[A-Z]/.test(value)) return 'Mix upper- and lower-case letters.';
  if (!/\d/.test(value) && !/[^A-Za-z0-9]/.test(value)) return 'Add a number or a symbol.';
  return '';
}

export function passwordStrength(value) {
  let score = 0;
  if (value.length >= MIN_PASSWORD) score += 1;
  if (value.length >= 14) score += 1;
  if (/[a-z]/.test(value) && /[A-Z]/.test(value)) score += 1;
  if (/\d/.test(value) && /[^A-Za-z0-9]/.test(value)) score += 1;
  return Math.min(score, 4);
}

export const STRENGTH_LABELS = ['Too weak', 'Weak', 'Fair', 'Strong', 'Very strong'];
