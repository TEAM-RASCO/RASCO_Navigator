// Browser checks of the Supabase-connected UI against a MOCKED backend (no real project, no network).
// Build first with:  VITE_SUPABASE_URL=https://mock.supabase.test VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_mock npm run build
// then serve dist on :4174 and run:  node tests/e2e/backend-mock.mjs http://localhost:4174
import fs from 'node:fs';
import { chromium } from 'playwright-core';

const base = (process.argv[2] ?? 'http://localhost:4174').replace(/\/$/, '');
const exe = process.env.CHROME_PATH ?? ['/opt/pw-browsers/chromium', '/usr/bin/chromium', '/usr/bin/google-chrome'].find((p) => fs.existsSync(p));
const browser = await chromium.launch(exe && !fs.statSync(exe).isDirectory() ? { executablePath: exe } : {});
let pass = 0, fail = 0;
const check = async (name, fn) => {
  try { const d = await fn(); pass++; console.log('PASS', name, d ? JSON.stringify(d).slice(0, 240) : ''); }
  catch (e) { fail++; console.log('FAIL', name, String(e).slice(0, 600)); }
};
const assert = (c, m) => { if (!c) throw new Error(m); };

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = (claims) => `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ exp: Math.floor(Date.now() / 1000) + 3600, ...claims })}.sig`;
const session = (sub, extra = {}) => ({ access_token: jwt({ sub, role: 'authenticated', aal: 'aal1', ...extra }), token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'r-' + sub, user: { id: sub, aud: 'authenticated', role: 'authenticated', email: extra.email ?? '', is_anonymous: !!extra.is_anonymous, app_metadata: {}, user_metadata: {}, created_at: '2026-12-06T00:00:00Z' } });
const NEWS = [
  { id: '11111111-1111-1111-1111-111111111111', kind: 'news', slug: 'navigator-open', game_ids: [], published_at: '2026-12-06T03:00:00Z', updated_at: '2026-12-06T03:00:00Z', author_snapshot: { author_id: 'a1', display_name: 'Cartoon', title_label: 'Founder' }, locale: 'ja', title: 'RASCO Navigator を公開しました', body_md: '## はじめに\n\nテスト本文です。', locale_status: 'DRAFT', reviewed: true },
  { id: '11111111-1111-1111-1111-111111111111', kind: 'news', slug: 'navigator-open', game_ids: [], published_at: '2026-12-06T03:00:00Z', updated_at: '2026-12-06T03:00:00Z', author_snapshot: { author_id: 'a1', display_name: 'Cartoon', title_label: 'Founder' }, locale: 'en', title: 'RASCO Navigator is open', body_md: 'Test body.', locale_status: 'MACHINE_TRANSLATED', reviewed: false },
];

// a real picture for uploads and for the public file addresses
const PNG = await (async () => { const p = await browser.newPage({ viewport: { width: 600, height: 400 } }); await p.setContent('<body style="margin:0;background:linear-gradient(90deg,#c22,#22c)"></body>'); const b = await p.screenshot(); await p.close(); return b; })();
const ME = 'aaaaaaaa-0000-4000-8000-000000000001';
const OWNER = { role: 'OWNER', status: 'ACTIVE', author_id: ME, staff_code: 'RASCO-000001', display_name: 'New Name', title_label: 'Founder', team: 'TEAM RASCO', bio: null, languages: [], profile_url: null, public_visible: true, mfa_required: false, aal: 'aal2',
  avatar_path: null, cover_path: null, links: [], site_id: 'cartoon', can_rename: true, capabilities: ['content.edit', 'content.publish', 'config.manage', 'staff.read', 'staff.manage', 'staff.manage_privileged', 'translation.edit', 'audit.read'] };
