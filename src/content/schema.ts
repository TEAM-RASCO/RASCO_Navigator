// Public content schema (catalog, news, wiki) and validators. The same validators run in the build (npm run validate)
// and in unit tests, so invalid or unsafe content cannot be published.

import { GAME_STATUSES, PLAYABLE, type GameStatus } from './status';
export type { GameStatus };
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

/** a gameplay video kept with the site (MP4 / H.264 + AAC, faststart); loaded only when the visitor presses play */
export interface GameVideo {
  captureId: string;
  /** /media/games/<game id>/<name>.mp4 */
  src: string;
  /** still shown before playing: /media/games/<game id>/<name>.webp */
  poster: string;
  width: number;
  height: number;
  durationSec: number;
  caption: LocalText;
  /** short text description for screen readers and when video cannot play */
  alt: LocalText;
}

/** a character, vehicle or weapon photographed in the game and cut out: WebP with transparency, files as in GameMedia */
export interface GameCutout {
  captureId: string;
  src: string;
  widths: number[];
  width: number;
  height: number;
  /** null = pure decoration next to text that says the same */
  alt: LocalText | null;
}

/** Large promotional page of one work (src/pages/Showcase.tsx). `…Cast` / `art` / `backdrop` / `shots` are captureIds of this game. */
export interface ShowcaseInfo {
  /** title set in two parts: [large word, tag below it] */
  logo: [string, string];
  tagline: LocalText;
  backdrop: string;
  heroCast: [string, string];
  /** two-colour headline: plain part, coloured part */
  explore: { head: [string, string]; sub: LocalText; body: LocalText };
  about: { title: LocalText; body: LocalText[]; cast: string; numbers: { value: string; label: LocalText }[] };
  band: { value: string; label: LocalText }[];
  /** wide picture between two sections */
  art: string;
  rides: { title: LocalText; head: LocalText; body: LocalText; cars: string[] };
  guns: { head: LocalText; body: LocalText; cast: string; rack: { cutout: string; name: string; kind: LocalText }[] };
  world: { title: LocalText; body: LocalText; shots: string[] };
  law: { title: LocalText; body: LocalText; cast: string; backdrop: string };
  modes: { title: LocalText; body: LocalText; cast: [string, string]; cards: { icon: 'story' | 'roam' | 'match' | 'heist'; title: LocalText; body: LocalText }[] };
  facts: { label: LocalText; value: LocalText }[];
  join: { head: [string, string]; body: LocalText; cast: string; ride: string };
  notice: LocalText;
  /** licensed 3D models that can be seen in the pictures (attribution duty) */
  assetNote: LocalText;
  assets: { title: string; author: string; url: string }[];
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
  /** Q126/Q127/Q128 development stage + manual percentage + feature breakdown (manual input only; omit if unknown) */
  progress?: { stage: LocalText; percent: number; updated: string; features?: { name: LocalText; percent: number }[] } | null;
  /** Q105 minimum / recommended / maximum requirements (omit if not announced) */
  requirements?: { tier: 'minimum' | 'recommended' | 'maximum'; items: { label: LocalText; value: LocalText }[] }[] | null;
  /** Q135/Q137 game version history */
  updates?: { version: string; date: string; kind: 'major' | 'minor' | 'fix' | 'emergency'; summary: LocalText }[];
  /** Q129 optional public roadmap, Q130 schedule changes / delays */
  roadmap?: { label: LocalText; target: string | null; done: boolean }[];
  scheduleChanges?: { date: string; from: string | null; to: string | null; reason: LocalText }[];
  /** dedicated page for a published work (src/pages/Release.tsx). Confirmed facts only; omit what is unknown. */
  release?: ReleaseInfo | null;
  /** gameplay videos shown on their own above the screenshots */
  videos?: GameVideo[] | null;
  /** cut-out pictures used by the showcase page */
  cutouts?: GameCutout[] | null;
  showcase?: ShowcaseInfo | null;
  /** the official Discord of this work was closed (shown as such unless the staff publish a new link) */
  discordClosed?: boolean;
}
export interface ReleaseInfo {
  tagline: LocalText;
  overview: LocalText[];
  facts: { label: LocalText; value: LocalText }[];
  features: LocalText[];
  difficulties: string[];
  patchNotesUrl: string | null;
  /** notice about restrictions on the host site (never a way around them) */
  ageNotice?: LocalText | null;
  contentWarning?: LocalText | null;
  /** null = not confirmed (the page points players to the official game page) */
  controls: LocalText[] | null;
  environment: LocalText[] | null;
  credits: { role: LocalText; name: string }[];
  wikiIds: string[];
}
export interface Catalog { schemaVersion: 1; games: Game[] }

