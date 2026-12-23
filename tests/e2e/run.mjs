// Browser acceptance checks against a running production preview (npm run build && npm run preview).
// Usage: CHROME_PATH=/path/to/chrome node tests/e2e/run.mjs [baseUrl] [shotDir]
// Uses playwright-core with an installed Chrome/Chromium (no browser download). Prints PASS/FAIL lines and a JSON summary.
import { chromium } from 'playwright-core';
import fs from 'node:fs';

const base = (process.argv[2] ?? 'http://localhost:4173').replace(/\/$/, '');
const P = new URL(base).pathname.replace(/\/$/, ''); // deploy base path ('' at a domain root, '/RASCO_Navigator' on GitHub Pages)
const shots = process.argv[3] ?? '';
if (shots) fs.mkdirSync(shots, { recursive: true });
const exe = process.env.CHROME_PATH ?? ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((p) => fs.existsSync(p));
const browser = await chromium.launch({ executablePath: exe });
const results = [];
const check = async (name, fn) => {
  try { const d = await fn(); results.push({ name, result: 'PASS', detail: d ?? null }); console.log('PASS', name, d ? JSON.stringify(d).slice(0, 200) : ''); }
  catch (e) { results.push({ name, result: 'FAIL', detail: String(e).slice(0, 500) }); console.log('FAIL', name, String(e).slice(0, 500)); }
};
const assert = (c, m) => { if (!c) throw new Error(m); };
async function newPage({ width = 1280, height = 800, prefs = null, startup = false, locale = 'ja-JP', reduced = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, locale, reducedMotion: reduced ? 'reduce' : 'no-preference', hasTouch: width < 900, isMobile: width < 600 });
  const page = await ctx.newPage();
  page.errors = [];
  page.on('console', (m) => { if (m.type() === 'error') page.errors.push(m.text()); });
  page.on('pageerror', (e) => page.errors.push(String(e)));
  await page.addInitScript(([p, s]) => { if (!s && !sessionStorage.getItem('e2e.init')) sessionStorage.setItem('rasco.startup.session', '1'); sessionStorage.setItem('e2e.init', '1'); localStorage.setItem('rasco.firstrun.done', '1'); if (p && !localStorage.getItem('rasco.prefs.v1')) localStorage.setItem('rasco.prefs.v1', p); }, [prefs ? JSON.stringify(prefs) : null, startup]);
  return { ctx, page };
}

const ROUTES = ['/', '/games', '/games/mode-city-rp', '/games/mode-city-wars', '/games/almaz-online', '/games/meridian-blue-christmas', '/news', '/wiki', '/wiki/meridian-blue-christmas', '/wiki/esyverse-connection', '/downloads', '/community', '/about', '/settings', '/search', '/calendar', '/network', '/authors', '/archive', '/updates', '/clock', '/translations', '/diagnostics', '/admin', '/no-such-page'];
const WIDTHS = [360, 390, 768, 1280, 1920];

await check('all routes render via deep link, have one h1, no console errors', async () => {
  const { ctx, page } = await newPage();
  const out = {};
  for (const r of ROUTES) {
    const res = await page.goto(base + r); await page.waitForSelector('main h1');
    assert(res.status() < 500, `${r} status ${res.status()}`);
    const h1 = await page.locator('main h1').count();
    assert(h1 === 1, `${r}: ${h1} h1`);
    out[r] = await page.locator('main h1').innerText();
  }
  assert(page.errors.length === 0, page.errors.join('\n'));
  await ctx.close(); return out;
});

await check('no horizontal scroll at 360/390/768/1280/1920 on every route', async () => {
  const bad = [];
  for (const w of WIDTHS) {
    const { ctx, page } = await newPage({ width: w, height: 900 });
    for (const r of ROUTES) {
      await page.goto(base + r); await page.waitForSelector('main h1'); await page.waitForTimeout(150);
      const sw = await page.evaluate(() => document.documentElement.scrollWidth);
      if (sw > w) bad.push(`${w}px ${r}: scrollWidth ${sw}`);
      if (shots && ['/', '/games/almaz-online', '/games/mode-city-rp', '/settings'].includes(r)) await page.screenshot({ path: `${shots}/w${w}${r.replace(/\//g, '_') || '_home'}.png`, fullPage: true });
    }
    await ctx.close();
  }
  assert(bad.length === 0, bad.join('\n')); return { widths: WIDTHS, routes: ROUTES.length };
});

