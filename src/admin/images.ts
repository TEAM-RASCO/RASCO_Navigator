// In-browser image processing for uploads: decode, then WebP variants at 480/960/1920 (never larger than the source).

export interface Variant { width: number; height: number; blob: Blob }
export interface Processed { width: number; height: number; variants: Variant[] }

export const VARIANT_WIDTHS = [480, 960, 1920];
export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;

export function variantWidths(sourceWidth: number): number[] {
  const w = VARIANT_WIDTHS.filter((x) => x <= sourceWidth);
  return w.length ? w : [sourceWidth];
}

export async function toWebpVariants(file: File, widths?: number[]): Promise<Processed> {
  if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) throw new Error('unsupported image type');
  if (file.size > MAX_UPLOAD_BYTES) throw new Error('file too large');
  const bmp = await createImageBitmap(file);
  const ws = widths ?? variantWidths(bmp.width);
  const variants: Variant[] = [];
  for (const w of ws) {
    const h = Math.round((bmp.height * w) / bmp.width);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d')!; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(bmp, 0, 0, w, h);
    const blob = await new Promise<Blob | null>((res) => c.toBlob(res, 'image/webp', 0.82));
    if (!blob || blob.type !== 'image/webp') throw new Error('this browser cannot encode WebP');
    variants.push({ width: w, height: h, blob });
  }
  const out = { width: bmp.width, height: bmp.height, variants };
  bmp.close();
  return out;
}

export async function blobToBase64(b: Blob): Promise<string> {
  const buf = new Uint8Array(await b.arrayBuffer());
  let bin = '';
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(bin);
}
