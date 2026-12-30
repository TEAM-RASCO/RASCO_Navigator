// Site search (REV.05 Q192–Q199): all PUBLIC content bundled with the site — games, news, wiki, authors, site pages.
// Partial match (Q193), suggestions (Q194), filters (Q195), relevance / newest / oldest (Q196), no history (Q197),
// selected language only (Q198: the text the reader actually sees for that language). Scheduled (not yet published)
// articles are excluded, so search can never reveal them.
import { authors, catalog, newsSorted, wiki } from '../content';
import type { NewsCategory } from '../content/schema';
import { viewOf, type LiveProfile } from './profiles';
import { pickText, translate, type Locale, type MessageKey } from '../i18n';

export type DocKind = 'game' | 'news' | 'wiki' | 'author' | 'page';
export interface SearchDoc { kind: DocKind; id: string; to: string; title: string; body: string; date: string | null; category?: NewsCategory; authorIds?: string[]; gameIds?: string[] }
export interface Filters { kinds?: DocKind[]; category?: NewsCategory | ''; author?: string; game?: string; from?: string; to?: string }
export type Sort = 'relevance' | 'newest' | 'oldest';

const unlink = (md: string) => md.replace(/^!\[([^\]]*)\]\([^)]*\)$/gm, '$1').replace(/\[([^\]]+)\]\([^)\s]+\)/g, '$1').replace(/^(#{2,3}|-) /gm, '');
const strip = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ').replace(/\s+/g, ' ').trim();
/** case / width / accent insensitive normal form (NFKC folds full-width letters, then lower-case, then drop marks) */
export const norm = (s: string) => s.normalize('NFKC').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

const PAGES: { id: string; to: string; key: MessageKey }[] = [
  { id: 'home', to: '/', key: 'nav.home' }, { id: 'games', to: '/games', key: 'nav.games' }, { id: 'news', to: '/news', key: 'nav.news' },
  { id: 'wiki', to: '/wiki', key: 'nav.wiki' }, { id: 'downloads', to: '/downloads', key: 'nav.downloads' }, { id: 'community', to: '/community', key: 'nav.community' },
  { id: 'about', to: '/about', key: 'nav.about' }, { id: 'settings', to: '/settings', key: 'nav.settings' }, { id: 'calendar', to: '/calendar', key: 'nav.calendar' },
  { id: 'network', to: '/network', key: 'nav.network' }, { id: 'archive', to: '/archive', key: 'nav.archive' }, { id: 'updates', to: '/updates', key: 'nav.updates' },
  { id: 'authors', to: '/authors', key: 'nav.authors' },
];

export function buildIndex(locale: Locale, now = Date.now(), live: LiveProfile[] = []): SearchDoc[] {
  const L = (t: { ja: string; en?: string | null }) => pickText(locale, t).text;
  const docs: SearchDoc[] = [];
  for (const g of catalog.games) docs.push({ kind: 'game', id: g.id, to: `/games/${g.id}`, title: g.name, body: [L(g.description), ...(g.release ? [...g.release.overview.map(L), ...g.release.facts.map((x) => L(x.value))] : [])].join(' '), date: g.releaseDate, gameIds: [g.id] });
  for (const a of newsSorted(now)) docs.push({ kind: 'news', id: a.id, to: `/news/${a.id}`, title: L(a.title), body: strip(a.bodyHtml), date: a.date, category: a.category ?? 'official', authorIds: a.authorIds, gameIds: a.gameIds });
  for (const w of wiki.articles) docs.push({ kind: 'wiki', id: w.id, to: `/wiki/${w.id}`, title: L(w.title), body: [w.summary ? L(w.summary) : '', unlink(L(w.body))].join(' '), date: w.updated });
  for (const { a: au, name, live: own } of authors.authors.map((a) => viewOf(a, live))) docs.push({ kind: 'author', id: au.id, to: `/authors/${au.id}`, title: name, body: `${L(au.role)} ${own?.bio ?? L(au.bio)}`, date: au.since ?? null, gameIds: au.gameIds });
  for (const p of PAGES) docs.push({ kind: 'page', id: p.id, to: p.to, title: translate(locale, p.key), body: '', date: null });
  return docs;
}

export function score(doc: SearchDoc, terms: string[]): number {
  const title = norm(doc.title), body = norm(doc.body);
  let s = 0;
  for (const t of terms) {
    if (!t) continue;
    const inTitle = title.includes(t), inBody = body.includes(t);
    if (!inTitle && !inBody) return 0; // every term must match somewhere (AND)
    s += (title === t ? 50 : 0) + (title.startsWith(t) ? 20 : 0) + (inTitle ? 10 : 0) + (inBody ? 2 : 0);
  }
  return s;
}

export function search(docs: SearchDoc[], query: string, f: Filters = {}, sort: Sort = 'relevance'): (SearchDoc & { score: number })[] {
  const terms = norm(query).split(/\s+/).filter(Boolean).slice(0, 8);
  if (!terms.length) return [];
  const res = docs
    .filter((d) => !f.kinds?.length || f.kinds.includes(d.kind))
    .filter((d) => !f.category || d.category === f.category)
    .filter((d) => !f.author || d.authorIds?.includes(f.author) || (d.kind === 'author' && d.id === f.author))
    .filter((d) => !f.game || d.gameIds?.includes(f.game))
    .filter((d) => !f.from || (d.date ?? '') >= f.from)
    .filter((d) => !f.to || (d.date ?? '9999') <= f.to)
    .map((d) => ({ ...d, score: score(d, terms) }))
    .filter((d) => d.score > 0);
  const byDate = (a: SearchDoc, b: SearchDoc) => (a.date ?? '').localeCompare(b.date ?? '');
  if (sort === 'newest') res.sort((a, b) => byDate(b, a) || b.score - a.score);
  else if (sort === 'oldest') res.sort((a, b) => (a.date ? 0 : 1) - (b.date ? 0 : 1) || byDate(a, b) || b.score - a.score);
  else res.sort((a, b) => b.score - a.score || byDate(b, a));
  return res;
}

/** up to n title suggestions while typing (Q194) */
export function suggest(docs: SearchDoc[], query: string, n = 6): SearchDoc[] {
  const q = norm(query.trim());
  if (q.length < 1) return [];
  return docs.filter((d) => norm(d.title).includes(q)).sort((a, b) => Number(norm(b.title).startsWith(q)) - Number(norm(a.title).startsWith(q))).slice(0, n);
}

/** excerpt around the first match */
export function excerpt(text: string, query: string, len = 140): string {
  const t = norm(query.split(/\s+/)[0] ?? '');
  const i = t ? norm(text).indexOf(t) : -1;
  const start = Math.max(0, i - 40);
  const s = text.slice(start, start + len);
  return (start > 0 ? '…' : '') + s + (start + len < text.length ? '…' : '');
}