export interface NewsArticle {
  id: string;
  date: string;
  title: LocalText;
  /** sanitized at render time (src/services/sanitize.ts); Japanese master */
  bodyHtml: string;
  /** Q231: optional human-written English body; when missing, the Japanese original is shown with a notice (Q230) */
  bodyHtmlEn?: string | null;
  image?: { src: string; alt: LocalText; width: number; height: number } | null;
  attachments?: { label: string; href: string }[];
  gameIds?: string[];
  /** editor source (admin mode); bodyHtml is generated from it */
  blocks?: unknown[];
  /** REV.05 Q140 News Center category (default: official) */
  category?: NewsCategory;
  /** public author ids from authors.json (several = co-authors, Q09) */
  authorIds?: string[];
  /** Q141 top story / Q142 pinned */
  top?: boolean;
  pinned?: boolean;
  tags?: string[];
  /** Q147 manually chosen related articles (automatic ones are added by shared game / tag / category) */
  relatedIds?: string[];
  /**
   * Scheduled publication (Q168/Q286, minute precision): ISO date-time with offset, e.g. 2026-12-24T18:00:00+09:00.
   * The article is excluded from the built site until this time; the scheduled workflow rebuilds the site.
   * NOTE: the JSON itself is in the public repository, so scheduled articles must contain only publishable text.
   */
  publishAt?: string | null;
  /** IANA zone the editor chose (for display); the instant is publishAt */
  publishTz?: string | null;
  /** Q15: public edit history of published versions */
  history?: { version: number; date: string; summary: string }[];
  /** REV.07 Q301 / 08 §5: only Level 0 (PUBLIC) may exist in the public repository */
  confidentiality?: 0;
}

export const NEWS_CATEGORIES = ['official', 'dev-blog', 'dev-report', 'release-notes', 'network-notice', 'community', 'tech-journal', 'press', 'feature', 'archive'] as const;
export type NewsCategory = (typeof NEWS_CATEGORIES)[number];

/** public image of a profile (avatar / cover). Only real, approved images; never generated placeholders. */
export interface ProfileImage { src: string; alt: LocalText; width: number; height: number }
export type AuthorGroup = 'founder' | 'staff' | 'org';
export interface Author {
  id: string;
  kind: 'person' | 'organization' | 'department';
  displayName: string;
  role: LocalText;
  bio: LocalText;
  /** Q12 official verification mark (set only by founders) */
  verified: boolean;
  /** YYYY-MM or YYYY-MM-DD, announced dates only */
  since?: string | null;
  /** Q157 optional external links; kind decides the group (contact may be mailto:) */
  links?: { label: string; href: string; kind?: 'sns' | 'site' | 'contact' }[];
  gameIds?: string[];
  /** Q155 former members keep their page and articles */
  former?: boolean;
  formerSince?: string | null;
  /** index page grouping (default: org for organization/department, staff for person) */
  group?: AuthorGroup;
  /** short headline under the name */
  tagline?: LocalText | null;
  /** Q150/Q151 avatar and per-author cover; the cover falls back to the viewer's theme (Q152) */
  avatar?: ProfileImage | null;
  cover?: ProfileImage | null;
  location?: LocalText | null;
  languages?: string[];
  specialties?: LocalText[];
  /** ids of department authors this person belongs to (Q156) */
  departments?: string[];
  /** departments only: whether the member list is public (Q156) */
  showMembers?: boolean;
  /** Q153 public affiliation / role history, newest first */
  roleHistory?: { role: LocalText; from: string | null; to: string | null; note?: LocalText | null }[];
  /** Q010 former display names (changed by founders only; kept for the record) */
  nameHistory?: { name: string; until: string }[];
  /** Q154 public profile edit history (the full diff history is the Git history of authors.json) */
  profileHistory?: { date: string; summary: LocalText }[];
  /** id of this author's blog (/blog/<id>) */
  blog?: string | null;
}
export interface AuthorsFile { schemaVersion: 1; authors: Author[] }

export interface Release { version: string; kind: 'major' | 'minor' | 'patch' | 'hotfix'; date: string; status: 'released' | 'unreleased'; summary: LocalText }
export interface ChangelogFile { schemaVersion: 1; releases: Release[] }
export interface NewsFile { schemaVersion: 1; articles: NewsArticle[] }

