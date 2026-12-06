// After `vite build`: SPA fallback, versioned service worker, public wiki ZIP. No network access, no secrets.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const dist = path.join(root, 'dist');
const BASE = (process.env.VITE_BASE || '/').replace(/\/?$/, '/');
const rel = (p) => BASE + path.relative(dist, p).split(path.sep).join('/');
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));

// 1) SPA fallback for static hosts (deep links / refresh)
fs.copyFileSync(path.join(dist, 'index.html'), path.join(dist, '404.html'));

// 2) public wiki ZIP: only approved public text (wiki articles with approvedForPublic, public catalog fields)
const wiki = JSON.parse(fs.readFileSync(path.join(root, 'src/content/wiki.json'), 'utf8'));
const catalog = JSON.parse(fs.readFileSync(path.join(root, 'src/content/catalog.json'), 'utf8'));
const files = [];
const add = (name, text) => files.push({ name, data: Buffer.from(text, 'utf8') });
const approved = wiki.articles.filter((a) => a.approvedForPublic === true);
add('README.md', [
  '# RASCO Navigator — public reference pack',
  '',
  'Public, approved text from the TEAM RASCO portal for AI tools and readers.',
  'Japanese (ja) is canonical; English (en) is provided where available.',
  '',
  `Wiki articles: ${approved.length}`,
  'Files: games.json (public catalog facts), wiki/<id>.ja.md, wiki/<id>.en.md',
  '',
  'Unknown values (release dates, links) are null on purpose: they are not announced.',
].join('\n') + '\n');
add('games.json', JSON.stringify(catalog.games.map((g) => ({ id: g.id, name: g.name, status: g.status, releaseDate: g.releaseDate, description: g.description, publicScreenshots: g.media.length })), null, 2) + '\n');
for (const a of approved) {
  add(`wiki/${a.id}.ja.md`, `# ${a.title.ja}\n\nversion: ${a.version} / updated: ${a.updated}\n\n${a.body.ja}\n`);
  if (a.body.en) add(`wiki/${a.id}.en.md`, `# ${a.title.en ?? a.title.ja}\n\nversion: ${a.version} / updated: ${a.updated}\n\n${a.body.en}\n`);
}
// minimal ZIP writer (deflate), fixed timestamp for reproducible output
const dosTime = 0, dosDate = ((2026 - 1980) << 9) | (12 << 5) | 6;
const chunks = []; const central = []; let offset = 0;
for (const f of files) {
  const name = Buffer.from(f.name, 'utf8'); const comp = zlib.deflateRawSync(f.data, { level: 9 }); const crc = zlib.crc32(f.data);
  const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(8, 8); h.writeUInt16LE(dosTime, 10); h.writeUInt16LE(dosDate, 12);
  h.writeUInt32LE(crc, 14); h.writeUInt32LE(comp.length, 18); h.writeUInt32LE(f.data.length, 22); h.writeUInt16LE(name.length, 26); h.writeUInt16LE(0, 28);
  chunks.push(h, name, comp);
  const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(8, 10); c.writeUInt16LE(dosTime, 12); c.writeUInt16LE(dosDate, 14);
  c.writeUInt32LE(crc, 16); c.writeUInt32LE(comp.length, 20); c.writeUInt32LE(f.data.length, 24); c.writeUInt16LE(name.length, 28); c.writeUInt32LE(offset, 42);
  central.push(c, name);
  offset += h.length + name.length + comp.length;
}
const cd = Buffer.concat(central);
const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
fs.mkdirSync(path.join(dist, 'downloads'), { recursive: true });
fs.writeFileSync(path.join(dist, 'downloads/rasco-wiki-public.zip'), Buffer.concat([...chunks, cd, end]));

// 2b) RSS 2.0 feed of published news (REV.05 Q148). Scheduled articles (publishAt in the future) are excluded.
{
  const news = JSON.parse(fs.readFileSync(path.join(root, 'src/content/news.json'), 'utf8'));
  const origin = (process.env.VITE_SITE_ORIGIN || 'https://teamrasco.website').replace(/\/$/, '');
  const site = origin + BASE;
  const esc = (x) => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const text = (h) => String(h).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 400);
  const now = Date.now();
  const items = news.articles.filter((a) => !a.publishAt || Date.parse(a.publishAt) <= now).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 50);
  const xml = ['<?xml version="1.0" encoding="UTF-8"?>', '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel>',
    '<title>RASCO Navigator — News Center</title>', `<link>${esc(site)}news</link>`, `<atom:link href="${esc(site)}feed.xml" rel="self" type="application/rss+xml"/>`,
    '<description>TEAM RASCO official news. MAKE WORLDS. MOVE PEOPLE.</description>', '<language>ja</language>',
    ...items.map((a) => `<item><title>${esc(a.title.ja)}</title><link>${esc(site)}news/${esc(a.id)}</link><guid isPermaLink="true">${esc(site)}news/${esc(a.id)}</guid><pubDate>${new Date(a.publishAt || `${a.date}T00:00:00+09:00`).toUTCString()}</pubDate><category>${esc(a.category || 'official')}</category><description>${esc(text(a.bodyHtml))}</description></item>`),
    '</channel></rss>'].join('\n');
  fs.writeFileSync(path.join(dist, 'feed.xml'), xml + '\n');
}

// 3) service worker: precache the app shell + brand + icons (not game media: fetched on demand, cached at runtime)
const all = walk(dist).filter((f) => !f.endsWith('.map') && !f.endsWith('404.html') && !f.endsWith('sw.js'));
const precache = all.filter((f) => /\/(assets|icons)\//.test(f) || /index\.html$|manifest\.webmanifest$/.test(f) || /\/brand\/rasco-(primary-square|dark-transparent|landscape)\./.test(f)).map(rel);
const hash = crypto.createHash('sha256');
for (const f of all.sort()) hash.update(rel(f)).update(fs.readFileSync(f));
const version = hash.digest('hex').slice(0, 12);
const sw = fs.readFileSync(path.join(root, 'scripts/sw.template.js'), 'utf8')
  .replaceAll('__VERSION__', version)
  .replaceAll('__BASE__', BASE)
  .replace('__PRECACHE__', JSON.stringify([BASE, ...precache.filter((p) => p !== BASE + 'index.html')]));
fs.writeFileSync(path.join(dist, 'sw.js'), sw);
console.log(`postbuild: 404.html, wiki zip (${files.length} files), sw.js v${version} (${precache.length} precached)`);
