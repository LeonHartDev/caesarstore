// Utilitas media bersama. Semua gambar situs disajikan dari aset lokal
// (`/public`) atau Supabase Storage agar tidak bergantung host pihak ketiga.
const LEGACY_HOSTS = ['files.catbox.moe'];

export function mediaUrl(value, fallback = '') {
  if (typeof value !== 'string') return fallback;
  const url = value.trim();
  if (!url) return fallback;
  if (LEGACY_HOSTS.some((host) => url.includes(host))) return fallback;
  if (url.startsWith('/')) return url;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? url : fallback;
  } catch {
    return fallback;
  }
}

// Dipakai pada elemen <img> agar gambar rusak otomatis diganti fallback lokal.
export function onImageError(fallback) {
  return (event) => {
    const img = event.currentTarget;
    if (img.dataset.fallbackApplied === 'true') return;
    img.dataset.fallbackApplied = 'true';
    if (fallback) { img.src = fallback; return; }
    // Tanpa fallback: sembunyikan gambar rusak, jangan tampilkan ikon pecah.
    img.style.visibility = 'hidden';
  };
}