await check('client navigation, back/forward and refresh keep the route', async () => {
  const { ctx, page } = await newPage();
  await page.goto(base + '/');
  await page.click(`#sidebar a[href="${P}/games"]`); await page.waitForURL('**/games');
  await page.click(`a[href="${P}/games/almaz-online"]`); await page.waitForURL('**/games/almaz-online');
  await page.goBack(); await page.waitForURL('**/games'); assert((await page.locator('main h1').innerText()).length > 0, 'no h1 after back');
  await page.goForward(); await page.waitForURL('**/games/almaz-online');
  await page.reload(); await page.waitForSelector('main h1');
  assert((await page.locator('main h1').innerText()) === 'ALMAZ ONLINE', 'refresh lost route');
  await ctx.close();
});

await check('every internal link resolves (no dead links) and every button has an accessible name', async () => {
  const { ctx, page } = await newPage();
  const seen = new Set(); const dead = []; const unnamed = [];
  for (const r of ROUTES.filter((x) => x !== '/no-such-page')) {
    await page.goto(base + r); await page.waitForSelector('main h1');
    for (const h of await page.$$eval(`a[href^="${P}/"]`, (as) => as.map((a) => a.getAttribute('href')))) seen.add(h.slice(P.length));
    for (const n of await page.$$eval('button', (bs) => bs.filter((b) => !(b.getAttribute('aria-label') || b.textContent.trim())).map((b) => b.outerHTML.slice(0, 80)))) unnamed.push(`${r}: ${n}`);
  }
  for (const h of seen) {
    if (/\.(zip|png|jpg|webp|xml)$/.test(h)) { const s = (await page.request.get(base + h)).status(); if (s !== 200) dead.push(`${h} ${s}`); continue; }
    await page.goto(base + h); await page.waitForSelector('main h1');
    if (await page.locator('.notfound').count()) dead.push(h);
  }
  assert(!dead.length && !unnamed.length, [...dead, ...unnamed].join('\n'));
  await ctx.close(); return { links: [...seen] };
});

await check('MODE CITY RP: zero images, explicit no-media text, no Play link, date unset', async () => {
  const { ctx, page } = await newPage();
  await page.goto(base + '/games/mode-city-rp'); await page.waitForSelector('main h1');
  const imgs = await page.locator('main img').count();
  const text = await page.locator('main').innerText();
  const play = await page.locator('main a:not([href^="#"])', { hasText: /^プレイ/ }).count(); // in-page section links ("プレイ" = gameplay section) are not play links
  assert(imgs === 0, `RP page has ${imgs} images`);
  assert(text.includes('ゲーム画面は未公開 / Gameplay media not yet available'), 'no-media text missing');
  assert(text.includes('未定'), 'release should be 未定');
  assert(play === 0, 'play link present');
  await page.goto(base + '/'); await page.waitForSelector('main h1');
  assert(await page.locator('[data-game="mode-city-rp"] img').count() === 0, 'RP card has an image on home');
  await ctx.close();
});

await check('home: RP and WARS side by side in the near-release panel, ALMAZ featured', async () => {
  const { ctx, page } = await newPage({ width: 1280 });
  await page.goto(base + '/'); await page.waitForSelector('main h1');
  const soon = await page.$$eval('.panel-soon .game-card', (cs) => cs.map((c) => ({ id: c.dataset.game, top: Math.round(c.getBoundingClientRect().top) })));
  assert(soon.length === 2 && soon[0].id === 'mode-city-rp' && soon[1].id === 'mode-city-wars', JSON.stringify(soon));
  assert(soon[0].top === soon[1].top, 'not side by side');
  assert(await page.locator('.panel-featured article[data-game="almaz-online"]').count() === 1, 'ALMAZ not featured');
  await ctx.close(); return soon;
});

await check('captured media: every published image loads with real pixels and alt text', async () => {
  const { ctx, page } = await newPage({ width: 1920, height: 1080 });
  const out = {};
  for (const g of ['mode-city-wars', 'almaz-online']) {
    await page.goto(base + `/games/${g}`); await page.waitForSelector('main h1');
    await page.evaluate(async () => { for (const i of document.querySelectorAll('main img')) { i.loading = 'eager'; } await new Promise((r) => setTimeout(r, 1500)); });
    const imgs = await page.$$eval('main img', (is) => is.map((i) => ({ src: i.currentSrc, ok: i.complete && i.naturalWidth > 0, alt: i.alt })));
    const bad = imgs.filter((i) => !i.ok || !i.alt);
    assert(!bad.length, JSON.stringify(bad));
    out[g] = imgs.length;
  }
  await ctx.close(); return out;
});

