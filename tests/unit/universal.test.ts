// PHASE 06: performance suggestion, refresh-rate estimate, settings categories/preset/import, clocks, translation list.
import { describe, expect, it } from 'vitest';
import { estimateHz, suggestMode } from '../../src/services/perf';
import { defaultPrefs, exportPrefs, importPrefs, loadPrefs, PREF_CATEGORIES, resetCategory, type Prefs } from '../../src/app/prefs';
import { zoneDiff, zoneLabel } from '../../src/pages/Tools';
import { htmlToParagraphs, paragraphsToHtml } from '../../src/admin/publishing';
import { mediaUrls } from '../../src/services/offline';
import { matchRoute } from '../../src/app/router';
import { LOCALES, LOCALE_FLAG, MESSAGES, translationStatus } from '../../src/i18n';
import { validateNews } from '../../src/content/schema';

describe('performance modes (Q245–Q248)', () => {
  it('suggests Lite for slow or low-end devices, Ultra only for clearly strong ones', () => {
    expect(suggestMode({ fps: 25, hz: 60, jank: 0.3, cores: 4, memory: 4 })).toBe('lite');
    expect(suggestMode({ fps: 60, hz: 60, jank: 0, cores: 2, memory: 8 })).toBe('lite');
    expect(suggestMode({ fps: 58, hz: 60, jank: 0.02, cores: 4, memory: 4 })).toBe('standard');
    expect(suggestMode({ fps: 119, hz: 120, jank: 0.01, cores: 10, memory: null })).toBe('ultra');
  });
  it('estimates the display refresh rate from frame deltas', () => {
    expect(estimateHz(Array(30).fill(16.67))).toBe(60);
    expect(estimateHz([8.3, 8.4, 8.3, 8.33, 25])).toBe(120);
    expect(estimateHz(Array(10).fill(6.94))).toBe(144);
    expect(estimateHz([])).toBe(0);
  });
});

describe('settings control panel (Q255–Q261)', () => {
  const custom: Prefs = { ...defaultPrefs(['ja']), theme: 'argent-crimson', sound: true, volume: 0.2, perf: 'ultra', clocks: ['Asia/Dhaka'], fontLarge: true };
  it('resets one category only', () => {
    const r = resetCategory(custom, 'sound', ['ja']);
    expect(r.sound).toBe(false); expect(r.volume).toBe(0.5);
    expect(r.theme).toBe('argent-crimson'); expect(r.perf).toBe('ultra'); expect(r.fontLarge).toBe(true);
    expect(resetCategory(custom, 'appearance', ['ja']).theme).toBe('navigator-blue');
  });
  it('every preference belongs to exactly one category', () => {
    const all = Object.values(PREF_CATEGORIES).flat();
    expect(new Set(all).size).toBe(all.length);
    expect([...all].sort()).toEqual(Object.keys(defaultPrefs(['ja'])).sort());
  });
  it('export → import round trip; invalid files rejected; unknown/invalid fields dropped (update carry-over, Q261)', () => {
    expect(importPrefs(exportPrefs(custom), ['ja'])).toEqual(custom);
    expect(importPrefs('{"format":"other","prefs":{}}')).toBeNull();
    expect(importPrefs('not json')).toBeNull();
    const old = loadPrefs({ getItem: () => JSON.stringify({ theme: 'emerald', volume: 7, futureField: 1, clocks: ['Asia/Tokyo', '<script>'] }) }, ['ja']);
    expect(old.theme).toBe('emerald'); expect(old.volume).toBe(0.5); expect(old.clocks).toEqual(['Asia/Tokyo']);
  });
});

describe('world clocks (Q238–Q243)', () => {
  it('labels zones and computes differences', () => {
    expect(zoneLabel('America/Argentina/Buenos_Aires')).toEqual({ city: 'Buenos Aires', region: 'America / Argentina' });
    expect(zoneLabel('UTC')).toEqual({ city: 'UTC', region: '' });
    const t = Date.parse('2026-12-06T00:00:00Z');
    expect(zoneDiff(t, 'Asia/Tokyo', 'UTC')).toBe('-9h');
    expect(zoneDiff(t, 'UTC', 'Asia/Kolkata')).toBe('+5:30h');
    expect(zoneDiff(t, 'Asia/Tokyo', 'Asia/Seoul')).toBe('±0');
  });
});

describe('languages (Q228–Q235)', () => {
  it('15 locales, each with a name and representative flag; progress list is honest', () => {
    expect(LOCALES).toHaveLength(15);
    for (const l of LOCALES) {
      expect(MESSAGES[l]['meta.langName']).toBeTruthy();
      expect(LOCALE_FLAG[l]).toBeTruthy();
      const s = translationStatus(l);
      expect(s.translated + s.missing.length).toBe(s.total);
    }
    expect(translationStatus('ja').missing).toEqual([]);
    expect(translationStatus('en').missing).toEqual([]);
  });
  it('optional English article body: escaped paragraphs, round trip, validated', () => {
    const html = paragraphsToHtml('Hello <b>world</b>\n\nSecond\nline');
    expect(html).toBe('<p>Hello &lt;b&gt;world&lt;/b&gt;</p><p>Second<br>line</p>');
    expect(htmlToParagraphs(html)).toBe('Hello <b>world</b>\n\nSecond\nline');
    expect(validateNews({ schemaVersion: 1, articles: [{ id: 'a', date: '2026-12-06', title: { ja: 'a' }, bodyHtml: '<p>a</p>', bodyHtmlEn: 5 as unknown as string }] }, [])).toContainEqual(expect.stringContaining('bodyHtmlEn'));
  });
});

describe('offline and routes (Q219–Q227, Q253)', () => {
  it('collects only same-origin media of an article for offline saving', () => {
    const u = mediaUrls('<img src="/media/a.webp"><video src="https://evil.example/x.mp4" poster="/media/p.jpg"></video>', '/media/hero.webp', 'https://teamrasco.website');
    expect(u).toEqual(['https://teamrasco.website/media/hero.webp', 'https://teamrasco.website/media/a.webp', 'https://teamrasco.website/media/p.jpg']);
  });
  it('new pages are routable', () => {
    for (const n of ['clock', 'translations', 'diagnostics'] as const) expect(matchRoute(`/${n}`)).toEqual({ name: n });
  });
});
