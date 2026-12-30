// Build gate: catalog / news / wiki must validate and every referenced media file must exist at its real size.
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import catalog from '../../src/content/catalog.json';
import news from '../../src/content/news.json';
import wiki from '../../src/content/wiki.json';
import authors from '../../src/content/authors.json';
import changelog from '../../src/content/changelog.json';
import { validateCatalog, validateNews, validateWiki, validateAuthors, validateChangelog, isPublishedAt, type Catalog, type WikiFile } from '../../src/content/schema';
import { donationUrl } from '../../src/config/site';

const pub = path.resolve(__dirname, '../../public');
const webpSize = (f: string) => {
  const b = fs.readFileSync(f);
  if (b.toString('ascii', 0, 4) !== 'RIFF' || b.toString('ascii', 8, 12) !== 'WEBP') throw new Error(`${f} is not WebP`);
  const chunk = b.toString('ascii', 12, 16);
  if (chunk === 'VP8X') return { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3) };
  if (chunk === 'VP8 ') return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff };
  if (chunk === 'VP8L') { const n = b.readUInt32LE(21); return { w: (n & 0x3fff) + 1, h: ((n >> 14) & 0x3fff) + 1 }; }
  throw new Error(`${f}: unknown WebP chunk ${chunk}`);
};

describe('public content', () => {
  const cat = catalog as Catalog;
  it('catalog validates', () => expect(validateCatalog(cat)).toEqual([]));
  it('news validates', () => expect(validateNews(news, new Set(cat.games.map((g) => g.id)))).toEqual([]));
  it('wiki validates', () => expect(validateWiki(wiki)).toEqual([]));
  it('authors validate', () => expect(validateAuthors(authors, new Set(cat.games.map((g) => g.id)))).toEqual([]));
  it('changelog validates', () => expect(validateChangelog(changelog)).toEqual([]));
  it('news with authors validates', () => expect(validateNews(news, new Set(cat.games.map((g) => g.id)), new Set(authors.authors.map((a) => a.id)))).toEqual([]));
  it('news schema rejects bad category, author, publishAt and non-public confidentiality', () => {
    const bad = { schemaVersion: 1, articles: [{ id: 'x', date: '2026-12-06', title: { ja: 'x' }, bodyHtml: '<p>x</p>', category: 'gossip', authorIds: ['nobody'], publishAt: 'tomorrow', confidentiality: 3 }] };
    const e = validateNews(bad, new Set(), new Set(['cartoon']));
    expect(e.join('\n')).toMatch(/category/); expect(e.join('\n')).toMatch(/author/); expect(e.join('\n')).toMatch(/publishAt/); expect(e.join('\n')).toMatch(/confidentiality/);
  });
  it('scheduled articles stay hidden until publishAt', () => {
    const t = Date.parse('2026-12-24T09:00:00Z');
    expect(isPublishedAt({ publishAt: '2026-12-24T18:00:00+09:00' }, t - 1)).toBe(false);
    expect(isPublishedAt({ publishAt: '2026-12-24T18:00:00+09:00' }, t)).toBe(true);
    expect(isPublishedAt({ publishAt: null }, t)).toBe(true);
  });

  it('MERIDIAN first, then DEMESNE; ALMAZ on hold; MODE CITY RP is a stopped project without pictures, at the very end', () => {
    expect(cat.games.some((g) => g.id === 'mode-city-wars')).toBe(false);
    const sorted = [...cat.games].sort((x, y) => x.order - y.order);
    expect(sorted.map((g) => g.id)).toEqual(['meridian-blue-christmas', 'demesne-online-wars', 'almaz-online', 'mode-city-rp']);
    expect(sorted[0].featured).toBe(true);
    expect(sorted[2].status).toBe('on_hold');
    const rp = sorted[3];
    expect(rp).toMatchObject({ status: 'halted', featured: false, nearRelease: false, buildAvailable: false, media: [], playUrl: null });
    expect(rp.cutouts ?? rp.showcase ?? rp.videos ?? null).toBeNull();
    expect(fs.existsSync(path.join(pub, 'media/games/mode-city-rp'))).toBe(false);
  });
  it('DEMESNE is an alpha with real captures; its showcase only names pictures that exist', () => {
    const d = cat.games.find((g) => g.id === 'demesne-online-wars')!;
    expect(d.status).toBe('alpha');
    expect(d.media.some((m) => m.kind === 'gameplay' && m.hud === 'normal')).toBe(true);
    const bad = structuredClone(cat); const s = bad.games.find((g) => g.id === d.id)!.showcase!;
    s.art = 'nowhere'; s.about.cast = 'nobody';
    expect(validateCatalog(bad).join()).toMatch(/unknown picture nowhere.*unknown cut-out nobody/);
  });
  it('no release dates are set (none verified); only MERIDIAN has a play link', () => {
    for (const g of cat.games) { expect(g.releaseDate).toBeNull(); if (g.id !== 'meridian-blue-christmas') expect(g.playUrl).toBeNull(); }
  });
  it('MERIDIAN: released, play and patch-note links are the official ones and differ', () => {
    const m = cat.games.find((g) => g.id === 'meridian-blue-christmas')!;
    expect(m.status).toBe('released');
    expect(m.playUrl).toBe('https://wavedash.com/games/meridian-blue-christmas');
    expect(m.release!.patchNotesUrl).toBe('https://wavedash.com/games/meridian-blue-christmas/patch-notes');
  });
  it('MERIDIAN wiki links resolve and the Esyverse page stays under construction', () => {
    const arts = (wiki as WikiFile).articles; const ids = new Set(arts.map((a) => a.id));
    for (const id of cat.games.flatMap((g) => g.release?.wikiIds ?? [])) expect(ids.has(id), id).toBe(true);
    for (const a of arts) for (const text of [a.body.ja, a.body.en ?? '']) for (const [, to] of text.matchAll(/\]\((\/[^)\s]+)\)/g)) {
      const [, kind, id] = to.split('/');
      expect(kind === 'wiki' ? ids.has(id) : cat.games.some((g) => g.id === id), `${a.id} → ${to}`).toBe(true);
    }
    expect(arts.find((a) => a.id === 'esyverse-connection')!.status).toBe('wip');
  });
  it('donation link: unset by default, https only, never Esyverse', () => {
    expect(donationUrl('')).toBeNull();
    expect(donationUrl('http://example.com/give')).toBeNull();
    expect(donationUrl('https://esyverse.com/donate')).toBeNull();
    expect(donationUrl('https://example.com/give')).toBe('https://example.com/give');
  });
  it('every media variant exists, is WebP, and has the declared size (no upscaling)', () => {
    for (const g of cat.games) for (const m of [...g.media, ...(g.cutouts ?? [])]) for (const w of m.widths) {
      const f = path.join(pub, `${m.src}-${w}.webp`);
      expect(fs.existsSync(f), f).toBe(true);
      const s = webpSize(f);
      expect(s.w).toBe(w);
      expect(Math.abs(s.h - Math.round((w * m.height) / m.width))).toBeLessThanOrEqual(1);
    }
  });
  it('no unreferenced files in public/media (only reviewed, catalogued media is published)', () => {
    const dir = path.join(pub, 'media/games');
    if (!fs.existsSync(dir)) return;
    const referenced = new Set([
      ...cat.games.flatMap((g) => [...g.media, ...(g.cutouts ?? [])].flatMap((m) => m.widths.map((w) => `${m.src}-${w}.webp`))),
      ...cat.games.flatMap((g) => (g.videos ?? []).flatMap((v) => [v.src, v.poster])),
    ]);
    const walk = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
    for (const f of walk(dir)) expect(referenced.has('/' + path.relative(pub, f).split(path.sep).join('/')), f).toBe(true);
  });
  it('every catalogued video and poster exists, video is web-ready MP4 under 12 MB', () => {
    for (const g of cat.games) for (const v of g.videos ?? []) {
      const file = path.join(pub, v.src), poster = path.join(pub, v.poster);
      expect(fs.existsSync(file), v.src).toBe(true);
      expect(fs.existsSync(poster), v.poster).toBe(true);
      expect(fs.statSync(file).size).toBeLessThan(12 * 1024 * 1024);
      const head = fs.readFileSync(file).subarray(0, 4096).toString('latin1');
      expect(head.slice(4, 8), 'ftyp box').toBe('ftyp');
      expect(head.indexOf('moov') >= 0 && head.indexOf('moov') < head.indexOf('mdat') || head.indexOf('mdat') < 0, 'faststart (moov before mdat)').toBe(true);
    }
  });
});

