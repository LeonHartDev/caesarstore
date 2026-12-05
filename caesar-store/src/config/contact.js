export const WHATSAPP_NUMBER = '6282230304458';
export const STORE_NAME = 'Caêsâr';
// Domain untuk login dengan username saja (mis. "putra" -> putra@caesar.local)

// Model AI yang didukung katalog. Harus sama dengan check constraint di database.
export const AI_MODELS = ['ChatGPT', 'z.ai', 'Qwen', 'DeepSeek', 'Gemini', 'Claude', 'Llama', 'Muse', 'Nemotron'];

export function waLink(text) {
  return `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(text)}`;
}

export function orderMessage({ name, qty = 1, total }) {
  return `Halo Caêsâr, saya ingin membeli: ${name} (jumlah ${qty}, total Rp ${total}). Mohon info pembayaran.`;
}

export const rupiah = (n) => `Rp ${new Intl.NumberFormat('id-ID').format(Number(n) || 0)}`;