await check('four themes apply and persist across reload', async () => {
  const { ctx, page } = await newPage();
  const seen = {};
  for (const th of ['emerald', 'professional', 'almaz-heritage', 'navigator-blue']) {
    await page.goto(base + '/settings'); await page.waitForSelector('main h1');
    await page.click(`label[data-theme-preview="${th}"]`);
    await page.reload(); await page.waitForSelector('main h1');
    const cur = await page.evaluate(() => [document.documentElement.dataset.theme, getComputedStyle(document.querySelector('.toolbar')).backgroundImage.slice(0, 60)]);
    assert(cur[0] === th, `theme ${th} not persisted (${cur[0]})`);
    seen[th] = cur[1];
    if (shots) await page.screenshot({ path: `${shots}/theme_${th}.png` });
  }
  assert(new Set(Object.values(seen)).size === 4, 'themes look identical');
  await ctx.close();
});

await check('15 UI languages switch (flag + name picker), persist; Arabic is RTL with mirrored layout', async () => {
  const { ctx, page } = await newPage();
  const out = {};
  for (const l of ['en', 'bn', 'es', 'fr', 'de', 'pt', 'ru', 'ar', 'hi', 'ko', 'zh-Hans', 'zh-Hant', 'id', 'am', 'ja']) {
    await page.goto(base + '/settings'); await page.waitForSelector('main h1');
    await page.check(`input[name="lang"][value="${l}"]`);
    await page.reload(); await page.waitForSelector('main h1');
    const s = await page.evaluate((P) => ({ lang: document.documentElement.lang, dir: document.documentElement.dir, nav: document.querySelector(`#sidebar a[href="${P}/games"]`).textContent.trim(), sideX: Math.round(document.querySelector('#sidebar').getBoundingClientRect().left) }), P);
    assert(s.lang === l, `lang ${s.lang}`);
    assert(s.dir === (l === 'ar' ? 'rtl' : 'ltr'), `dir ${s.dir}`);
    if (l === 'ar') { assert(s.sideX > 600, `sidebar not mirrored in RTL (left=${s.sideX})`); if (shots) await page.screenshot({ path: `${shots}/rtl_ar_settings.png` }); }
    out[l] = s.nav;
  }
  await ctx.close(); return out;
});

await check('browser language preference is used on first visit (fr-FR → fr)', async () => {
  const { ctx, page } = await newPage({ locale: 'fr-FR' });
  await page.goto(base + '/'); await page.waitForSelector('main h1');
  const lang = await page.evaluate(() => document.documentElement.lang);
  assert(lang === 'fr', lang); await ctx.close();
});

await check('startup: shown on a new visit, skippable, not repeated within the session, "never" respected', async () => {
  const { ctx, page } = await newPage({ startup: true });
  await page.goto(base + '/'); await page.waitForSelector('.startup');
  const greet = await page.locator('.startup-greet').innerText();
  // REV.02: no visible skip button; a screen-reader skip button and Esc remain
  await page.locator('.startup button.sr-only').evaluate((b) => b.click()); await page.waitForSelector('.startup', { state: 'detached' });
  await page.reload(); await page.waitForSelector('main h1'); await page.waitForTimeout(300);
  assert(await page.locator('.startup').count() === 0, 'repeated within session');
  await ctx.close();
  const b = await newPage({ startup: true });
  await b.page.goto(base + '/'); await b.page.waitForSelector('.startup');
  await b.page.keyboard.press('Escape'); await b.page.waitForSelector('.startup', { state: 'detached' });
  await b.ctx.close();
  const n = await newPage({ startup: true, prefs: { startup: 'never' } });
  await n.page.goto(base + '/'); await n.page.waitForSelector('main h1'); await n.page.waitForTimeout(400);
  assert(await n.page.locator('.startup').count() === 0, 'shown despite never');
  await n.ctx.close();
  const r = await newPage({ startup: true, reduced: true });
  await r.page.goto(base + '/'); await r.page.waitForSelector('.startup');
  const t0 = Date.now(); await r.page.waitForSelector('.startup', { state: 'detached', timeout: 5000 });
  const motion = await r.page.evaluate(() => document.documentElement.dataset.motion);
  await r.ctx.close();
  assert(motion === 'reduce', 'reduced motion not applied');
  return { greet, reducedAutoCloseMs: Date.now() - t0 };
});