export interface WikiArticle {
  id: string;
  version: string;
  updated: string;
  title: LocalText;
  /** Markdown (rendered as plain paragraphs/headings/lists by src/services/markdown.ts) */
  body: LocalText;
  approvedForPublic: boolean;
  category?: WikiCategory;
  summary?: LocalText;
  /** 'wip' = the page is officially under construction */
  status?: 'wip';
  infobox?: { label: LocalText; value: LocalText; wiki?: string }[];
  /** ids of related bundled articles */
  related?: string[];
  sources?: { label: LocalText; url: string }[];
  /** true = offer the Spoiler-Free / Full Article switch; `body` is always the spoiler-free text */
  spoilers?: boolean;
  /** shown only in Full Article; never indexed by search or exported */
  spoilerBody?: LocalText | null;
}
export const WIKI_CATEGORIES = ['games', 'organizations', 'characters', 'locations', 'products', 'events', 'universes'] as const;
export type WikiCategory = (typeof WIKI_CATEGORIES)[number];
export interface WikiFile { schemaVersion: 1; articles: WikiArticle[] }

const STATUSES: readonly GameStatus[] = GAME_STATUSES;
const MEDIA_STATUSES: MediaStatus[] = ['not_available', 'awaiting_capture', 'blocked', 'available'];
const ID = /^[a-z0-9][a-z0-9-]*$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const ISO_DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?(Z|[+-]\d{2}:\d{2})$/;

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
    if (g.discordClosed !== undefined && typeof g.discordClosed !== 'boolean') e.push(`${p}: discordClosed must be boolean`);
    if (g.releaseDate !== null && !ISO_DATE.test(String(g.releaseDate))) e.push(`${p}: releaseDate must be null or YYYY-MM-DD (verified only)`);
    if (g.playUrl !== null && !isSafeUrl(g.playUrl)) e.push(`${p}: playUrl must be null or a safe URL`);
    if (g.playUrl && !PLAYABLE.has(g.status)) e.push(`${p}: playUrl only allowed for playable statuses (open test, early access, released, live, maintenance)`);
    if (g.progress && !(g.progress.percent >= 0 && g.progress.percent <= 100 && ISO_DATE.test(g.progress.updated))) e.push(`${p}: progress percent 0-100 and updated date required`);
    for (const u of g.updates ?? []) if (!ISO_DATE.test(u.date) || !['major', 'minor', 'fix', 'emergency'].includes(u.kind)) e.push(`${p}: update ${u.version} needs date and kind`);
    for (const r of g.roadmap ?? []) if (r.target !== null && !ISO_DATE.test(r.target)) e.push(`${p}: roadmap target must be null or YYYY-MM-DD`);
    if (g.release) {
      const r = g.release;
      if (!isText(r.tagline) || !r.overview?.length || !r.overview.every(isText)) e.push(`${p}: release tagline/overview required`);
      if (r.patchNotesUrl !== null && !isSafeUrl(r.patchNotesUrl)) e.push(`${p}: patchNotesUrl must be null or a safe URL`);
      if (r.patchNotesUrl && r.patchNotesUrl === g.playUrl) e.push(`${p}: patchNotesUrl must differ from playUrl`);
    }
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
    const shots = new Set(g.media.map((m) => m.captureId)), cuts = new Set((g.cutouts ?? []).map((c) => c.captureId));
    if (g.buildAvailable === false && cuts.size > 0) e.push(`${p}: no build, so no cut-outs allowed`);
    for (const c of g.cutouts ?? []) {
      if (!c.src?.startsWith(`/media/games/${g.id}/`)) e.push(`${p}: cut-out src must live in /media/games/${g.id}/`);
      if (!Array.isArray(c.widths) || c.widths.length === 0 || !(c.width > 0 && c.height > 0)) e.push(`${p}: cut-out ${c.captureId} widths and dimensions required`);
      else if (Math.max(...c.widths) > c.width) e.push(`${p}: cut-out ${c.captureId} upscaled variant`);
      if (c.alt !== null && !isText(c.alt)) e.push(`${p}: cut-out ${c.captureId} alt must be text or null (decoration)`);
    }
    if (g.showcase) {
      const s = g.showcase;
      for (const id of [s.backdrop, s.art, s.law.backdrop, ...s.world.shots]) if (!shots.has(id)) e.push(`${p}: showcase uses unknown picture ${id}`);
      for (const id of [...s.heroCast, s.about.cast, ...s.rides.cars, s.guns.cast, ...s.guns.rack.map((r) => r.cutout), s.law.cast, ...s.modes.cast, s.join.cast, s.join.ride]) if (!cuts.has(id)) e.push(`${p}: showcase uses unknown cut-out ${id}`);
      for (const t of [s.tagline, s.explore.sub, s.explore.body, s.about.title, ...s.about.body, s.rides.title, s.rides.head, s.rides.body, s.guns.head, s.guns.body, s.world.title, s.world.body, s.law.title, s.law.body, s.modes.title, s.modes.body, s.join.body, s.notice, s.assetNote]) if (!isText(t)) e.push(`${p}: showcase text without Japanese`);
      for (const a of s.assets) if (!a.title || !a.author || !/^https:\/\//.test(a.url)) e.push(`${p}: asset credit needs title, author and an https link`);
    }
    for (const v of g.videos ?? []) {
      const dir = `/media/games/${g.id}/`;
      if (!v.captureId) e.push(`${p}: video without captureId`);
      if (typeof v.src !== 'string' || !v.src.startsWith(dir) || !/^[a-z0-9/_-]+\.mp4$/.test(v.src)) e.push(`${p}: video ${v.captureId} src must be ${dir}<name>.mp4`);
      if (typeof v.poster !== 'string' || !v.poster.startsWith(dir) || !/^[a-z0-9/_-]+\.webp$/.test(v.poster)) e.push(`${p}: video ${v.captureId} poster must be ${dir}<name>.webp`);
      if (!(v.width > 0 && v.height > 0 && v.durationSec > 0)) e.push(`${p}: video ${v.captureId} size and duration required`);
      if (!isText(v.alt) || !isText(v.caption)) e.push(`${p}: video ${v.captureId} alt/caption required`);
    }
  }
  return e;
}

