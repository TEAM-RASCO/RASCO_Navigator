// Public content schema (catalog, news, wiki) and validators. The same validators run in the build (npm run validate)
// and in unit tests, so invalid or unsafe content cannot be published.

export type GameStatus = 'planned' | 'upcoming' | 'in_development' | 'released';
export type MediaStatus = 'not_available' | 'awaiting_capture' | 'blocked' | 'available';
export interface LocalText { ja: string; en?: string | null }

export interface GameMedia {
  /** traceable id; matches an entry of the private capture manifest */
  captureId: string;
  kind: 'hero' | 'gameplay' | 'scenery' | 'feature' | 'thumbnail';
  /** public path prefix without width suffix, e.g. /media/games/almaz-online/almaz_noon_plaza */
  src: string;
  /** available WebP widths: `${src}-${w}.webp` */
  widths: number[];
  width: number;
  height: number;
  hud: 'normal' | 'minimal' | 'hidden';
  alt: LocalText;
  caption: LocalText;
}

export interface Game {
  id: string;
  name: string;
  status: GameStatus;
  nearRelease: boolean;
  featured: boolean;
  order: number;
  buildAvailable: boolean | null;
  mediaStatus: MediaStatus;
  media: GameMedia[];
  releaseDate: string | null;
  playUrl: string | null;
  description: LocalText;
}
export interface Catalog { schemaVersion: 1; games: Game[] }

export interface NewsArticle {
  id: string;
  date: string;
  title: LocalText;
  /** sanitized at render time (src/services/sanitize.ts); Japanese master */
  bodyHtml: string;
  image?: { src: string; alt: LocalText; width: number; height: number } | null;
  attachments?: { label: string; href: string }[];
  gameIds?: string[];
  /** editor source (admin mode); bodyHtml is generated from it */
  blocks?: unknown[];
}
export interface NewsFile { schemaVersion: 1; articles: NewsArticle[] }

export interface WikiArticle {
  id: string;
  version: string;
  updated: string;
  title: LocalText;
  /** Markdown (rendered as plain paragraphs/headings/lists by src/services/markdown.ts) */
  body: LocalText;
  approvedForPublic: boolean;
}
export interface WikiFile { schemaVersion: 1; articles: WikiArticle[] }

const STATUSES: GameStatus[] = ['planned', 'upcoming', 'in_development', 'released'];
const MEDIA_STATUSES: MediaStatus[] = ['not_available', 'awaiting_capture', 'blocked', 'available'];
const ID = /^[a-z0-9][a-z0-9-]*$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

const isText = (t: unknown): t is LocalText => !!t && typeof (t as LocalText).ja === 'string' && (t as LocalText).ja.trim().length > 0;
/** only same-site paths or https URLs; never javascript:, data:, http: */
export const isSafeUrl = (u: unknown): boolean => typeof u === 'string' && (/^\/(?!\/)[^\s]*$/.test(u) || /^https:\/\/[^\s]+$/.test(u));

