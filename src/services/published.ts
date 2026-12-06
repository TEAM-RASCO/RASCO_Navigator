// Public articles published through the staff CMS (Supabase view `published_content`).
// Only published items and public-safe columns are readable; drafts never reach the browser.
// The last successful result is cached in localStorage so articles stay readable offline (marked as cached).
import type { Locale } from '../i18n';
import { publicClient, supabaseConfigured } from './supabase';

export type Kind = 'news' | 'wiki';
export type LocaleStatus = 'DRAFT' | 'MACHINE_TRANSLATED' | 'IN_REVIEW' | 'VERIFIED' | 'STALE';
export interface PublicAuthor { author_id: string; display_name: string; title_label?: string | null; staff_code?: string | null }
export interface PublishedLocale { title: string; body_md: string; status: LocaleStatus; reviewed: boolean }
export interface PublishedItem {
  id: string; kind: Kind; slug: string; game_ids: string[]; published_at: string; updated_at: string;
  author: PublicAuthor | null; locales: Partial<Record<Locale, PublishedLocale>>;
}
export interface PublishedSet { items: PublishedItem[]; fetchedAt: string; fromCache: boolean }

interface Row {
  id: string; kind: Kind; slug: string; game_ids: string[] | null; published_at: string; updated_at: string;
  author_snapshot: PublicAuthor | null; locale: Locale; title: string; body_md: string; locale_status: LocaleStatus; reviewed: boolean;
}

export function groupRows(rows: Row[]): PublishedItem[] {
  const map = new Map<string, PublishedItem>();
  for (const r of rows) {
    let it = map.get(r.id);
    if (!it) {
      const a = r.author_snapshot;
      it = { id: r.id, kind: r.kind, slug: r.slug, game_ids: r.game_ids ?? [], published_at: r.published_at, updated_at: r.updated_at,
        author: a && typeof a.display_name === 'string' ? { author_id: a.author_id, display_name: a.display_name, title_label: a.title_label ?? null, staff_code: a.staff_code ?? null } : null,
        locales: {} };
      map.set(r.id, it);
    }
    it.locales[r.locale] = { title: r.title, body_md: r.body_md, status: r.locale_status, reviewed: r.reviewed };
  }
  // an item without its Japanese original is never shown
  return [...map.values()].filter((i) => i.locales.ja).sort((a, b) => b.published_at.localeCompare(a.published_at));
}

/**
 * Text to show for a UI locale. Japanese is the original. A translation is used only when the server exposes it
 * (never DRAFT or STALE); unreviewed (machine / in review) translations are marked provisional.
 */
export function pickLocale(item: PublishedItem, locale: Locale): { text: PublishedLocale; lang: Locale; provisional: boolean; fallback: boolean } {
  const tr = item.locales[locale];
  if (locale !== 'ja' && tr && tr.status !== 'DRAFT' && tr.status !== 'STALE') return { text: tr, lang: locale, provisional: !tr.reviewed, fallback: false };
  return { text: item.locales.ja!, lang: 'ja', provisional: false, fallback: locale !== 'ja' };
}

const CACHE_KEY = 'rasco-published-v1';
type Cache = Record<Kind, { items: PublishedItem[]; fetchedAt: string }>;
const readCache = (): Partial<Cache> => { try { return JSON.parse(localStorage.getItem(CACHE_KEY) ?? '{}') as Partial<Cache>; } catch { return {}; } };

export async function fetchPublished(kind: Kind): Promise<PublishedSet | null> {
  if (!supabaseConfigured) return null;
  const cached = readCache()[kind];
  try {
    const c = await publicClient()!;
    const { data, error } = await c.from('published_content')
      .select('id, kind, slug, game_ids, published_at, updated_at, author_snapshot, locale, title, body_md, locale_status, reviewed')
      .eq('kind', kind).order('published_at', { ascending: false }).limit(500);
    if (error || !Array.isArray(data)) throw error ?? new Error('bad response');
    const items = groupRows(data as Row[]);
    const fetchedAt = new Date().toISOString();
    try { localStorage.setItem(CACHE_KEY, JSON.stringify({ ...readCache(), [kind]: { items, fetchedAt } })); } catch { /* storage full: still show */ }
    return { items, fetchedAt, fromCache: false };
  } catch {
    return cached ? { ...cached, fromCache: true } : { items: [], fetchedAt: '', fromCache: true };
  }
}
