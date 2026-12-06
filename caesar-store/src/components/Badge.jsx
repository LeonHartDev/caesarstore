import { KNOWN_BADGES } from '../lib/badges.js';

const TONES = new Set(['default', 'accent', 'gold', 'blue', 'green']);

// Badge identitas singkat: Developer, Owner, dst. Server tetap penentu
// badge siapa, komponen ini hanya menampilkan daftar yang sudah diterima.
export function Badge({ id, label, tone = 'default', title, className = '' }) {
  const known = KNOWN_BADGES.find((badge) => badge.id === id);
  const text = label || known?.label || id;
  const kind = TONES.has(tone) ? tone : 'default';
  return (
    <span className={`badge-chip badge-${kind} ${className}`.trim()} title={title || known?.description || text}>
      <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
        <path d="M8 1.4l1.9 1.4 2.3-.2.7 2.2 1.9 1.4-1 2.1.4 2.3-2.2.7-1.4 1.9-2.1-1-2.3.4-.7-2.2L1.6 9.2l1-2.1-.4-2.3 2.2-.7L5.8 2.2l2.2.9z" />
      </svg>
      {text}
    </span>
  );
}

export function BadgeList({ badges, className = '' }) {
  if (!Array.isArray(badges) || badges.length === 0) return null;
  return (
    <span className={`badge-list ${className}`.trim()}>
      {badges.map((badge) => (
        <Badge key={badge.id} id={badge.id} label={badge.label} tone={badge.tone} title={badge.description} />
      ))}
    </span>
  );
}

export default Badge;
