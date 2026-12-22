import { supabase } from './supabaseClient.js';

export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
export const IMAGE_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const BUCKET = 'menu-images';

/** Returns an error message, or null when the file is acceptable. (The bucket enforces the same rules.) */
export function validateImage(file) {
  if (!file) return null;
  if (!IMAGE_TYPES[file.type]) return 'Use a JPG, PNG or WebP image.';
  if (file.size > MAX_IMAGE_BYTES) return 'The image is larger than 2 MB. Please choose a smaller one.';
  return null;
}

/** Uploads to "<restaurant_id>/<random>.<ext>" (the folder is what the storage policy checks) and returns the public URL. */
export async function uploadMenuImage(restaurantId, file) {
  const path = `${restaurantId}/${crypto.randomUUID()}.${IMAGE_TYPES[file.type]}`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type, cacheControl: '31536000' });
  if (error) throw new Error('Could not upload the image. Check your connection and try again.');
  return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}

/** Best effort: a leftover file is harmless, so failures are ignored. Only touches this bucket's files. */
export async function removeMenuImage(url) {
  const marker = `/${BUCKET}/`;
  const i = url?.indexOf(marker) ?? -1;
  if (i === -1) return;
  await supabase.storage.from(BUCKET).remove([decodeURIComponent(url.slice(i + marker.length))]).catch(() => {});
}
