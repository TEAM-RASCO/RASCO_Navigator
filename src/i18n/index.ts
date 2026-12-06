import { ja, type MessageKey, type Messages } from './locales/ja';
import { en } from './locales/en';
import { ru } from './locales/ru';
import { ko } from './locales/ko';
import { fr } from './locales/fr';
import { ar } from './locales/ar';

export const LOCALES = ['ja', 'en', 'ru', 'ko', 'fr', 'ar'] as const;
export type Locale = (typeof LOCALES)[number];
export const RTL_LOCALES: ReadonlySet<Locale> = new Set(['ar']);
export const DEFAULT_LOCALE: Locale = 'ja';

export const MESSAGES: Record<Locale, Messages> = { ja, en, ru, ko, fr, ar };
export type { MessageKey };

export function isLocale(v: unknown): v is Locale {
  return typeof v === 'string' && (LOCALES as readonly string[]).includes(v);
}

/** First supported language from the browser preference list; Japanese for this handover when nothing matches. */
export function detectLocale(langs: readonly string[] | undefined): Locale {
  for (const l of langs ?? []) {
    const base = l.toLowerCase().split('-')[0];
    if (isLocale(base)) return base;
  }
  return DEFAULT_LOCALE;
}

export function translate(locale: Locale, key: MessageKey): string {
  return MESSAGES[locale][key] ?? MESSAGES.ja[key];
}

/**
 * Content (catalog text, captions) is authored in Japanese with an English version. Other UI locales fall back to
 * English, then Japanese. Returns the text and the language it is actually in, so the page can mark it with lang=.
 */
export function pickText(locale: Locale, t: { ja: string; en?: string | null }): { text: string; lang: 'ja' | 'en' } {
  if (locale === 'ja' || !t.en) return { text: t.ja, lang: 'ja' };
  return { text: t.en, lang: 'en' };
}

/** Formats a date in the UI locale without inventing precision (date only, Gregorian calendar, Latin digits). */
export function formatDate(locale: Locale, iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat(locale === 'ar' ? 'ar-u-nu-latn-ca-gregory' : locale, { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' }).format(d);
}
