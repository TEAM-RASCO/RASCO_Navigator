import { chromium } from 'playwright-core';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
const p = await b.newPage(); p.on('pageerror', e => console.log('ERR', String(e))); p.on('console', m => console.log('C', m.type(), m.text()));
p.on('requestfailed', r => console.log('FAILREQ', r.url()));
p.on('response', r => { if (r.status() >= 400) console.log('HTTP', r.status(), r.url()); });
await p.goto('http://localhost:4174/RASCO_Navigator/'); await p.waitForTimeout(3000);
console.log((await p.content()).slice(0, 300));
await b.close();