/** state of the mocked database for the features of the 2026-12-31 migration */
const fresh = () => ({ me: { ...OWNER }, media: [], entries: [], closed: ['game:almaz-online'], texts: [], blog: { id: 'b1', blog_id: 'cartoon', slug: 'first', title: '最初の記事', body_md: '本文', tags: [], mood: null, published_at: '2026-12-25T03:00:00Z', updated_at: '2026-12-25T03:00:00Z' } });
function newBackend(db, p, body, u, req) {
  const profile = { author_id: ME, staff_code: db.me.staff_code, display_name: db.me.display_name, title_label: 'Founder', team: 'TEAM RASCO', bio: 'テスト用の自己紹介', languages: [], profile_url: null, avatar_path: db.me.avatar_path, cover_path: db.me.cover_path, links: db.me.links, site_id: 'cartoon' };
  const owner = { author_id: ME, display_name: db.me.display_name, title_label: 'Founder', avatar_path: db.me.avatar_path };
  const entry = (k) => db.entries.filter((e) => e.kind === k);
  switch (p) {
    case '/rest/v1/public_authors': return [profile];
    case '/rest/v1/public_blogs': return [{ id: 'team', kind: 'team', title: 'TEAM RASCO チームブログ', title_en: 'Team blog', description: 'd', description_en: null, sort: 0, owner: null }, { id: 'cartoon', kind: 'personal', title: `${db.me.display_name} のブログ`, title_en: `${db.me.display_name}'s blog`, description: 'd', description_en: null, sort: 1, owner }];
    case '/rest/v1/published_blog_posts': return [{ ...db.blog, author_snapshot: owner }];
    case '/rest/v1/public_closed_links': return db.closed.map((key) => ({ key }));
    case '/rest/v1/public_site_entries': return db.entries.filter((e) => e.visible).map(({ kind, id, data, sort }) => ({ kind, id, data, sort, updated_at: '2026-12-30T00:00:00Z' }));
    case '/rest/v1/public_ui_texts': return db.texts;
    case '/rest/v1/public_feature_switches': return [];
    case '/rest/v1/rpc/my_staff_context': return db.me;
    case '/rest/v1/rpc/name_history': return [{ old_name: 'Old Name', new_name: db.me.display_name, changed_by: db.me.display_name, at: '2026-12-29T00:00:00Z' }];
    case '/rest/v1/rpc/update_my_profile': db.me.display_name = body.p_display_name; return null;
    case '/rest/v1/rpc/set_my_links': db.me.links = body.p_links; return null;
    case '/rest/v1/rpc/set_my_picture': { const k = body.p_kind === 'avatar' ? 'avatar_path' : 'cover_path'; const old = db.me[k]; db.me[k] = body.p_path || null; return old; }
    case '/rest/v1/rpc/cms_list': case '/rest/v1/rpc/blog_list_mine': case '/rest/v1/rpc/audit_list': case '/rest/v1/rpc/community_links_all': case '/rest/v1/rpc/view_stats': return [];
    case '/rest/v1/rpc/blog_writable': return [{ id: 'cartoon', kind: 'personal', title: `${db.me.display_name} のブログ` }];
    case '/rest/v1/rpc/media_list': return db.media;
    case '/rest/v1/rpc/media_add': db.media.unshift({ id: `m${db.media.length}`, path: body.p_path, title: body.p_title, alt: body.p_alt, credit: null, width: body.p_width, height: body.p_height, bytes: body.p_bytes, uploaded_by: db.me.display_name, mine: true, uses: 0, created_at: '2026-12-30T00:00:00Z' }); return 'm';
    case '/rest/v1/rpc/entry_list': return entry(body.p_kind).map((e) => ({ ...e, version: e.version, updated_by: db.me.display_name, updated_at: '2026-12-30T00:00:00Z' }));
    case '/rest/v1/rpc/entry_save': { const e = db.entries.find((x) => x.kind === body.p_kind && x.id === body.p_id); if (e) Object.assign(e, { data: body.p_data, visible: body.p_visible, version: e.version + 1 }); else db.entries.push({ kind: body.p_kind, id: body.p_id, data: body.p_data, visible: body.p_visible, sort: body.p_sort, version: 1 }); return 1; }
    case '/rest/v1/rpc/set_ui_text': db.texts = [...db.texts.filter((t) => t.key !== body.p_key || t.locale !== body.p_locale), ...(body.p_value ? [{ locale: body.p_locale, key: body.p_key, value: body.p_value }] : [])]; return null;
    case '/rest/v1/rpc/set_community_closed': db.closed = body.p_closed ? [...db.closed, body.p_key] : db.closed.filter((k) => k !== body.p_key); return null;
    default: return p.startsWith('/storage/v1/object/') && req.method() !== 'GET' ? { Key: p, Id: 'x' } : undefined;
  }
}

