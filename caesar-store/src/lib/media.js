// Utilitas media bersama. Aset preferensi: lokal (`/public`) atau Supabase
// Storage. Host pihak ketiga tetap diizinkan untuk aset lama (mis. banner
// Catbox), minus host yang tidak lagi dipakai.
const BLOCKED_HOSTS = ['chatgpt.com', 'openai.com'];
const BROKEN_IMAGES = new Set();

// Override opsional lewat env untuk mengganti banner developer.
const DEVELOPER_BANNER_OVERRIDE = typeof import.meta !== 'undefined'
  ? import.meta.env?.VITE_DEVELOPER_BANNER_URL || ''
  : '';

export function mediaUrl(value, fallback = '') {
  if (typeof value !== 'string') return fallback;
  const url = value.trim();
  if (!url || BROKEN_IMAGES.has(url)) return fallback;
  if (url.startsWith('//')) return `https:${url}`;
  if (url.startsWith('/')) return url;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return fallback;
    if (BLOCKED_HOSTS.some((host) => parsed.hostname === host || parsed.hostname.endsWith(`.${host}`))) return fallback;
    return url;
  } catch {
    return fallback;
  }
}

// Dipakai pada elemen <img> agar gambar rusak otomatis diganti fallback.
export function onImageError(fallback) {
  return (event) => {
    const img = event.currentTarget;
    if (img.dataset.fallbackApplied === 'true') return;
    img.dataset.fallbackApplied = 'true';
    if (img.currentSrc) BROKEN_IMAGES.add(img.currentSrc);
    if (fallback) { img.src = fallback; return; }
    // Tanpa fallback: sembunyikan gambar rusak, jangan tampilkan ikon pecah.
    img.style.visibility = 'hidden';
  };
}

export function developerBanner(configured, fallback = '/developer-banner.jpg') {
  return mediaUrl(DEVELOPER_BANNER_OVERRIDE, '') || mediaUrl(configured, fallback) || fallback;
}
