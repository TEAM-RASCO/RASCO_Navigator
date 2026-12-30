// One-file build: dist-single/rasco-navigator.html with JS, CSS, logos, icons, game screenshots (960px WebP) and the
// public wiki ZIP embedded as data URIs. Opens directly from disk (file://); pages use #/ URLs.
// Not included on purpose: service worker / install (impossible in a single file), 480/1920px image variants.
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const run = (cmd, env = {}) => execSync(cmd, { cwd: root, stdio: 'inherit', env: { ...process.env, ...env } });

run('npm run build'); // validates content and produces dist/downloads/rasco-wiki-public.zip
run('npx vite build --outDir dist-single --emptyOutDir', { VITE_SINGLE: '1' });

const out = path.join(root, 'dist-single');
let html = fs.readFileSync(path.join(out, 'index.html'), 'utf8');
const mime = { '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.zip': 'application/zip' };
const dataUri = (file) => `data:${mime[path.extname(file)]};base64,${fs.readFileSync(file).toString('base64')}`;

// asset map: only what the pages reference
const assets = {};
for (const b of ['rasco-primary-square.jpg', 'rasco-dark-transparent.png', 'rasco-landscape.jpg', 'rasco-slogan.jpg']) assets[`/brand/${b}`] = dataUri(path.join(root, 'public/brand', b));
const catalog = JSON.parse(fs.readFileSync(path.join(root, 'src/content/catalog.json'), 'utf8'));
for (const g of catalog.games) for (const m of g.media) {
  const w = m.widths.includes(960) ? 960 : m.widths.find((x) => x >= 960) ?? m.widths[m.widths.length - 1];
  assets[`${m.src}-${w}.webp`] = dataUri(path.join(root, 'public', `${m.src}-${w}.webp`));
}
// cut-outs of a showcase page: the largest file of each
for (const g of catalog.games) for (const c of g.cutouts ?? []) { const w = Math.max(...c.widths); assets[`${c.src}-${w}.webp`] = dataUri(path.join(root, 'public', `${c.src}-${w}.webp`)); }
assets['/downloads/rasco-wiki-public.zip'] = dataUri(path.join(root, 'dist/downloads/rasco-wiki-public.zip'));

// inline CSS and JS
html = html.replace(/<link rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/g, (_, href) => `<style>${fs.readFileSync(path.join(out, href), 'utf8').replace(/<\/style/gi, '<\\/style')}</style>`);
const scripts = [];
html = html.replace(/<script type="module"[^>]*src="([^"]+)"[^>]*><\/script>/g, (_, src) => { scripts.push(fs.readFileSync(path.join(out, src)).toString('base64')); return ''; });
html = html.replace(/<link rel="modulepreload"[^>]*>/g, '');
// no manifest / service worker in a single file; favicon embedded
html = html.replace(/\s*<link rel="manifest"[^>]*>/, '');
html = html.replace(/\s*<link rel="icon"[^>]*>(?=[\s\S]*<link rel="icon")/g, ''); // one icon is enough here: keep the last link
html = html.replace(/<link rel="icon"[^>]*>/, `<link rel="icon" type="image/png" href="${dataUri(path.join(root, 'public/icons/rasco-mark-192.png'))}" />`);
html = html.replace(/\s*<link rel="apple-touch-icon"[^>]*>/, '');
html = html.replace(/\s*<link rel="alternate"[^>]*>/, '');
html = html.replace(/\s*<script nomodule>[^<]*<\/script>/, '').replace(/ — <a href="[^"]*simple\/">[^<]*<\/a>/, ''); // no simple page in the single file
const assetScript = `<script>window.__RASCO_ASSETS=${JSON.stringify(assets)};</script>`;
// the app bundle is embedded as a base64 data: module (avoids any HTML-parser interaction with the JS text)
html = html.replace('</body>', () => `${assetScript}\n${scripts.map((b) => `<script type="module" src="data:text/javascript;base64,${b}"></script>`).join('\n')}\n</body>`);
if (/(src|href)="\/(assets|brand|icons|media)\//.test(html)) throw new Error('external asset reference left in single file');

const file = path.join(out, 'rasco-navigator.html');
fs.writeFileSync(file, html);
for (const f of fs.readdirSync(out)) if (f !== 'rasco-navigator.html') fs.rmSync(path.join(out, f), { recursive: true });
console.log(`single file: ${path.relative(root, file)} (${(fs.statSync(file).size / 1048576).toFixed(2)} MB, ${Object.keys(assets).length} embedded assets)`);
