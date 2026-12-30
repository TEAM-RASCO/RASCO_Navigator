// Interface texts corrected by translators in /admin → 画面の文言 (view `public_ui_texts`). They replace the built-in text of
// the same language and key. Kept in localStorage so the corrected text is there from the first paint.
import { MESSAGES, setTextOverrides, type Locale, type MessageKey } from '../i18n';
import { publicClient, supabaseConfigured } from './supabase';

export interface UiText { locale: Locale; key: MessageKey; value: string }
const CACHE_KEY = 'rasco-ui-texts-v1';
/** placeholders such as {n} that a text must keep */
export const placeholders = (s: string) => [...s.matchAll(/\{\w+\}/g)].map((m) => m[0]).sort().join(' ');
export const samePlaceholders = (a: string, b: string) => placeholders(a) === placeholders(b);

export function toOverrides(rows: unknown): Partial<Record<Locale, Partial<Record<MessageKey, string>>>> {
  const out: Partial<Record<Locale, Partial<Record<MessageKey, string>>>> = {};
  if (!Array.isArray(rows)) return out;
  for (const r of rows as UiText[]) {
    const master = r && (MESSAGES.ja as Record<string, string>)[r.key];
    if (!master || !(r.locale in MESSAGES) || typeof r.value !== 'string' || !r.value.trim() || !samePlaceholders(r.value, master)) continue;
    (out[r.locale] ??= {})[r.key] = r.value;
  }
  return out;
}

/** applies the stored texts at once, then the current ones; `changed` runs when the shown texts may differ */
export function loadUiTexts(changed: () => void): void {
  if (!supabaseConfigured) return;
  let before = '[]';
  try { before = localStorage.getItem(CACHE_KEY) ?? '[]'; setTextOverrides(toOverrides(JSON.parse(before))); } catch { /* ignore */ }
  void (async () => {
    try {
      const c = await publicClient()!;
      const { data, error } = await c.from('public_ui_texts').select('locale, key, value').limit(20000);
      if (error || !Array.isArray(data)) return;
      const now = JSON.stringify(data);
      if (now === before) return;
      setTextOverrides(toOverrides(data));
      try { localStorage.setItem(CACHE_KEY, now); } catch { /* full */ }
      changed();
    } catch { /* the built-in texts stay */ }
  })();
}