async function mocked(log, db = null) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'ja-JP' });
  await ctx.addInitScript(() => { sessionStorage.setItem('rasco.startup.session', '1'); localStorage.setItem('rasco.firstrun.done', '1'); });
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(String(e)));
  let vote = { normal: 0, strong: 0, mine: null };
  await ctx.route('https://mock.supabase.test/**', async (route) => {
    const req = route.request(); const u = new URL(req.url()); const p = u.pathname;
    const body = req.postData() ? (() => { try { return JSON.parse(req.postData()); } catch { return req.postData(); } })() : null;
    log.push({ method: req.method(), path: p, body });
    const json = (o, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body: JSON.stringify(o) });
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    if (p.startsWith('/storage/v1/object/public/')) return route.fulfill({ status: 200, contentType: 'image/png', body: PNG });
    if (db) { const r = newBackend(db, p, body, u, req); if (r !== undefined) return json(r); }
    if (p === '/rest/v1/published_content') return json(u.searchParams.get('kind') === 'eq.news' ? NEWS : []);
    if (p === '/rest/v1/public_community_links') return json([{ key: 'game:demesne-online-wars', url: 'https://discord.gg/abcDEF12' }, { key: 'team', url: 'https://evil.example/not-discord' }]);
    if (p === '/rest/v1/rpc/get_interest_summary') return json(vote);
    if (p === '/auth/v1/signup') return json(session('anon-1', { is_anonymous: true }));
    if (p === '/rest/v1/rpc/set_interest_vote') { vote = { normal: 0, strong: body.p_choice === 'strong' ? 1 : 0, mine: body.p_choice }; return json(vote); }
    if (p === '/functions/v1/support-submit') return json({ ticket: 'RSC-2026-000001', outcome: 'stored' });
    if (p === '/auth/v1/token') return json(session('staff-1', { email: 'editor@example.test' }));
    if (p === '/auth/v1/user') return json(session('staff-1').user);
    if (p === '/rest/v1/rpc/my_staff_context') return json({ role: 'EDITOR', status: 'ACTIVE', author_id: 'a2', staff_code: 'RASCO-000002', display_name: 'Test Editor', title_label: null, team: null, bio: null, languages: [], profile_url: null, public_visible: true, mfa_required: false, aal: 'aal1', capabilities: ['content.edit', 'content.submit'] });
    if (p === '/rest/v1/rpc/cms_list') return json([{ id: '22222222-2222-2222-2222-222222222222', kind: 'news', slug: 'draft-1', status: 'draft', version: 1, title: '下書きの記事', updated_at: '2026-12-06T04:00:00Z', published_at: null, original_author: 'Test Editor', translations: null }]);
    if (p === '/rest/v1/rpc/cms_create') return json('33333333-3333-3333-3333-333333333333');
    if (p === '/auth/v1/logout') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
    return json({ message: 'unmocked ' + p }, 404);
  });
  return { ctx, page };
}

