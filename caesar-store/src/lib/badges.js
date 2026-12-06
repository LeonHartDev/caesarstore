// Katalog badge publik. Dipakai untuk label/tone default di UI; sumber
// kebenaran daftar badge yang dimiliki user tetap tabel user_badges.
export const KNOWN_BADGES = [
  { id: 'developer', label: 'Developer', description: 'Membangun dan merawat Caêsâr.', tone: 'accent', sort_order: 10 },
  { id: 'owner', label: 'Owner', description: 'Pemilik Caêsâr.', tone: 'gold', sort_order: 20 },
];

const BY_ID = new Map(KNOWN_BADGES.map((badge) => [badge.id, badge]));

export function normalizeBadges(input) {
  if (!Array.isArray(input)) return [];
  const seen = new Set();
  return input
    .map((item) => {
      const raw = typeof item === 'string' ? { id: item } : (item || {});
      const id = String(raw.id || raw.badge_id || '').trim().toLowerCase();
      if (!id) return null;
      const known = BY_ID.get(id);
      return {
        id,
        label: raw.label || known?.label || id,
        tone: raw.tone || known?.tone || 'default',
        description: raw.description || known?.description || '',
        sort_order: Number.isFinite(raw.sort_order) ? raw.sort_order : (known?.sort_order ?? 100),
      };
    })
    .filter((badge) => badge && !seen.has(badge.id) && seen.add(badge.id))
    .sort((a, b) => a.sort_order - b.sort_order);
}

export async function fetchUserBadges(supabase, userId) {
  if (!userId) return [];
  const { data, error } = await supabase
    .from('user_badges')
    .select('badge_id, badges(id,label,tone,sort_order)')
    .eq('user_id', userId);
  if (error || !data) return [];
  return normalizeBadges(data.map((row) => ({ ...row.badges, id: row.badges?.id || row.badge_id })));
}
