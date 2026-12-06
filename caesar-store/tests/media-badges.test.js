import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mediaUrl } from '../src/lib/media.js';
import { normalizeBadges } from '../src/lib/badges.js';

test('mediaUrl keeps local and Supabase assets', () => {
  assert.equal(mediaUrl('/developer-banner.jpg'), '/developer-banner.jpg');
  assert.equal(
    mediaUrl('https://virscqjtbesydsyudgrs.supabase.co/storage/v1/object/public/avatars/u/a.webp'),
    'https://virscqjtbesydsyudgrs.supabase.co/storage/v1/object/public/avatars/u/a.webp',
  );
});

test('mediaUrl drops unreliable legacy hosts and empty values', () => {
  assert.equal(mediaUrl('https://files.catbox.moe/lq81sg.jpg', '/developer-pfp.jpg'), '/developer-pfp.jpg');
  assert.equal(mediaUrl('', '/fallback.jpg'), '/fallback.jpg');
  assert.equal(mediaUrl(null, '/fallback.jpg'), '/fallback.jpg');
  assert.equal(mediaUrl('javascript:alert(1)', '/fallback.jpg'), '/fallback.jpg');
  assert.equal(mediaUrl('not a url', '/fallback.jpg'), '/fallback.jpg');
});

test('normalizeBadges dedupes, fills known metadata, and sorts', () => {
  const badges = normalizeBadges([
    { id: 'owner' },
    { id: 'developer', label: 'Developer' },
    'owner',
    { id: 'unknown', label: 'Custom' },
    null,
  ]);
  assert.deepEqual(badges.map((b) => b.id), ['developer', 'owner', 'unknown']);
  assert.equal(badges[1].label, 'Owner');
  assert.equal(badges[1].tone, 'gold');
  assert.equal(badges[2].label, 'Custom');
});

test('normalizeBadges tolerates empty payloads', () => {
  assert.deepEqual(normalizeBadges(null), []);
  assert.deepEqual(normalizeBadges([]), []);
});