await check('news: CMS article listed with author byline; English shows provisional badge', async () => {
  const log = []; const { ctx, page } = await mocked(log);
  await page.goto(base + '/news'); await page.waitForSelector('text=RASCO Navigator を公開しました');
  assert(await page.locator('.byline', { hasText: 'Cartoon' }).count() === 1, 'byline missing');
  await page.click('text=RASCO Navigator を公開しました'); await page.waitForSelector('article h2');
  assert((await page.locator('article .rich h2').textContent()) === 'はじめに', 'body not rendered');
  await page.evaluate(() => { const p = JSON.parse(localStorage.getItem('rasco.prefs.v1') ?? '{}'); localStorage.setItem('rasco.prefs.v1', JSON.stringify({ ...p, locale: 'en' })); });
  await page.reload(); await page.waitForSelector('article h2');
  const t = await page.locator('article h2').first().textContent();
  assert(t.includes('RASCO Navigator is open') && (await page.locator('.badge-provisional').count()) === 1, 'provisional translation not labeled: ' + t);
  assert(page.errors.length === 0, page.errors.join('|'));
  await ctx.close();
  return { title: t };
});

await check('votes: zero state, anonymous identity on first vote, server count shown', async () => {
  const log = []; const { ctx, page } = await mocked(log);
  await page.goto(base + '/games/almaz-online'); await page.waitForSelector('.vote .vote-count');
  assert(await page.locator('text=まだ投票はありません').count() === 1, 'zero state missing');
  await page.click('.vote-strong'); await page.waitForSelector('.vote-strong[aria-pressed="true"]');
  const paths = log.map((l) => l.path);
  assert(paths.indexOf('/auth/v1/signup') < paths.indexOf('/rest/v1/rpc/set_interest_vote'), 'no anonymous sign-in before vote');
  assert((await page.locator('.vote-strong .vote-count').textContent()).includes('1'), 'count not updated');
  await ctx.close();
  return paths.filter((p) => p.includes('vote') || p.includes('signup'));
});

await check('community: only genuine Discord invites; form shows diagnostics preview and honest outcome; no recipients sent', async () => {
  const log = []; const { ctx, page } = await mocked(log);
  await page.goto(base + '/community'); await page.waitForSelector('#inquiry-subject');
  await page.waitForSelector('[data-game="demesne-online-wars"] a[href="https://discord.gg/abcDEF12"]');
  assert(await page.locator('a[href*="evil.example"]').count() === 0, 'non-Discord link shown');
  assert(await page.locator('#inquiry-panel ~ * .diag-list, .diag-list').count() >= 1, 'diagnostics preview missing');
  await page.selectOption('#inquiry-cat', 'bug');
  await page.fill('#inquiry-subject', '表示の不具合');
  await page.fill('#inquiry-body', 'テストです');
  await page.uncheck('form:has(#inquiry-cat) .diag input[type=checkbox]');
  await page.fill('#inquiry-email', 'visitor@example.test');
  await page.click('form:has(#inquiry-cat) button[type=submit]');
  await page.waitForSelector('text=RSC-2026-000001');
  const out = await page.locator('[role=status]:has-text("RSC-2026-000001")').textContent();
  assert(/受け付けました/.test(out) && !/送信も完了/.test(out), 'outcome text not honest: ' + out);
  const sent = log.find((l) => l.path === '/functions/v1/support-submit').body;
  assert(sent.diagnostics === null, 'diagnostics sent after removal');
  assert(!Object.keys(sent).some((k) => /^(to|cc|bcc|recipients?|from)$/i.test(k)) && !/rasco_to|milo_cc/.test(JSON.stringify(sent)), 'recipient data in request');
  await ctx.close();
  return { sentKeys: Object.keys(sent), outcome: out };
});

