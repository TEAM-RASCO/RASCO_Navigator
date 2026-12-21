// WCAG contrast of the main text/background pairs of all four themes (parsed from tokens.css).
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
const css = fs.readFileSync(path.resolve(__dirname, '../../src/styles/tokens.css'), 'utf8');
const block = (sel: string) => css.slice(css.indexOf(sel), css.indexOf('}', css.indexOf(sel)));
const v = (b: string, n: string) => { const m = new RegExp(`--${n}:\\s*(#[0-9a-fA-F]{6})`).exec(b); if (!m) throw new Error(n); return m[1]; };
const lum = (hex: string) => { const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
describe('theme contrast (AA)', () => {
  for (const [name, sel] of [['navigator-blue', ':root, [data-theme="navigator-blue"]'], ['emerald', '[data-theme="emerald"]'], ['professional', '[data-theme="professional"]'], ['almaz-heritage', '[data-theme="almaz-heritage"]'], ['argent-crimson', '[data-theme="argent-crimson"]']]) {
    it(name, () => {
      const b = block(sel);
      expect(ratio(v(b, 'text'), v(b, 'surface'))).toBeGreaterThanOrEqual(7);
      expect(ratio(v(b, 'text-muted'), v(b, 'surface'))).toBeGreaterThanOrEqual(4.5);
      expect(ratio(v(b, 'link'), v(b, 'surface'))).toBeGreaterThanOrEqual(4.5);
      expect(ratio(v(b, 'accent-text'), v(b, 'accent'))).toBeGreaterThanOrEqual(4.5);
      expect(ratio(v(b, 'text-muted'), v(b, 'surface-2'))).toBeGreaterThanOrEqual(4.5);
      expect(ratio(v(b, 'tb-text'), v(b, 'theme-color'))).toBeGreaterThanOrEqual(4.5);
    });
  }
});
describe('development status badges', async () => {
  const { GAME_STATUSES, STATUS_COLORS, STATUS_GROUP, STATUS_GROUPS } = await import('../../src/content/status');
  it('every status has AA contrast, a group and distinct colours', () => {
    const seen = new Set<string>();
    for (const s of GAME_STATUSES) {
      const c = STATUS_COLORS[s];
      expect(ratio(c.fg, c.bg), s).toBeGreaterThanOrEqual(4.5);
      expect(STATUS_GROUPS).toContain(STATUS_GROUP[s]);
      expect(seen.has(c.bg), `${s} duplicates a background`).toBe(false); seen.add(c.bg);
    }
    expect(GAME_STATUSES.length).toBeGreaterThanOrEqual(20);
  });
});
