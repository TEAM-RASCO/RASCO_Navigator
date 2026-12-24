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

// 0) search-engine ownership tags (public values from repository Variables; unset = no tag). Must run before the
//    404.html copy so deep links carry the same tags.
{
  const VERIFY = [
    ['SITE_VERIFY_GOOGLE', 'google-site-verification'], ['SITE_VERIFY_BING', 'msvalidate.01'],
    ['SITE_VERIFY_YANDEX', 'yandex-verification'], ['SITE_VERIFY_NAVER', 'naver-site-verification'],
    ['SITE_VERIFY_SEZNAM', 'seznam-wmt'], ['SITE_VERIFY_BAIDU', 'baidu-site-verification'],
  ];
  const tags = VERIFY.flatMap(([env, name]) => {
    const v = (process.env[env] || '').trim();
    if (!v) return [];
    if (!/^[A-Za-z0-9_.:=-]{1,200}$/.test(v)) throw new Error(`postbuild: ${env} has unexpected characters`);
    return [`<meta name="${name}" content="${v}" />`];
  });
  if (tags.length) {
    const f = path.join(dist, 'index.html');
    fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace('</head>', `    ${tags.join('\n    ')}\n  </head>`));
  }
}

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

// 2b') sitemap.xml + robots.txt + IndexNow key file, for search engines (Google, Bing → ChatGPT search, Yandex,
//      Naver, Seznam, Yep …). Only real, public pages; scheduled news and unapproved wiki articles are left out.
{
  const origin = (process.env.VITE_SITE_ORIGIN || 'https://teamrasco.website').replace(/\/$/, '');
  const site = origin + BASE;
  const esc = (x) => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const news = JSON.parse(fs.readFileSync(path.join(root, 'src/content/news.json'), 'utf8'));
  const authors = JSON.parse(fs.readFileSync(path.join(root, 'src/content/authors.json'), 'utf8'));
  const day = (d) => (d && /^\d{4}-\d{2}-\d{2}/.test(d) ? d.slice(0, 10) : null);
  const now = Date.now();
  const urls = [
    ...['', 'games', 'news', 'wiki', 'downloads', 'community', 'about', 'authors', 'calendar', 'archive', 'updates', 'blog', 'blog/team', 'blog/cartoon', 'blog/hita', 'blog/team/archive', 'blog/cartoon/archive', 'blog/hita/archive'].map((p) => ({ p })),
    ...catalog.games.map((g) => ({ p: `games/${g.id}`, title: g.name, desc: g.description.ja, image: g.media.find((m) => m.kind === 'hero') })),
    ...news.articles.filter((a) => !a.publishAt || Date.parse(a.publishAt) <= now).map((a) => ({ p: `news/${a.id}`, d: day(a.updated || a.date) })),
    ...wiki.articles.filter((a) => a.approvedForPublic === true).map((a) => ({ p: `wiki/${a.id}`, d: day(a.updated), title: a.title.ja, desc: a.summary?.ja })),
    ...authors.authors.map((a) => ({ p: `authors/${a.id}` })),
  ];
  // GitHub Pages answers unknown paths with 404.html *and HTTP 404*, which search engines drop. Give every listed
  // page its own copy of index.html (HTTP 200) with a canonical link; directory URLs end in "/" to avoid a redirect.
  const shell = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
  for (const u of urls) {
    u.p = u.p ? u.p + '/' : '';
    // per-page title / description for search engines and link previews (attribute-escaped)
    const attr = (x) => esc(x).replace(/"/g, '&quot;');
    let html = shell;
    if (u.title) html = html.replace(/<title>[^<]*<\/title>/, () => `<title>${esc(u.title)} — RASCO Navigator</title>`)
      .replace(/(<meta property="og:title" content=")[^"]*/, (_, a) => a + attr(u.title));
    if (u.desc) html = html.replace(/(<meta (?:name="description"|property="og:description") content=")[^"]*/g, (_, a) => a + attr(u.desc));
    html = html.replace('</head>', `    <link rel="canonical" href="${esc(site + u.p)}" />\n    <meta property="og:url" content="${esc(site + u.p)}" />\n    <meta property="og:image" content="${esc(site)}${u.image ? `${u.image.src.slice(1)}-${Math.max(...u.image.widths)}.webp` : 'brand/rasco-landscape.jpg'}" />\n    <meta name="twitter:card" content="summary_large_image" />\n  </head>`);
    const dir = path.join(dist, u.p);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'index.html'), html);
  }
  const xml = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls.map(({ p, d }) => `<url><loc>${esc(site + p)}</loc>${d ? `<lastmod>${d}</lastmod>` : ''}</url>`), '</urlset>'].join('\n');
  fs.writeFileSync(path.join(dist, 'sitemap.xml'), xml + '\n');
  fs.writeFileSync(path.join(dist, 'robots.txt'), [
    'User-agent: *', 'Allow: /', `Disallow: ${BASE}admin`, '', `Sitemap: ${site}sitemap.xml`, '',
  ].join('\n'));
  // IndexNow: the key is public by design (it only proves that pings for this host come from its owner)
  const key = (process.env.INDEXNOW_KEY || '').trim();
  if (key) {
    if (!/^[A-Za-z0-9-]{8,128}$/.test(key)) throw new Error('postbuild: INDEXNOW_KEY must be 8-128 letters, digits or dashes');
    fs.writeFileSync(path.join(dist, `${key}.txt`), key);
  }
  console.log(`postbuild: sitemap.xml (${urls.length} URLs), robots.txt${key ? ', IndexNow key file' : ''}`);
}