await check('staff console: sign-in, capabilities drive tabs, draft list, sign-out clears session', async () => {
  const log = []; const { ctx, page } = await mocked(log);
  await page.goto(base + '/admin'); await page.waitForSelector('#st-email');
  assert(await page.locator('meta[name=robots][content*=noindex]').count() === 1, 'noindex missing');
  await page.fill('#st-email', 'editor@example.test'); await page.fill('#st-pass', 'correct horse battery');
  await page.click('form:has(#st-pass) button[type=submit]');
  await page.waitForSelector('text=下書きの記事');
  const tabs = await page.locator('.admin-tab').allTextContents();
  assert(tabs.includes('記事・Wiki') && !tabs.includes('スタッフ') && !tabs.includes('お問い合わせ') && !tabs.includes('操作履歴'), 'tabs not capability based: ' + tabs);
  await page.click('text=新しい記事を作成'); await page.waitForSelector('#ed-title');
  await page.fill('#ed-title', 'テスト記事');
  await page.click('text=下書きを作成'); await page.waitForSelector('text=下書きの記事');
  const created = log.find((l) => l.path === '/rest/v1/rpc/cms_create').body;
  assert(created.p_kind === 'news' && created.p_title === 'テスト記事' && !('p_author' in created) && !('author_id' in created), 'cms_create payload');
  const before = await page.evaluate(() => Object.keys(sessionStorage).filter((k) => k.startsWith('rasco-staff-auth')).length);
  await page.click('text=サインアウト'); await page.waitForSelector('#st-email');
  const after = await page.evaluate(() => Object.keys(sessionStorage).concat(Object.keys(localStorage)).filter((k) => k.startsWith('rasco-staff-auth')).length);
  assert(before > 0 && after === 0, `session not cleared (${before} → ${after})`);
  assert(page.errors.length === 0, page.errors.join('|'));
  await ctx.close();
  return { tabs, created: Object.keys(created) };
});

const signIn = async (page) => { await page.goto(base + '/admin'); await page.fill('#st-email', 'owner@example.test'); await page.fill('#st-pass', 'correct horse battery'); await page.click('form:has(#st-pass) button[type=submit]'); await page.waitForSelector('.admin-tab'); };
const tab = (page, name) => page.click(`.admin-tab:text-is("${name}")`);

await check('ALMAZ ONLINE Discord: shown as closed without a link, also on a database that does not know the state yet', async () => {
  for (const db of [fresh(), null]) {
    const log = []; const { ctx, page } = await mocked(log, db);
    await page.goto(base + '/community'); await page.waitForSelector('[data-game="almaz-online"] [data-closed]');
    const row = page.locator('[data-game="almaz-online"]');
    assert((await row.textContent()).includes('閉鎖済み') && await row.locator('a').count() === 0, 'closed state wrong: ' + await row.textContent());
    await ctx.close();
  }
});

await check('blog: name and picture come from the profile on every blog page and on the author page', async () => {
  const db = fresh(); db.me.avatar_path = `avatars/${ME}/avatar-1.webp`; const { ctx, page } = await mocked([], db);
  const seen = {};
  for (const path of ['/blog', '/blog/cartoon', '/blog/cartoon/first', '/authors/cartoon', '/authors']) {
    await page.goto(base + path); await page.waitForSelector(`main img[src*="${db.me.avatar_path}"]`);
    const t = await page.locator('#main').innerText();
    seen[path] = t.includes('New Name') && !/Cartoon/.test(t);
    assert(seen[path], `${path}: old name shown or new name missing: ` + (/.{0,40}Cartoon.{0,40}/s.exec(t)?.[0] ?? ''));
  }
  await page.goto(base + '/blog/cartoon/first');
  await page.waitForSelector('.bl-post .writer a[href$="/authors/cartoon"]'); // the byline links to the author page
  assert(page.errors.length === 0, page.errors.join('|'));
  await ctx.close(); return seen;
});