describe('brand assets', () => {
  const expected: Record<string, string> = {
    'rasco-primary-square.jpg': 'b818bbe10b7ded6abfcf8f1ee07d8a78a36b0cbf27415e3d0e06e5157c92966a',
    'rasco-landscape.jpg': '0edccc9ba1be9db177008f7490b637638cab91732023cbb40ed8c85b4de7673c',
    'rasco-portrait-9x16.jpg': '66750af1b18c428b32a0182e9903c9ab37a2b682c34c91747fd74abd037407c4',
    'rasco-portrait-3x4.jpg': '5b379ebb36c1b9b8effdb5fade3855e794772e69634dc2c0f5816392bdae1e45',
    'rasco-square-small-mark.jpg': 'a4e73f7a08c8e46a4bd8f677a776b59facfcf97befe0cec688c158d1e4a0e45c',
    'rasco-dark-transparent.png': '3f52bb97519fd0f49409e1adee18f0ad582bd4513e32b6840ecd7049221e197f',
    'rasco-map-slogan.jpg': 'c20391a8f2994d9870c629b96d91bfad9805aac171a96082d48252ff2024d68a',
    'rasco-slogan.jpg': 'd351747282477832ecfca4e6f998211968a3d14a3bbef8de11a2d5fa6f11fc04',
  };
  it('all eight supplied logos are present with original bytes', async () => {
    const { createHash } = await import('node:crypto');
    for (const [f, h] of Object.entries(expected)) expect(createHash('sha256').update(fs.readFileSync(path.join(pub, 'brand', f))).digest('hex'), f).toBe(h);
  });
});
