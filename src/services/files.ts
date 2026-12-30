// Files kept in Supabase Storage: profile pictures (bucket `avatars`) and the shared media library (bucket `media`).
// Both buckets are public to read. Writing is limited by storage policies to the signed-in staff member's own folder.
import type { SupabaseClient } from '@supabase/supabase-js';
import { SITE } from '../config/site';

export type Bucket = 'avatars' | 'media';
const PATH = /^(avatars|media)\/[a-z0-9/_-]+\.(webp|png|jpg|gif|pdf)$/;

/** public address of a stored file ("avatars/…/x.webp"), or null for anything else */
export function fileUrl(path: string | null | undefined, base: string | null = SITE.supabase.url): string | null {
  return path && base && PATH.test(path) ? `${base.replace(/\/$/, '')}/storage/v1/object/public/${path}` : null;
}

/** what part of the picture is used: centre (0–1 of the picture) and zoom (1 = as much as fits) */
export interface Crop { x: number; y: number; zoom: number }
export const CENTER: Crop = { x: 0.5, y: 0.5, zoom: 1 };

/** source rectangle for a crop with the given width:height ratio, always inside the picture */
export function cropRect(w: number, h: number, ratio: number, c: Crop): { sx: number; sy: number; sw: number; sh: number } {
  const z = Math.min(8, Math.max(1, c.zoom || 1));
  const sw = Math.min(w, h * ratio) / z; const sh = sw / ratio;
  const clamp = (v: number, max: number) => Math.min(Math.max(0, v), Math.max(0, max));
  return { sx: clamp(c.x * w - sw / 2, w - sw), sy: clamp(c.y * h - sh / 2, h - sh), sw, sh };
}

export const IMAGE_TYPES = /^image\/(png|jpeg|webp|gif)$/;
export const MAX_SOURCE_BYTES = 20 * 1024 * 1024;

async function encode(c: HTMLCanvasElement, quality: number): Promise<Blob> {
  // browsers without a WebP encoder (older Safari) return PNG: use JPEG there
  for (const type of ['image/webp', 'image/jpeg']) {
    const b = await new Promise<Blob | null>((r) => c.toBlob(r, type, quality));
    if (b && b.type === type) return b;
  }
  throw new Error('この画像を変換できませんでした。');
}

/** Draws the chosen part at the given size. Re-encoding also removes camera data such as the place of the photo. */
export async function renderCrop(img: ImageBitmap, ratio: number, crop: Crop, outWidth: number, maxBytes: number): Promise<Blob> {
  const r = cropRect(img.width, img.height, ratio, crop);
  const w = Math.max(1, Math.round(Math.min(outWidth, Math.max(r.sw, 64)))); const h = Math.max(1, Math.round(w / ratio));
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d')!; g.imageSmoothingQuality = 'high';
  g.fillStyle = '#fff'; if (!('OffscreenCanvas' in window)) g.fillRect(0, 0, w, h);
  g.drawImage(img, r.sx, r.sy, r.sw, r.sh, 0, 0, w, h);
  for (const q of [0.88, 0.75, 0.6, 0.45]) { const b = await encode(c, q); if (b.size <= maxBytes) return b; }
  throw new Error('画像が大きすぎます。');
}

const random = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('');
const EXT: Record<string, string> = { 'image/webp': 'webp', 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'application/pdf': 'pdf' };

/** Uploads into the own folder under a new name and returns the full path ("bucket/folder/name.ext"). */
export async function uploadFile(client: SupabaseClient, bucket: Bucket, authorId: string, prefix: string, blob: Blob): Promise<string> {
  const ext = EXT[blob.type];
  if (!ext) throw new Error('この形式のファイルは使えません。');
  const name = `${authorId}/${prefix}-${random()}.${ext}`;
  const { error } = await client.storage.from(bucket).upload(name, blob, { contentType: blob.type, cacheControl: '31536000', upsert: false });
  if (error) throw error;
  return `${bucket}/${name}`;
}

/** Best effort: a file that is no longer referenced. A failure leaves an unused file behind and is not shown. */
export async function removeFile(client: SupabaseClient, path: string | null | undefined): Promise<void> {
  if (!path || !PATH.test(path)) return;
  const i = path.indexOf('/');
  try { await client.storage.from(path.slice(0, i)).remove([path.slice(i + 1)]); } catch { /* left behind */ }
}
