import { ja, type MessageKey, type Messages, type PartialMessages } from './locales/ja';
import { en } from './locales/en';
import { ru } from './locales/ru';
import { ko } from './locales/ko';
import { fr } from './locales/fr';
import { ar } from './locales/ar';
import { bn } from './locales/bn';
import { es } from './locales/es';
import { de } from './locales/de';
import { pt } from './locales/pt';
import { hi } from './locales/hi';
import { zhHans } from './locales/zh-Hans';
import { zhHant } from './locales/zh-Hant';
import { id } from './locales/id';
import { am } from './locales/am';

// REV.06 Q228: 15 initial UI languages (order of the spec). Japanese is the master text, English is complete;
// the others are partial and fall back to English key by key. Untranslated keys are never presented as translated:
// translationStatus() lists them and the settings page shows the public progress (Q235).
export const LOCALES = ['en', 'ja', 'bn', 'es', 'fr', 'de', 'pt', 'ru', 'ar', 'hi', 'ko', 'zh-Hans', 'zh-Hant', 'id', 'am'] as const;
export type Locale = (typeof LOCALES)[number];
export const RTL_LOCALES: ReadonlySet<Locale> = new Set(['ar']);
export const DEFAULT_LOCALE: Locale = 'ja';

/** Review state of each locale's UI strings (honest labels; see docs/I18N.md). */
export const LOCALE_REVIEW: Record<Locale, 'master' | 'complete' | 'partial-reviewed' | 'partial-draft'> = {
  ja: 'master', en: 'complete', ru: 'partial-reviewed', ko: 'partial-reviewed', fr: 'partial-reviewed', ar: 'partial-reviewed',
  bn: 'partial-draft', es: 'partial-draft', de: 'partial-draft', pt: 'partial-draft', hi: 'partial-draft',
  'zh-Hans': 'partial-draft', 'zh-Hant': 'partial-draft', id: 'partial-draft', am: 'partial-draft',
};

/**
 * Representative flag shown next to the language name (Q232). A language is not a country: the name is always shown
 * and the settings page explains that the flag is only a visual hint.
 */
export const LOCALE_FLAG: Record<Locale, string> = {
  en: '🇬🇧', ja: '🇯🇵', bn: '🇧🇩', es: '🇪🇸', fr: '🇫🇷', de: '🇩🇪', pt: '🇵🇹', ru: '🇷🇺', ar: '🇸🇦', hi: '🇮🇳', ko: '🇰🇷',
  'zh-Hans': '🇨🇳', 'zh-Hant': '🇹🇼', id: '🇮🇩', am: '🇪🇹',
};

export const MESSAGES: Record<Locale, PartialMessages> = { ja, en, ru, ko, fr, ar, bn, es, de, pt, hi, 'zh-Hans': zhHans, 'zh-Hant': zhHant, id, am };
export type { MessageKey, Messages };

export function isLocale(v: unknown): v is Locale {
  return typeof v === 'string' && (LOCALES as readonly string[]).includes(v);
}

/** Maps a BCP 47 tag from the browser to a supported locale (Chinese script/region aware). */
export function matchLocale(tag: string): Locale | null {
  const t = tag.toLowerCase();
  if (t.startsWith('zh')) return /hant|-tw|-hk|-mo/.test(t) ? 'zh-Hant' : 'zh-Hans';
  const base = t.split('-')[0];
  return isLocale(base) ? base : null;
}

/** First supported language from the browser preference list; Japanese when nothing matches. */
export function detectLocale(langs: readonly string[] | undefined): Locale {
  for (const l of langs ?? []) {
    const m = matchLocale(l);
    if (m) return m;
  }
  return DEFAULT_LOCALE;
}

/** corrections made by translators in the staff screen (services/uiTexts.ts); they win over the built-in text of the same language */
let overrides: Partial<Record<Locale, Partial<Record<MessageKey, string>>>> = {};
export function setTextOverrides(o: typeof overrides) { overrides = o; }

export function translate(locale: Locale, key: MessageKey): string {
  return overrides[locale]?.[key] ?? MESSAGES[locale][key] ?? (en as Messages)[key] ?? (ja as Messages)[key];
}

/** Which UI keys of a locale are really translated (en counts as complete, ja is the master). */
export function translationStatus(locale: Locale): { total: number; translated: number; missing: MessageKey[] } {
  const keys = Object.keys(ja) as MessageKey[];
  const m = MESSAGES[locale];
  const missing = keys.filter((k) => !(typeof m[k] === 'string' && m[k]!.trim()) && !overrides[locale]?.[k]);
  return { total: keys.length, translated: keys.length - missing.length, missing };
}

/** Language a key is actually displayed in (for lang= attributes on fallback text). */
export function displayLang(locale: Locale, key: MessageKey): Locale {
  return overrides[locale]?.[key] || MESSAGES[locale][key] ? locale : 'en';
}

/**
 * Content (catalog text, captions) is authored in Japanese with an English version. Other UI locales fall back to
 * English, then Japanese. Returns the text and the language it is actually in, so the page can mark it with lang=.
 */
export function pickText(locale: Locale, t: { ja: string; en?: string | null }): { text: string; lang: 'ja' | 'en' } {
  if (locale === 'ja' || !t.en) return { text: t.ja, lang: 'ja' };
  return { text: t.en, lang: 'en' };
}

/** Intl locale tag (Arabic keeps Latin digits and the Gregorian calendar, Q237). */
export const intlTag = (locale: Locale) => (locale === 'ar' ? 'ar-u-nu-latn-ca-gregory' : locale);

/** Formats a date in the UI locale without inventing precision (date only, Gregorian calendar, Latin digits). */
export function formatDate(locale: Locale, iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat(intlTag(locale), { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' }).format(d);
}