await check('sound is muted by default and toggles with aria-pressed', async () => {
  const { ctx, page } = await newPage();
  await page.goto(base + '/'); await page.waitForSelector('main h1');
  const btn = page.locator('.tb-sound');
  assert(await btn.getAttribute('aria-pressed') === 'false', 'not muted by default');
  await btn.click(); assert(await btn.getAttribute('aria-pressed') === 'true', 'toggle failed');
  await ctx.close();
});

await check('keyboard: skip link first, focus visible, sidebar toggle, mobile drawer with Esc', async () => {
  const { ctx, page } = await newPage();
  await page.goto(base + '/'); await page.waitForSelector('main h1');
  await page.keyboard.press('Tab');
  assert(await page.evaluate(() => document.activeElement.classList.contains('skip-link')), 'skip link not first');
  const ring = await page.evaluate(() => getComputedStyle(document.activeElement).boxShadow);
  assert(ring && ring !== 'none', 'no focus ring');
  await page.click('.tb-sidebar'); assert(await page.evaluate(() => document.querySelector('.app').dataset.sidebar) === 'closed', 'sidebar did not close');
  await page.reload(); await page.waitForSelector('main h1');
  assert(await page.evaluate(() => document.querySelector('.app').dataset.sidebar) === 'closed', 'sidebar state not persisted');
  await page.click('.tb-sidebar');
  await ctx.close();
  const m = await newPage({ width: 390, height: 844 });
  await m.page.goto(base + '/'); await m.page.waitForSelector('main h1');
  await m.page.click('.tb-sidebar'); await m.page.waitForTimeout(300);
  assert(await m.page.evaluate(() => document.querySelector('.app').dataset.drawer) === 'open', 'drawer not open');
  if (shots) await m.page.screenshot({ path: `${shots}/mobile_drawer.png` });
  await m.page.keyboard.press('Escape'); await m.page.waitForTimeout(300);
  assert(await m.page.evaluate(() => document.querySelector('.app').dataset.drawer) === 'closed', 'Esc did not close drawer');
  await m.ctx.close();
});

await check('community/contact and votes show truthful unconfigured states (no fake links or counts)', async () => {
  const { ctx, page } = await newPage();
  await page.goto(base + '/community'); await page.waitForSelector('main h1');
  assert(await page.locator('main a[href^="http"], main a[href^="mailto"]').count() === 0, 'external contact link present');
  // 4 contact rows + Discord for each of the 4 games
  assert(await page.locator('[data-unset="true"]').count() === 8, 'unset states missing');
  // on-site forms are not offered without a backend; nothing pretends to send
  assert(await page.locator('main form').count() === 0, 'form shown without backend');
  assert(await page.locator('main .notice-warn').count() >= 2, 'form unavailable notice missing');
  await page.goto(base + '/games/mode-city-wars'); await page.waitForSelector('main h1');
  assert(await page.locator('.vote button:disabled').count() === 2, 'vote buttons should be disabled');
  assert(await page.locator('.vote-count').count() === 0, 'vote counts shown without backend');
  await ctx.close();
});

await check('PWA: manifest, icons, service worker, offline shell', async () => {
  const { ctx, page } = await newPage();
  await page.goto(base + '/'); await page.waitForSelector('main h1');
  const man = await (await page.request.get(base + '/manifest.webmanifest')).json();
  for (const i of man.icons) assert((await page.request.get(new URL(i.src, base + '/manifest.webmanifest').href)).status() === 200, `icon ${i.src}`);
  assert(man.icons.some((i) => i.sizes === '512x512') && man.icons.some((i) => i.sizes === '192x192'), 'icon sizes');
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload(); await page.waitForSelector('main h1');
  const controlled = await page.evaluate(() => !!navigator.serviceWorker.controller);
  const caches_ = await page.evaluate(async () => (await caches.keys()));
  await ctx.setOffline(true);
  await page.goto(base + '/games'); await page.waitForSelector('main h1', { timeout: 10000 });
  const offlineStatus = await page.locator('.statusbar [role="status"]').innerText();
  await ctx.setOffline(false);
  assert(controlled, 'page not controlled by SW');
  return { caches: caches_, offlineStatus };
});

