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

async function mocked(log) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'ja-JP' });
  await ctx.addInitScript(() => sessionStorage.setItem('rasco.startup.session', '1'));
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
    if (p === '/rest/v1/published_content') return json(u.searchParams.get('kind') === 'eq.news' ? NEWS : []);
    if (p === '/rest/v1/public_community_links') return json([{ key: 'game:almaz-online', url: 'https://discord.gg/abcDEF12' }, { key: 'team', url: 'https://evil.example/not-discord' }]);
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
  await page.waitForSelector('[data-game="almaz-online"] a[href="https://discord.gg/abcDEF12"]');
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
  assert(/保存/.test(out) && !/送信も完了/.test(out), 'outcome text not honest: ' + out);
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
  await page.click('form button[type=submit]');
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

await check('staff console: Supabase requests are never cached by the service worker', async () => {
  const sw = fs.readFileSync(new URL('../../dist/sw.js', import.meta.url), 'utf8');
  assert(/url\.origin !== self\.location\.origin\) return/.test(sw), 'cross-origin guard missing');
});

await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