export function validateNews(n: unknown, gameIds: Set<string>, authorIds?: Set<string>): string[] {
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
    if (a.bodyHtmlEn != null && typeof a.bodyHtmlEn !== 'string') e.push(`${p}: bodyHtmlEn must be a string`);
    for (const at of a.attachments ?? []) if (!isSafeUrl(at.href)) e.push(`${p}: unsafe attachment link`);
    if (a.image && !isSafeUrl(a.image.src)) e.push(`${p}: unsafe image src`);
    for (const g of a.gameIds ?? []) if (!gameIds.has(g)) e.push(`${p}: unknown game ${g}`);
    if (a.category !== undefined && !(NEWS_CATEGORIES as readonly string[]).includes(a.category)) e.push(`${p}: unknown category`);
    if (authorIds) for (const au of a.authorIds ?? []) if (!authorIds.has(au)) e.push(`${p}: unknown author ${au}`);
    if (a.publishAt != null && (!ISO_DATETIME.test(a.publishAt) || Number.isNaN(Date.parse(a.publishAt)))) e.push(`${p}: publishAt must be an ISO date-time with offset`);
    if (a.confidentiality !== undefined && a.confidentiality !== 0) e.push(`${p}: only confidentiality level 0 (PUBLIC) may be committed`);
  }
  return e;
}

/** Articles visible at `now` (scheduled ones are hidden until publishAt). */
/** Q147: manual related first, then automatic (shared games x3, shared tags x2, same category x1) */
export function relatedArticles(a: NewsArticle, all: NewsArticle[], n = 4): NewsArticle[] {
  const manual = (a.relatedIds ?? []).map((id) => all.find((x) => x.id === id)).filter((x): x is NewsArticle => !!x && x.id !== a.id);
  const scored = all.filter((x) => x.id !== a.id && !manual.includes(x)).map((x) => ({ x, s:
    3 * (x.gameIds ?? []).filter((g) => a.gameIds?.includes(g)).length + 2 * (x.tags ?? []).filter((g) => a.tags?.includes(g)).length + ((x.category ?? 'official') === (a.category ?? 'official') ? 1 : 0) }))
    .filter((r) => r.s > 0).sort((p, q) => q.s - p.s || q.x.date.localeCompare(p.x.date)).map((r) => r.x);
  return [...manual, ...scored].slice(0, n);
}

export const isPublishedAt = (a: Pick<NewsArticle, 'publishAt'>, now = Date.now()) => !a.publishAt || Date.parse(a.publishAt) <= now;

