// REV.06 Q221/Q222: save an article (its images, video and audio files) for offline reading. The article text is part
// of the precached app bundle; this stores its media in a separate cache that is not trimmed automatically.
// Browsers may still clear site storage under pressure (shown on the diagnostics page).
export const SAVED_CACHE = 'rasco-saved-v1';
const KEY = 'rasco.saved.articles';

export function savedIds(): string[] {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []; } catch { return []; }
}
const store = (ids: string[]) => { try { localStorage.setItem(KEY, JSON.stringify([...new Set(ids)])); } catch { /* ignore */ } };

/** same-origin media URLs referenced by an article's HTML and hero image */
export function mediaUrls(html: string, image: string | undefined, origin: string): string[] {
  const out = new Set<string>();
  if (image) out.add(image);
  for (const m of html.matchAll(/\s(?:src|poster)="([^"]+)"/g)) out.add(m[1]);
  return [...out].map((u) => { try { return new URL(u, origin); } catch { return null; } }).filter((u): u is URL => !!u && u.origin === origin).map((u) => u.href);
}

export async function saveArticle(id: string, urls: string[]): Promise<boolean> {
  if (!('caches' in window)) return false;
  try {
    const c = await caches.open(SAVED_CACHE);
    await Promise.all(urls.map(async (u) => { const r = await fetch(u); if (r.ok && r.status === 200) await c.put(u, r); }));
    localStorage.setItem(`${KEY}.${id}`, JSON.stringify(urls));
    store([...savedIds(), id]);
    return true;
  } catch { return false; }
}

export async function removeArticle(id: string): Promise<void> {
  let urls: string[] = [];
  try { urls = JSON.parse(localStorage.getItem(`${KEY}.${id}`) ?? '[]'); } catch { /* ignore */ }
  if ('caches' in window) { const c = await caches.open(SAVED_CACHE); await Promise.all(urls.map((u) => c.delete(u))); }
  localStorage.removeItem(`${KEY}.${id}`);
  store(savedIds().filter((x) => x !== id));
}
