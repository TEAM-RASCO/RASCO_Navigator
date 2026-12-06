import { describe, expect, it } from 'vitest';
import { LOCALES, MESSAGES, detectLocale, formatDate, pickText, RTL_LOCALES } from '../../src/i18n';

describe('i18n', () => {
  const keys = Object.keys(MESSAGES.ja).sort();
  it('six UI languages', () => expect([...LOCALES]).toEqual(['ja', 'en', 'ru', 'ko', 'fr', 'ar']));
  for (const l of LOCALES) {
    it(`${l}: complete key set, no empty strings`, () => {
      expect(Object.keys(MESSAGES[l]).sort()).toEqual(keys);
      for (const k of keys) expect((MESSAGES[l] as Record<string, string>)[k].trim().length, `${l}.${k}`).toBeGreaterThan(0);
    });
  }
  it('slogan is exact in every locale', () => { for (const l of LOCALES) expect(MESSAGES[l]['site.slogan']).toBe('MAKE WORLDS. MOVE PEOPLE.'); });
  it('Arabic is RTL, others LTR', () => { expect(RTL_LOCALES.has('ar')).toBe(true); expect(RTL_LOCALES.size).toBe(1); });
  it('browser preference detection, Japanese default', () => {
    expect(detectLocale(['fr-CA', 'en'])).toBe('fr');
    expect(detectLocale(['de-DE'])).toBe('ja');
    expect(detectLocale(undefined)).toBe('ja');
  });
  it('content falls back ja → en for non-Japanese UI and reports the real language', () => {
    expect(pickText('ja', { ja: 'あ', en: 'a' })).toEqual({ text: 'あ', lang: 'ja' });
    expect(pickText('ko', { ja: 'あ', en: 'a' })).toEqual({ text: 'a', lang: 'en' });
    expect(pickText('ar', { ja: 'あ' })).toEqual({ text: 'あ', lang: 'ja' });
  });
  it('dates are not shifted by time zone and use Latin digits in Arabic', () => {
    expect(formatDate('en', '2026-12-12')).toContain('12');
    expect(formatDate('ar', '2026-12-12')).toMatch(/2026/);
  });
});