export function validateAuthors(f: unknown, gameIds: Set<string>): string[] {
  const e: string[] = [];
  const af = f as AuthorsFile;
  if (!af || af.schemaVersion !== 1 || !Array.isArray(af.authors)) return ['authors: schemaVersion 1 with authors[] required'];
  const ids = new Set<string>();
  for (const a of af.authors) {
    const p = `author ${a?.id ?? '?'}`;
    if (!ID.test(a.id) || ids.has(a.id)) e.push(`${p}: invalid or duplicate id`); ids.add(a.id);
    if (!['person', 'organization', 'department'].includes(a.kind)) e.push(`${p}: invalid kind`);
    if (!a.displayName?.trim()) e.push(`${p}: displayName required`);
    if (!isText(a.role) || !isText(a.bio)) e.push(`${p}: role/bio ja required`);
    if (typeof a.verified !== 'boolean') e.push(`${p}: verified must be boolean`);
    for (const l of a.links ?? []) {
      const ok = l.kind === 'contact' ? /^(https:\/\/|mailto:[^\s@]+@[^\s@]+$)/.test(l.href) : /^https:\/\//.test(l.href);
      if (!ok) e.push(`${p}: links must be https (contact may be mailto:)`);
      if (l.kind && !['sns', 'site', 'contact'].includes(l.kind)) e.push(`${p}: invalid link kind`);
    }
    for (const g of a.gameIds ?? []) if (!gameIds.has(g)) e.push(`${p}: unknown game ${g}`);
    const PD = /^\d{4}-\d{2}(-\d{2})?$/;
    for (const d of [a.since, a.formerSince]) if (d != null && !PD.test(d)) e.push(`${p}: dates must be YYYY-MM or YYYY-MM-DD`);
    if (a.group && !['founder', 'staff', 'org'].includes(a.group)) e.push(`${p}: invalid group`);
    for (const img of [a.avatar, a.cover]) if (img && (!/^\/media\/authors\/[a-z0-9/_-]+\.(webp|png|jpg)$/.test(img.src) || !isText(img.alt))) e.push(`${p}: images must be /media/authors/… with alt text`);
    for (const r of a.roleHistory ?? []) if (!isText(r.role) || (r.from != null && !PD.test(r.from)) || (r.to != null && !PD.test(r.to))) e.push(`${p}: invalid roleHistory entry`);
    for (const n of a.nameHistory ?? []) if (!n.name?.trim() || !PD.test(n.until)) e.push(`${p}: invalid nameHistory entry`);
    for (const h of a.profileHistory ?? []) if (!ISO_DATE.test(h.date) || !isText(h.summary)) e.push(`${p}: invalid profileHistory entry`);
    if (a.blog != null && !ID.test(a.blog)) e.push(`${p}: invalid blog id`);
  }
  const all = new Set(af.authors.map((a) => a.id));
  for (const a of af.authors) for (const d of a.departments ?? []) {
    const dep = af.authors.find((x) => x.id === d);
    if (!all.has(d) || dep?.kind === 'person') e.push(`author ${a.id}: unknown department ${d}`);
  }
  return e;
}

export function validateChangelog(f: unknown): string[] {
  const e: string[] = [];
  const c = f as ChangelogFile;
  if (!c || c.schemaVersion !== 1 || !Array.isArray(c.releases)) return ['changelog: schemaVersion 1 with releases[] required'];
  for (const r of c.releases) {
    const p = `release ${r?.version ?? '?'}`;
    if (!/^\d{4}\.\d{2}\.\d{2}$/.test(r.version)) e.push(`${p}: version must be YYYY.MM.DD`);
    if (!['major', 'minor', 'patch', 'hotfix'].includes(r.kind)) e.push(`${p}: invalid kind`);
    if (!ISO_DATE.test(r.date)) e.push(`${p}: date must be YYYY-MM-DD`);
    if (!['released', 'unreleased'].includes(r.status)) e.push(`${p}: invalid status`);
    if (!isText(r.summary)) e.push(`${p}: summary.ja required`);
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
    if (a.category !== undefined && !(WIKI_CATEGORIES as readonly string[]).includes(a.category)) e.push(`${p}: unknown category`);
    for (const s of a.sources ?? []) if (!isText(s.label) || !isSafeUrl(s.url)) e.push(`${p}: unsafe source link`);
  }
  for (const a of f.articles) for (const r of [...(a.related ?? []), ...(a.infobox ?? []).flatMap((x) => (x.wiki ? [x.wiki] : []))]) if (!ids.has(r)) e.push(`wiki ${a.id}: unknown related article ${r}`);
  return e;
}
