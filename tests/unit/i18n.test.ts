import { describe, expect, it } from 'vitest';
import { LOCALES, MESSAGES, detectLocale, formatDate, pickText, RTL_LOCALES, translate, translationStatus, LOCALE_REVIEW } from '../../src/i18n';

describe('i18n', () => {
  const keys = Object.keys(MESSAGES.ja).sort();
  it('fifteen UI languages (REV.06 Q228)', () => expect([...LOCALES]).toEqual(['en', 'ja', 'bn', 'es', 'fr', 'de', 'pt', 'ru', 'ar', 'hi', 'ko', 'zh-Hans', 'zh-Hant', 'id', 'am']));
  it('ja and en are complete', () => { expect(Object.keys(MESSAGES.en).sort()).toEqual(keys); expect(translationStatus('en').missing).toEqual([]); });
  for (const l of LOCALES) {
    it(`${l}: only known keys, no empty strings, language name present`, () => {
      for (const k of Object.keys(MESSAGES[l])) { expect(keys, `${l}.${k} unknown key`).toContain(k); expect((MESSAGES[l] as Record<string, string>)[k].trim().length, `${l}.${k}`).toBeGreaterThan(0); }
      expect(MESSAGES[l]['meta.langName']).toBeTruthy();
    });
  }
  it('missing keys fall back to English and are reported as untranslated', () => {
    const st = translationStatus('am');
    expect(st.missing.length).toBeGreaterThan(0);
    const k = st.missing[0];
    expect(translate('am', k)).toBe(MESSAGES.en[k]);
    expect(LOCALE_REVIEW.am).toBe('partial-draft');
  });
  it('Chinese variants are detected by script/region', () => {
    expect(detectLocale(['zh-TW'])).toBe('zh-Hant');
    expect(detectLocale(['zh-CN'])).toBe('zh-Hans');
    expect(detectLocale(['zh-Hant-HK'])).toBe('zh-Hant');
  });
  it('slogan is exact in every locale', () => { for (const l of LOCALES) if (MESSAGES[l]['site.slogan']) expect(MESSAGES[l]['site.slogan']).toBe('MAKE WORLDS. MOVE PEOPLE.'); });
  it('Arabic is RTL, others LTR', () => { expect(RTL_LOCALES.has('ar')).toBe(true); expect(RTL_LOCALES.size).toBe(1); });
  it('browser preference detection, Japanese default', () => {
    expect(detectLocale(['fr-CA', 'en'])).toBe('fr');
    expect(detectLocale(['de-DE'])).toBe('de');
    expect(detectLocale(['xx-YY'])).toBe('ja');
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