await check('public wiki ZIP downloads and contains only public text files', async () => {
  const { ctx, page } = await newPage();
  const r = await page.request.get(base + '/downloads/rasco-wiki-public.zip');
  assert(r.status() === 200, `status ${r.status()}`);
  const buf = await r.body();
  const names = []; let p = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const n = buf.readUInt16LE(p + 10); p = buf.readUInt32LE(p + 16);
  for (let i = 0; i < n; i++) { const l = buf.readUInt16LE(p + 28), e = buf.readUInt16LE(p + 30), c = buf.readUInt16LE(p + 32); names.push(buf.toString('utf8', p + 46, p + 46 + l)); p += 46 + l + e + c; }
  assert(names.every((x) => /\.(md|json)$/.test(x)), names.join(','));
  await ctx.close(); return names;
});

await check('admin mode: hidden from nav, noindex, block editing with live preview, image upload, save opens a PR (GitHub API mocked)', async () => {
  const { ctx, page } = await newPage({ width: 1440, height: 900 });
  const gh = [];
  await page.route('https://api.github.com/**', async (route) => {
    const req = route.request(); const u = new URL(req.url()).pathname; const body = req.postDataJSON?.() ?? null;
    gh.push({ m: req.method(), u, body, auth: req.headers().authorization });
    const j = (x, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(x) });
    if (u === '/user') return j({ login: 'tester' });
    if (u === '/repos/team/site') return j({ permissions: { push: true } });
    if (u.endsWith('/git/ref/heads/main')) return j({ object: { sha: 'BASE' } });
    if (u.endsWith('/git/commits/BASE')) return j({ tree: { sha: 'T0' } });
    if (u.endsWith('/git/blobs')) return j({ sha: 'B' + gh.length }, 201);
    if (u.endsWith('/git/trees')) return j({ sha: 'T1' }, 201);
    if (u.endsWith('/git/commits')) return j({ sha: 'C1' }, 201);
    if (u.endsWith('/git/refs')) return j({}, 201);
    if (u.endsWith('/pulls')) return j({ html_url: 'https://github.com/team/site/pull/1', number: 1 }, 201);
    return j({ message: 'not mocked ' + u }, 404);
  });
  page.on('dialog', (d) => d.accept());
  await page.goto(base + '/');
  assert(await page.locator('nav a[href$="/admin"], aside a[href$="/admin"]').count() === 0, 'admin link visible in navigation');
  await page.goto(base + '/admin'); await page.waitForSelector('main h1');
  assert((await page.locator('main h1').innerText()).includes('管理者モード'), 'h1');
  assert(await page.locator('meta[name="robots"][content*="noindex"]').count() === 1, 'noindex missing');
  // connect
  await page.getByLabel('リポジトリ（所有者/名前）').fill('team/site');
  await page.getByLabel(/アクセストークン/).fill('github_pat_TEST');
  await page.getByRole('button', { name: '接続を確認' }).click();
  await page.getByText('接続しました：tester').waitFor();
  // news article with blocks
  await page.getByRole('tab', { name: 'ニュース' }).click();
  await page.getByRole('button', { name: '＋ 新しい記事' }).click();
  await page.getByLabel('タイトル（日本語・必須）').fill('E2E テスト記事');
  await page.getByRole('button', { name: '＋ 大見出し' }).click();
  await page.getByLabel('大見出し', { exact: true }).fill('見出しです');
  await page.getByRole('button', { name: '＋ 段落' }).click();
  await page.getByLabel('段落', { exact: true }).fill('本文 **太字** <script>alert(1)</script>');
  await page.getByRole('button', { name: '＋ 画像' }).click();
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEklEQVR4nGP4z8CAFWEXHbQSACj/P8Fu7N9hAAAAAElFTkSuQmCC', 'base64');
  await page.locator('.block input[type=file]').setInputFiles({ name: 'shot.png', mimeType: 'image/png', buffer: png });
  await page.getByText('/news/').first().waitFor();
  const prev = page.locator('.admin-preview');
  await prev.locator('h2', { hasText: '見出しです' }).waitFor();
  assert(await prev.locator('strong', { hasText: '太字' }).count() === 1, 'bold not rendered');
  assert(await prev.locator('script').count() === 0, 'script leaked into preview');
  assert(await prev.locator('img').evaluate((i) => i.complete && i.naturalWidth > 0), 'uploaded image not previewed');
  // reorder: move paragraph above heading
  await page.getByRole('button', { name: '段落を上へ' }).click();
  assert((await page.locator('.block-list > li').first().innerText()).includes('段落'), 'reorder failed');
  if (shots) await page.screenshot({ path: `${shots}/admin-news.png`, fullPage: true });
  // save
  await page.getByRole('tab', { name: /保存して送信/ }).click();
  // PHASE 05: the button stays disabled until the Level-0 (public) confirmation is checked
  assert(await page.getByRole('button', { name: /保存して送信（プルリクエストを作成）/ }).isDisabled(), 'save allowed without Level-0 confirmation');
  await page.getByLabel(/機密レベル0/).check();
  await page.getByRole('button', { name: /保存して送信（プルリクエストを作成）/ }).click();
  await page.getByRole('link', { name: /pull\/1|プルリクエスト/ }).first().waitFor();
  const tree = gh.find((c) => c.u.endsWith('/git/trees')).body.tree.map((t) => t.path);
  assert(tree.includes('src/content/news.json'), 'news.json not committed');
  assert(tree.some((p) => /^public\/news\/.+\/shot\.webp$/.test(p)), 'image not committed: ' + tree.join(','));
  assert(gh.every((c) => c.auth === 'Bearer github_pat_TEST'), 'token not used');
  assert(!gh.some((c) => ['PATCH', 'PUT', 'DELETE'].includes(c.m)), 'base branch written');
  assert(page.errors.length === 0, page.errors.join('\n'));
  await ctx.close(); return { committed: tree };
});

