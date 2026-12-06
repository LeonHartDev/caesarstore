export const STORE_NAME = 'Caêsâr';
export const WHATSAPP_NUMBER = '6282230304458';
export const SUPPORT_EMAIL = 'support@caesar.store';

export const AI_MODELS = ['ChatGPT', 'Claude', 'Gemini', 'DeepSeek', 'Qwen', 'z.ai', 'Llama', 'Muse', 'Nemotron'];

export const CATEGORIES = [
  { id: 'all', label: 'All' },
  { id: 'copywriting', label: 'Copywriting' },
  { id: 'desain', label: 'Design' },
  { id: 'coding', label: 'Coding' },
  { id: 'riset', label: 'Research' },
  { id: 'produktivitas', label: 'Productivity' },
];

export const SORTS = [
  { id: 'new', label: 'Newest' },
  { id: 'price-asc', label: 'Price ↑' },
  { id: 'price-desc', label: 'Price ↓' },
  { id: 'popular', label: 'Best sellers' },
];

export function waLink(text) {
  return `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(text)}`;
}

export function topupWhatsAppMessage({ userId, reference, secoin, rupiah }) {
  return [
    `Hello ${STORE_NAME}, I want to top up my SeCoin balance.`,
    `User ID: ${userId}`,
    `Top-up reference: ${reference}`,
    `Amount: ${secoin} SeCoin${rupiah ? ` (Rp ${new Intl.NumberFormat('id-ID').format(rupiah)})` : ''}`,
    'Please confirm my payment.',
  ].join('\n');
}

export function rupiah(n) {
  return `Rp ${new Intl.NumberFormat('id-ID').format(Number(n) || 0)}`;
}

export function formatDate(value) {
  if (!value) return '—';
  return new Date(value).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function formatDateTime(value) {
  if (!value) return '—';
  return new Date(value).toLocaleString('en-GB', {
    day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
  });
}