await check('profile: picture is cropped, converted, stored in the own folder and shown; removing works', async () => {
  const db = fresh(); const log = []; const { ctx, page } = await mocked(log, db);
  page.on('dialog', (d) => void d.accept());
  await signIn(page); await tab(page, '自分のプロフィール');
  await page.setInputFiles('.picture-field[data-kind=avatar] input[type=file]', { name: 'me.png', mimeType: 'image/png', buffer: PNG });
  await page.waitForSelector('canvas.crop-avatar');
  const px = () => page.$eval('canvas.crop-avatar', (c) => [...c.getContext('2d').getImageData(c.width / 2, c.height / 2, 1, 1).data].join());
  const before = await px(); await page.focus('canvas.crop-avatar'); for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowRight');
  assert(await px() !== before, 'arrow keys do not move the picture');
  await page.click('text=この範囲で保存'); await page.waitForSelector('text=アイコン画像を保存しました');
  const up = log.find((l) => l.method === 'POST' && l.path.startsWith('/storage/v1/object/avatars/'));
  assert(up && new RegExp(`^/storage/v1/object/avatars/${ME}/avatar-[0-9a-f]{16}\\.webp$`).test(up.path), 'upload path: ' + up?.path);
  assert(db.me.avatar_path === up.path.replace('/storage/v1/object/', ''), 'picture not set');
  await page.waitForSelector(`.picture-field[data-kind=avatar] img[src*="${db.me.avatar_path}"]`);
  await page.setInputFiles('.picture-field[data-kind=avatar] input[type=file]', { name: 'x.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg/>') });
  await page.waitForSelector('text=画像を選んでください');
  await page.click('.picture-field[data-kind=avatar] >> text=外す'); await page.waitForSelector('text=アイコン画像を外しました');
  assert(db.me.avatar_path === null && log.some((l) => l.method === 'DELETE' && l.path === '/storage/v1/object/avatars'), 'old file not removed');
  await page.click('text=リンクを追加'); await page.fill('[aria-label="リンク 1 の名前"]', 'Site'); await page.fill('[aria-label="リンク 1 の URL"]', 'https://example.test/a');
  await page.fill('#pf-name', 'Renamed'); await page.click('form:has(#pf-name) button[type=submit]'); await page.waitForSelector('text=すぐ反映されます');
  assert(db.me.display_name === 'Renamed' && db.me.links.length === 1, 'profile not saved');
  assert(page.errors.length === 0, page.errors.join('|'));
  await ctx.close(); return { path: up.path };
});

await check('media library: add a picture, put it into a blog post, preview shows it', async () => {
  const db = fresh(); const log = []; const { ctx, page } = await mocked(log, db);
  await signIn(page); await tab(page, '画像・資料');
  await page.setInputFiles('input[type=file]', { name: 'photo.png', mimeType: 'image/png', buffer: PNG });
  await page.fill('label:text("画像の説明") + input', '赤と青'); await page.click('button:text-is("登録")'); await page.waitForSelector('.media-grid strong:text("photo")');
  assert(db.media[0].path.startsWith(`media/${ME}/`) && db.media[0].width === 600, JSON.stringify(db.media[0]));
  await tab(page, 'ブログ'); await page.click('text=新しい記事を書く');
  assert((await page.locator('select').first().textContent()).includes('New Name'), 'blog list does not use the profile name');
  await page.fill('.blog-editor textarea', '前の文'); await page.click('text=画像を入れる'); await page.click('.media-grid.compact button');
  assert(/^前の文\n\n!\[赤と青\]\(https:\/\/mock\.supabase\.test\/storage\/v1\/object\/public\/media\/.+\.webp\)/.test(await page.inputValue('.blog-editor textarea')), await page.inputValue('.blog-editor textarea'));
  await page.waitForSelector('.blog-editor-preview img[alt="赤と青"]');
  await tab(page, '記事・Wiki'); await page.click('text=新しい記事を作成'); await page.waitForSelector('#ed-title'); await page.click('text=画像を入れる'); await page.click('.media-grid.compact button');
  await page.waitForSelector('.admin-preview .rich figure img[alt="赤と青"]');
  assert(page.errors.length === 0, page.errors.join('|'));
  await ctx.close();
});

