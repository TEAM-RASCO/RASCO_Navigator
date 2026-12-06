// PHASE 02 checks: five themes, icon manifest shape, address-bar safety, panel layout logic.
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { THEMES } from '../../src/app/prefs';
import { ICON_MANIFEST, ICON_CATEGORY_COUNTS, iconProgress, WORK_ICONS } from '../../src/ui/iconManifest';
import { resolveAddress } from '../../src/ui/Toolbar';
import { move, normalizeLayout } from '../../src/ui/layout';
import { MESSAGES } from '../../src/i18n';

const pub = path.resolve(__dirname, '../../public');
const css = fs.readFileSync(path.resolve(__dirname, '../../src/styles/tokens.css'), 'utf8');

describe('themes', () => {
  it('five themes, Navigator Blue first (Q18) and Argent Crimson present (Q97)', () => {
    expect(THEMES).toHaveLength(5);
    expect(THEMES[0]).toBe('navigator-blue');
    expect(THEMES).toContain('argent-crimson');
  });
  for (const th of THEMES) {
    it(`${th}: tokens, material and a name in ja/en`, () => {
      expect(css).toContain(`[data-theme="${th}"]`);
      expect(MESSAGES.ja[`theme.${th}` as keyof typeof MESSAGES.ja]).toBeTruthy();
      expect(MESSAGES.en[`theme.${th}` as keyof typeof MESSAGES.en]).toBeTruthy();
    });
  }
  it('official theme names (Q32/Q33)', () => {
    expect(MESSAGES.en['theme.emerald']).toBe('Navigator Emerald');
    expect(MESSAGES.en['theme.professional']).toBe('RASCO Professional');
    expect(MESSAGES.en['theme.almaz-heritage']).toBe('ALMAZ Edition');
    expect(MESSAGES.en['theme.argent-crimson']).toBe('Argent Crimson');
  });
});

describe('icon manifest (Q52)', () => {
  it('96 unique ids with the agreed category split', () => {
    expect(ICON_MANIFEST).toHaveLength(96);
    expect(new Set(ICON_MANIFEST.map((e) => e.id)).size).toBe(96);
    for (const [c, n] of Object.entries(ICON_CATEGORY_COUNTS)) expect(ICON_MANIFEST.filter((e) => e.category === c)).toHaveLength(n);
  });
  it('every declared asset file exists, one per theme, never shared between themes', () => {
    for (const e of [...ICON_MANIFEST, ...WORK_ICONS]) {
      const paths = Object.values(e.assets).filter(Boolean) as string[];
      expect(new Set(paths).size).toBe(paths.length);
      for (const p of paths) expect(fs.existsSync(path.join(pub, p)), p).toBe(true);
    }
    expect(iconProgress().total).toBe(480);
  });
});

describe('address bar (Q44)', () => {
  it('site paths navigate, words search, external URLs are refused', () => {
    expect(resolveAddress('/games')).toEqual({ kind: 'path', to: '/games' });
    expect(resolveAddress('almaz')).toEqual({ kind: 'search', q: 'almaz' });
    for (const x of ['https://evil.example', 'javascript:alert(1)', '//evil.example', 'www.example.com', 'example.com/login', 'data:text/html,x']) expect(resolveAddress(x).kind, x).toBe('external');
    expect(resolveAddress('  ').kind).toBe('empty');
  });
});

describe('panel layout (Q46/Q48/Q51)', () => {
  it('normalizes stored layouts and moves panels within bounds', () => {
    const l = normalizeLayout({ order: ['b', 'zzz', 'b'], hidden: ['a', 'x'] }, ['a', 'b', 'c']);
    expect(l.order).toEqual(['b', 'a', 'c']);
    expect(l.hidden).toEqual(['a']);
    expect(move(['a', 'b', 'c'], 'a', -1)).toEqual(['a', 'b', 'c']);
    expect(move(['a', 'b', 'c'], 'a', 1)).toEqual(['b', 'a', 'c']);
  });
});
