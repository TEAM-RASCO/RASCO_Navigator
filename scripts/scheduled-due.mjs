// Scheduled publishing check (REV.05 Q168/Q286/Q288, 08 §3). Run by .github/workflows/scheduled-publish.yml.
// An article with publishAt <= now that is not yet in the LIVE feed means the site must be rebuilt. Comparing with
// the live site (not with a timestamp) gives duplicate prevention and automatic retry: after a failed deploy the next
// run still sees the article missing and tries again. Prints "due=true|false" for GITHUB_OUTPUT and a summary.
import fs from 'node:fs';

const news = JSON.parse(fs.readFileSync(new URL('../src/content/news.json', import.meta.url), 'utf8'));
const origin = (process.env.SITE_ORIGIN || 'https://teamrasco.website').replace(/\/$/, '');
const base = (process.env.SITE_BASE || '/').replace(/\/?$/, '/');
const now = Date.now();
const scheduled = news.articles.filter((a) => a.publishAt);
const due = scheduled.filter((a) => Date.parse(a.publishAt) <= now);
let live = '';
try {
  const r = await fetch(`${origin}${base}feed.xml`, { cache: 'no-store' });
  live = r.ok ? await r.text() : '';
} catch { live = ''; }
const missing = due.filter((a) => !live.includes(`/news/${a.id}</guid>`));
const lines = [
  `now: ${new Date(now).toISOString()}`,
  `scheduled: ${scheduled.length}, due: ${due.length}, missing on live site: ${missing.length}`,
  ...missing.map((a) => `- ${a.id} publishAt=${a.publishAt} delay=${Math.round((now - Date.parse(a.publishAt)) / 60000)} min`),
  live ? '' : 'warning: live feed could not be read; rebuilding only if something is due',
];
console.log(lines.join('\n'));
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, '### Scheduled publishing\n```\n' + lines.join('\n') + '\n```\n');
if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `due=${missing.length > 0}\n`);