// 2c) simple page for old browsers / no JavaScript (REV.06 Q253): static HTML, no script, no images, public text only
{
  const news = JSON.parse(fs.readFileSync(path.join(root, 'src/content/news.json'), 'utf8'));
  const esc = (x) => String(x ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const ALLOWED = new Set(['p', 'h2', 'h3', 'h4', 'ul', 'ol', 'li', 'strong', 'em', 'b', 'i', 'br', 'blockquote', 'a', 'code']);
  const clean = (h) => String(h)
    .replace(/<(script|style|iframe|object|template)[\s\S]*?<\/\1>/gi, '')
    .replace(/<\/?([a-z0-9]+)([^>]*)>/gi, (m, tag, attrs) => {
      const t = tag.toLowerCase(); if (!ALLOWED.has(t)) return '';
      if (m.startsWith('</')) return `</${t}>`;
      if (t === 'a') { const href = /href="([^"]*)"/i.exec(attrs)?.[1] ?? ''; return /^(https:\/\/|\/(?!\/))/.test(href) ? `<a href="${esc(href)}" rel="noopener noreferrer">` : '<a>'; }
      return `<${t}>`;
    });
  const now = Date.now();
  const items = news.articles.filter((a) => !a.publishAt || Date.parse(a.publishAt) <= now).sort((a, b) => b.date.localeCompare(a.date));
  const html = `<!doctype html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>RASCO Navigator — Simple</title><meta name="robots" content="noindex">
<style>body{font-family:sans-serif;max-width:760px;margin:0 auto;padding:12px;line-height:1.6;color:#111;background:#fff}h1{font-size:1.4em}article{border-top:1px solid #999;padding:8px 0}a{color:#0645ad}small{color:#444}</style>
</head><body>
<h1>RASCO Navigator — TEAM RASCO</h1>
<p>簡易版です。古いブラウザや JavaScript が使えない環境向けの、文字だけのページです。<br>This is the simple, text-only version for older browsers. <a href="${BASE}">通常版 / Full site</a></p>
<h2>ゲーム / Games</h2><ul>
${catalog.games.map((g) => `<li><strong>${esc(g.name)}</strong> — ${esc(g.description?.ja ?? '')}${g.description?.en ? `<br><small lang="en">${esc(g.description.en)}</small>` : ''}${g.releaseDate ? `<br><small>${esc(g.releaseDate)}</small>` : ''}</li>`).join('\n')}
</ul>
<h2>ニュース / News</h2>
${items.length ? '' : '<p>現在、公開中のお知らせはありません。/ No news yet.</p>'}
${items.map((a) => `<article id="${esc(a.id)}"><h3>${esc(a.title.ja)}</h3>${a.title.en ? `<p lang="en"><small>${esc(a.title.en)}</small></p>` : ''}<p><small>${esc(a.date)}</small></p>${clean(a.bodyHtml)}</article>`).join('\n')}
<p><small>© TEAM RASCO · build ${esc(process.env.BUILD_SEQ || 'local')}</small></p>
</body></html>
`;
  fs.mkdirSync(path.join(dist, 'simple'), { recursive: true });
  fs.writeFileSync(path.join(dist, 'simple/index.html'), html);
}

// 3) service worker: precache the app shell + brand + icons (not game media: fetched on demand, cached at runtime)
const all = walk(dist).filter((f) => !f.endsWith('.map') && !f.endsWith('404.html') && !f.endsWith('sw.js'));
const precache = all.filter((f) => /\/(assets|icons)\//.test(f) || f === path.join(dist, "index.html") || /manifest\.webmanifest$/.test(f) || /\/brand\/rasco-(primary-square|dark-transparent|landscape)\./.test(f)).map(rel);
const hash = crypto.createHash('sha256');
for (const f of all.sort()) hash.update(rel(f)).update(fs.readFileSync(f));
const version = hash.digest('hex').slice(0, 12);
const soundHash = crypto.createHash('sha256');
for (const f of all.filter((f) => f.includes(`${path.sep}sound${path.sep}`)).sort()) soundHash.update(rel(f)).update(fs.readFileSync(f));
const sw = fs.readFileSync(path.join(root, 'scripts/sw.template.js'), 'utf8')
  .replaceAll('__VERSION__', version)
  .replaceAll('__SOUNDVER__', soundHash.digest('hex').slice(0, 10))
  .replaceAll('__BASE__', BASE)
  .replace('__PRECACHE__', JSON.stringify([BASE, ...precache.filter((p) => p !== BASE + 'index.html')]));
fs.writeFileSync(path.join(dist, 'sw.js'), sw);
console.log(`postbuild: 404.html, simple/, feed.xml, wiki zip (${files.length} files), sw.js v${version} (${precache.length} precached)`);
