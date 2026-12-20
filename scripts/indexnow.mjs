// After a deploy: tell IndexNow search engines (Bing — also used by ChatGPT search, Copilot, DuckDuckGo, Yahoo —
// Yandex, Naver, Seznam, Yep …) which URLs exist, so updates are picked up without re-registering anywhere.
// Reads the live sitemap, so only what is actually published is sent. Google does not take pings: it re-reads the
// sitemap registered in Search Console on its own. No secrets: the IndexNow key is public by design.
const origin = (process.env.SITE_ORIGIN || '').replace(/\/$/, '');
const base = (process.env.SITE_BASE || '/').replace(/\/?$/, '/');
const key = (process.env.INDEXNOW_KEY || '').trim();
if (!origin || !key) { console.log('indexnow: SITE_ORIGIN or INDEXNOW_KEY not set, skipped'); process.exit(0); }
const site = origin + base;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// GitHub Pages can take a minute to serve the new build: wait until the key file is live
let ready = false;
for (let i = 0; i < 10 && !ready; i++) {
  try { const r = await fetch(`${site}${key}.txt`, { cache: 'no-store' }); ready = r.ok && (await r.text()).trim() === key; } catch {}
  if (!ready) await sleep(30_000);
}
if (!ready) { console.log(`indexnow: ${site}${key}.txt not reachable yet, skipped (next deploy will retry)`); process.exit(0); }

const sitemap = await (await fetch(`${site}sitemap.xml`, { cache: 'no-store' })).text();
const urlList = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].replace(/&amp;/g, '&')).slice(0, 10000);
const res = await fetch('https://api.indexnow.org/indexnow', {
  method: 'POST', headers: { 'content-type': 'application/json; charset=utf-8' },
  body: JSON.stringify({ host: new URL(origin).host, key, keyLocation: `${site}${key}.txt`, urlList }),
});
// 200/202 = accepted. Anything else is reported but never fails the deploy.
console.log(`indexnow: ${urlList.length} URLs → HTTP ${res.status} ${res.status === 200 || res.status === 202 ? 'accepted' : await res.text()}`);
