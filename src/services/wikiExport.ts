// AI-oriented public Wiki pack built from what the public site shows: approved bundled articles and CMS-published
// items (Japanese original + public translations, provisional ones labeled). No drafts, no internal ids of accounts.
import { catalog } from '../content';
import type { WikiArticle } from '../content/schema';
import type { PublishedItem } from './published';
import { zipStore } from './zip';

export function wikiFiles(bundled: WikiArticle[], published: PublishedItem[], now: Date): { name: string; text: string }[] {
  const files: { name: string; text: string }[] = [];
  const pages: unknown[] = [];
  for (const a of bundled.filter((x) => x.approvedForPublic)) {
    files.push({ name: `wiki/${a.id}.ja.md`, text: `# ${a.title.ja}\n\n${a.body.ja}\n` });
    const langs = ['ja'];
    if (a.body.en) { files.push({ name: `wiki/${a.id}.en.md`, text: `# ${a.title.en ?? a.title.ja}\n\n${a.body.en}\n` }); langs.push('en'); }
    pages.push({ id: a.id, slug: a.id, version: a.version, updated: a.updated, canonical: 'ja', languages: langs.map((l) => ({ lang: l, status: l === 'ja' ? 'ORIGINAL' : 'PROVISIONAL', file: `wiki/${a.id}.${l}.md` })) });
  }
  const seen = new Set(bundled.map((a) => a.id));
  for (const it of published.filter((i) => i.kind === 'wiki' && !seen.has(i.slug))) {
    const langs: { lang: string; status: string; file: string }[] = [];
    for (const [lang, t] of Object.entries(it.locales)) {
      if (!t || (lang !== 'ja' && (t.status === 'DRAFT' || t.status === 'STALE'))) continue;
      const file = `wiki/${it.slug}.${lang}.md`;
      files.push({ name: file, text: `# ${t.title}\n\n${t.body_md}\n` });
      langs.push({ lang, status: lang === 'ja' ? 'ORIGINAL' : t.reviewed ? 'VERIFIED' : 'PROVISIONAL', file });
    }
    pages.push({ id: it.id, slug: it.slug, published: it.published_at, updated: it.updated_at, canonical: 'ja', author: it.author?.display_name ?? null, languages: langs });
  }
  files.unshift(
    { name: 'README.md', text: ['# RASCO Navigator — public Wiki pack', '', 'Published, public Wiki text from the TEAM RASCO portal.', 'Japanese (ja) is the original. PROVISIONAL translations have not been reviewed by a person.', '', `Pages: ${pages.length}`, `Generated: ${now.toISOString()}`, '', pages.length ? 'See manifest.json for the page list.' : 'No Wiki pages are published yet.', ''].join('\n') },
    { name: 'manifest.json', text: JSON.stringify({ schema: 'rasco-wiki-pack/1', generated: now.toISOString(), canonicalLanguage: 'ja', pages }, null, 2) + '\n' },
    { name: 'games.json', text: JSON.stringify(catalog.games.map((g) => ({ id: g.id, name: g.name, status: g.status, releaseDate: g.releaseDate, description: g.description })), null, 2) + '\n' },
  );
  return files;
}

export function buildWikiZip(bundled: WikiArticle[], published: PublishedItem[], now: Date): Blob {
  return new Blob([zipStore(wikiFiles(bundled, published, now), now) as BlobPart], { type: 'application/zip' });
}
