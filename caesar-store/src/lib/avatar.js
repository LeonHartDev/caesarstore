import { supabase } from './supabase.js';

export const AVATAR_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const AVATAR_MAX_BYTES = 2 * 1024 * 1024;
const MAX_EDGE = 512;

export function validateAvatarFile(file) {
  if (!file) return 'Choose an image first.';
  if (!AVATAR_TYPES.includes(file.type)) return 'Use a JPG, PNG or WebP image.';
  if (file.size > AVATAR_MAX_BYTES) return 'Keep the image under 2 MB.';
  return '';
}

/**
 * Downscales to a 512px square-ish JPEG in the browser so a 2 MB phone photo
 * uploads in a few hundred kilobytes. Falls back to the original file when the
 * canvas API is unavailable (older browsers, tests).
 */
async function compress(file) {
  if (typeof document === 'undefined' || typeof createImageBitmap !== 'function') return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close?.();
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], 'avatar.jpg', { type: 'image/jpeg' });
  } catch {
    return file;
  }
}

/**
 * Uploads the avatar into the caller's own folder and links it on the profile.
 * Returns the new public URL. Old files in the folder are removed so storage
 * does not grow with every change.
 */
export async function uploadAvatar(userId, file) {
  if (!userId) return { error: new Error('authentication_required') };

  const problem = validateAvatarFile(file);
  if (problem) return { error: new Error(problem) };

  const prepared = await compress(file);
  const ext = prepared.type === 'image/png' ? 'png' : prepared.type === 'image/webp' ? 'webp' : 'jpg';
  const path = `${userId}/avatar-${Date.now()}.${ext}`;

  const { error: uploadError } = await supabase.storage
    .from('avatars')
    .upload(path, prepared, { contentType: prepared.type, upsert: true, cacheControl: '86400' });
  if (uploadError) return { error: uploadError };

  const { data } = supabase.storage.from('avatars').getPublicUrl(path);
  const publicUrl = data?.publicUrl ?? '';

  const { error: saveError } = await supabase
    .from('profiles')
    .update({ avatar_url: publicUrl })
    .eq('id', userId);
  if (saveError) return { error: saveError };

  // Best effort cleanup; the new avatar is already saved.
  try {
    const { data: existing } = await supabase.storage.from('avatars').list(userId, { limit: 100 });
    const keep = path.split('/')[1];
    const stale = (existing ?? [])
      .map((row) => `${userId}/${row.name}`)
      .filter((full) => !full.endsWith(`/${keep}`));
    if (stale.length) await supabase.storage.from('avatars').remove(stale);
  } catch {
    /* cleanup must never fail the upload */
  }

  return { error: null, url: publicUrl };
}

export async function removeAvatar(userId, avatarUrl) {
  if (!userId) return;
  await supabase.from('profiles').update({ avatar_url: null }).eq('id', userId);
  try {
    const { data: existing } = await supabase.storage.from('avatars').list(userId, { limit: 100 });
    const paths = (existing ?? []).map((row) => `${userId}/${row.name}`);
    if (paths.length) await supabase.storage.from('avatars').remove(paths);
  } catch {
    /* ignore */
  }
  if (avatarUrl) {
    // The row above is authoritative; nothing else to do.
  }
}
