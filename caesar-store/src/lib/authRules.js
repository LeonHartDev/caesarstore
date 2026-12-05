// Aturan validasi sisi klien. Server tetap memvalidasi lewat constraint dan trigger.
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const USERNAME_RE = /^[a-z0-9_]{3,20}$/;
export const MIN_PASSWORD = 10;

export function normalizeEmail(v) {
  return v.trim().toLowerCase();
}

export function validateEmail(v) {
  const e = normalizeEmail(v);
  if (!e) return 'Email wajib diisi.';
  if (e.length > 254) return 'Email maksimal 254 karakter.';
  if (!EMAIL_RE.test(e)) return 'Format email belum benar.';
  return '';
}

export function validateUsername(v) {
  if (!USERNAME_RE.test(v)) return 'Username 3–20 karakter: huruf kecil, angka, atau garis bawah.';
  return '';
}

export function passwordScore(pw) {
  let s = 0;
  if (pw.length >= MIN_PASSWORD) s++;
  if (pw.length >= 14) s++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) s++;
  if (/\d/.test(pw)) s++;
  if (/[^A-Za-z0-9]/.test(pw)) s++;
  return Math.min(s, 4);
}

export const STRENGTH_LABELS = ['Sangat lemah', 'Lemah', 'Cukup', 'Kuat', 'Sangat kuat'];