await check('MERIDIAN: play / patch links, home and list entry, spoiler switch is opt-in, no donation button when unset', async () => {
  const { ctx, page } = await newPage();
  const play = 'https://wavedash.com/games/meridian-blue-christmas';
  await page.goto(base + '/games/meridian-blue-christmas'); await page.waitForSelector('main h1');
  assert(await page.locator('a.release-play').getAttribute('href') === play, 'PLAY NOW url');
  // really on screen (not clipped by its container)
  assert(await page.locator('a.release-play').evaluate((a) => { const r = a.getBoundingClientRect(); return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('a') === a; }), 'PLAY NOW hidden');
  assert(await page.locator(`main a[href="${play}/patch-notes"]`).count() === 1, 'patch notes url');
  assert(await page.locator('[data-donate="unset"]').count() === 1 && await page.locator('.support-us a').count() === 0, 'donation button while unset');
  for (const r of ['/', '/games']) { await page.goto(base + r); await page.waitForSelector('main h1'); assert(await page.locator('[data-game="meridian-blue-christmas"]').count() > 0, `not listed on ${r}`); }
  await page.goto(base + '/wiki/the-locust'); await page.waitForSelector('main h1');
  assert(await page.locator('.spoiler-body').count() === 0, 'spoilers shown by default');
  await page.getByRole('button', { name: '全文（ネタバレあり）' }).click();
  assert(await page.locator('.spoiler-body').count() === 1, 'full article missing');
  await page.click(`.wiki-main a[href="${P}/wiki/meridian-blue-christmas"]`); await page.waitForURL('**/wiki/meridian-blue-christmas');
  assert(await page.locator('.spoiler-body').count() === 0, 'spoiler choice leaked to another article');
  await page.goto(base + '/wiki/esyverse-connection'); await page.waitForSelector('main h1');
  assert((await page.locator('main').innerText()).includes('このページは現在制作中です'), 'wip text missing');
  assert(page.errors.length === 0, page.errors.join('\n'));
  await ctx.close();
});

await browser.close();
const summary = { base, date: new Date().toISOString(), pass: results.filter((r) => r.result === 'PASS').length, fail: results.filter((r) => r.result === 'FAIL').length, results };
if (shots) fs.writeFileSync(`${shots}/e2e-results.json`, JSON.stringify(summary, null, 2));
console.log(`\n${summary.pass} passed, ${summary.fail} failed`);
process.exit(summary.fail ? 1 : 0);