export function validateCatalog(c: unknown): string[] {
  const e: string[] = [];
  const cat = c as Catalog;
  if (!cat || cat.schemaVersion !== 1 || !Array.isArray(cat.games)) return ['catalog: schemaVersion 1 with games[] required'];
  const ids = new Set<string>();
  for (const g of cat.games) {
    const p = `game ${g?.id ?? '?'}`;
    if (!ID.test(g.id)) e.push(`${p}: invalid id`);
    if (ids.has(g.id)) e.push(`${p}: duplicate id`); ids.add(g.id);
    if (!g.name?.trim()) e.push(`${p}: name required`);
    if (!STATUSES.includes(g.status)) e.push(`${p}: invalid status`);
    if (!MEDIA_STATUSES.includes(g.mediaStatus)) e.push(`${p}: invalid mediaStatus`);
    if (typeof g.nearRelease !== 'boolean' || typeof g.featured !== 'boolean') e.push(`${p}: nearRelease/featured must be boolean`);
    if (!isText(g.description)) e.push(`${p}: description.ja required`);
    if (g.releaseDate !== null && !ISO_DATE.test(String(g.releaseDate))) e.push(`${p}: releaseDate must be null or YYYY-MM-DD (verified only)`);
    if (g.playUrl !== null && !isSafeUrl(g.playUrl)) e.push(`${p}: playUrl must be null or a safe URL`);
    if (g.playUrl && g.status !== 'released') e.push(`${p}: playUrl only allowed for released games`);
    if (!Array.isArray(g.media)) { e.push(`${p}: media[] required`); continue; }
    if (g.mediaStatus === 'available' && g.media.length === 0) e.push(`${p}: mediaStatus available but no media`);
    if (g.mediaStatus !== 'available' && g.media.length > 0) e.push(`${p}: media present but mediaStatus is ${g.mediaStatus}`);
    if (g.buildAvailable === false && g.media.length > 0) e.push(`${p}: no build, so no gameplay media allowed`);
    for (const m of g.media) {
      if (!m.captureId) e.push(`${p}: media without captureId`);
      if (!m.src?.startsWith(`/media/games/${g.id}/`)) e.push(`${p}: media src must live in /media/games/${g.id}/`);
      if (!Array.isArray(m.widths) || m.widths.length === 0) e.push(`${p}: media ${m.captureId} widths required`);
      if (!(m.width > 0 && m.height > 0)) e.push(`${p}: media ${m.captureId} dimensions required`);
      if (Math.max(...(m.widths ?? [0])) > m.width) e.push(`${p}: media ${m.captureId} upscaled variant`);
      if (!isText(m.alt) || !isText(m.caption)) e.push(`${p}: media ${m.captureId} alt/caption required`);
    }
  }
  return e;
}

export function validateNews(n: unknown, gameIds: Set<string>): string[] {
  const e: string[] = [];
  const f = n as NewsFile;
  if (!f || f.schemaVersion !== 1 || !Array.isArray(f.articles)) return ['news: schemaVersion 1 with articles[] required'];
  const ids = new Set<string>();
  for (const a of f.articles) {
    const p = `news ${a?.id ?? '?'}`;
    if (!ID.test(a.id) || ids.has(a.id)) e.push(`${p}: invalid or duplicate id`); ids.add(a.id);
    if (!ISO_DATE.test(a.date)) e.push(`${p}: date must be YYYY-MM-DD`);
    if (!isText(a.title)) e.push(`${p}: title.ja required`);
    if (typeof a.bodyHtml !== 'string' || !a.bodyHtml.trim()) e.push(`${p}: bodyHtml required`);
    for (const at of a.attachments ?? []) if (!isSafeUrl(at.href)) e.push(`${p}: unsafe attachment link`);
    if (a.image && !isSafeUrl(a.image.src)) e.push(`${p}: unsafe image src`);
    for (const g of a.gameIds ?? []) if (!gameIds.has(g)) e.push(`${p}: unknown game ${g}`);
  }
  return e;
}

export function validateWiki(w: unknown): string[] {
  const e: string[] = [];
  const f = w as WikiFile;
  if (!f || f.schemaVersion !== 1 || !Array.isArray(f.articles)) return ['wiki: schemaVersion 1 with articles[] required'];
  const ids = new Set<string>();
  for (const a of f.articles) {
    const p = `wiki ${a?.id ?? '?'}`;
    if (!ID.test(a.id) || ids.has(a.id)) e.push(`${p}: invalid or duplicate id`); ids.add(a.id);
    if (!ISO_DATE.test(a.updated)) e.push(`${p}: updated must be YYYY-MM-DD`);
    if (!a.version) e.push(`${p}: version required`);
    if (!isText(a.title) || !isText(a.body)) e.push(`${p}: Japanese title and body required`);
    if (a.approvedForPublic !== true) e.push(`${p}: only approved public articles may be committed to the public wiki`);
  }
  return e;
}
