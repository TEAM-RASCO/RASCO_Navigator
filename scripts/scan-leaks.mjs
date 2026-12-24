// Scans tracked source and the build output for secrets, private paths and game source. Exit 1 on findings.
import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const skip = new Set(['node_modules', '.git', 'test-results']);
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => skip.has(e.name) ? [] : e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
const rules = [
  ['private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['AWS key', /AKIA[0-9A-Z]{16}/],
  ['GitHub token', /gh[pousr]_[A-Za-z0-9]{30,}/],
  ['Slack token', /xox[abprs]-[A-Za-z0-9-]{10,}/],
  ['JWT', /eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/],
  ['service role key', /SUPABASE_SERVICE_ROLE_KEY\s*=\s*\S+/],
  ['generic secret assignment', /(api[_-]?key|secret|password|passwd|token)\s*[:=]\s*["'][^"'\s]{12,}["']/i],
  ['private workspace path', /WORK_PRIVATE\/|GAME_PROJECTS\/|\/home\/[a-z]+\/|C:\\\\Users\\\\/],
  ['game source marker', /packages\/almaz-source|apps\/server\/src\/world|apps\/game\/src\/admin/],
];
const textExt = /\.(m?js|ts|tsx|json|html|css|md|txt|webmanifest|yml|yaml|svg|example)$/;
const self = path.join(root, 'scripts/scan-leaks.mjs');
const findings = [];
for (const f of walk(root)) {
  if (f === self || !textExt.test(f)) continue;
  const relp = path.relative(root, f);
  if (relp === '.gitignore') continue;
  const s = fs.readFileSync(f, 'utf8');
  // OAuth field names inside the Supabase SDK (e.g. token:"access_token") are names, not secret values
  const t = s.replace(/(token)\s*:\s*["'](access|refresh|provider|provider_refresh|id)_token["']/gi, '');
  for (const [name, re] of rules) if (re.test(t)) findings.push(`${relp}: ${name}`);
}
const big = walk(root).filter((f) => !f.includes(`${path.sep}node_modules${path.sep}`) && fs.statSync(f).size > (/[\\/](?:public|dist)[\\/]media[\\/]games[\\/][^\\/]+[\\/][^\\/]+\.mp4$/.test(f) ? 12 : 5) * 1024 * 1024).map((f) => path.relative(root, f));
for (const b of big) findings.push(`${b}: file larger than 5 MB (game videos: 12 MB)`);
if (findings.length) { console.error('scan: FINDINGS\n' + findings.join('\n')); process.exit(1); }
console.log('scan: no secrets, private paths, game source or oversize files found');