await check('staff entries: status, incident, teaser, archive and links reach the public pages', async () => {
  const db = fresh(); const log = []; const { ctx, page } = await mocked(log, db);
  await signIn(page); await tab(page, '稼働状況・告知');
  await page.click('button:text("ALMAZ ONLINE")'); await page.click('.check:has-text("サイトに公開")'); await page.click('button:text-is("保存")'); await page.waitForSelector('text=保存しました（公開中）');
  await page.click('button:text-is("障害・メンテナンス")'); await page.click('text=新しく登録'); await page.fill('label:text-is("タイトル") + input', '接続の不具合'); await page.fill('label:text-is("内容") + textarea', '調べています'); await page.click('.check:has-text("サイトに公開")'); await page.click('button:text-is("保存")'); await page.waitForSelector('td:has-text("接続の不具合")');
  await page.click('button:text-is("ティザー")'); await page.click('text=新しく登録'); await page.fill('label:text("見出し（作品名") + input', '新しい世界'); await page.fill('label:text-is("文章") + textarea', '続報を待て'); await page.fill('label:text("公開予定") + input', '2027-03'); await page.click('.check:has-text("サイトに公開")'); await page.click('button:text-is("保存")'); await page.waitForSelector('td:has-text("新しい世界")');
  await page.click('button:text-is("アーカイブ資料")'); await page.click('text=新しく登録'); await page.fill('label:text-is("資料名") + input', '旧ロゴ'); await page.fill('label:text-is("年") + input', '2025'); await page.selectOption('label:text-is("種類") + select', 'logo'); await page.click('.check:has-text("サイトに公開")'); await page.click('button:text-is("保存")'); await page.waitForSelector('td:has-text("旧ロゴ")');
  await tab(page, 'サイト設定'); await page.fill('#sl-donate', 'https://example.test/support'); await page.click('form:has(#sl-donate) button'); await page.waitForSelector('text=サイトに表示されます');
  const pub = await ctx.newPage(); pub.errors = []; pub.on('pageerror', (e) => pub.errors.push(String(e)));
  await pub.goto(base + '/'); await pub.waitForSelector('.home .notice:has-text("接続の不具合")');
  await pub.goto(base + '/network'); await pub.waitForSelector('tr[data-service="almaz-online"]:has-text("正常")'); await pub.waitForSelector('.incident-list:has-text("調べています")');
  assert((await pub.locator('#main').innerText()).includes('手動で更新'), 'manual source not named');
  await pub.goto(base + '/games'); await pub.waitForSelector('.teaser:has-text("新しい世界"):has-text("2027年3月")');
  await pub.goto(base + '/archive'); await pub.waitForSelector('.archive-year:has-text("旧ロゴ")'); await pub.waitForSelector('.archive-stopped:has-text("MODE CITY RP")');
  await pub.goto(base + '/community'); await pub.waitForSelector('a[href="https://example.test/support"]');
  assert(pub.errors.length === 0 && page.errors.length === 0, pub.errors.concat(page.errors).join('|'));
  await ctx.close(); return db.entries.map((e) => `${e.kind}:${e.id}`);
});

await check('interface texts: a correction shows on the public page; changed placeholders are refused', async () => {
  const db = fresh(); const { ctx, page } = await mocked([], db);
  await signIn(page); await tab(page, '画面の文言');
  await page.selectOption('.ui-text-tools select >> nth=0', 'ja'); await page.fill('.ui-text-tools input[type=search]', 'archive.title');
  await page.fill('[id="ut-archive.title"]', '保管庫'); await page.click('.ui-texts li:has([id="ut-archive.title"]) button'); await page.waitForSelector('text=開き直すと反映');
  await page.fill('.ui-text-tools input[type=search]', 'author.pictureOf'); await page.fill('[id="ut-author.pictureOf"]', '画像'); await page.click('.ui-texts li:has([id="ut-author.pictureOf"]) button'); await page.waitForSelector('text=記号は、原文と同じ');
  assert(db.texts.length === 1, JSON.stringify(db.texts));
  const pub = await ctx.newPage(); await pub.goto(base + '/archive'); await pub.waitForSelector('h2:text-is("保管庫"), h1:text-is("保管庫")');
  await ctx.close();
});

await check('staff console: Supabase requests are never cached by the service worker', async () => {
  const sw = fs.readFileSync(new URL('../../dist/sw.js', import.meta.url), 'utf8');
  assert(/url\.origin !== self\.location\.origin\) return/.test(sw), 'cross-origin guard missing');
});

await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
