// Entries the staff keep themselves (/admin → サイト設定, 稼働状況・告知): contact links, service status, incidents, teasers and
// archive items. Public view `public_site_entries`; the database checks every field. Without a backend, or before the
// first entry, each page shows its normal empty state — nothing is invented.
import { useEffect, useState } from 'react';
import { SITE } from '../config/site';
import { publicClient, supabaseConfigured } from './supabase';

export type EntryKind = 'link' | 'status' | 'incident' | 'teaser' | 'archive';
export type ServiceState = 'operational' | 'degraded' | 'maintenance' | 'down' | 'closed';
export type IncidentState = 'investigating' | 'monitoring' | 'resolved';
export type ArchiveType = 'site' | 'document' | 'image' | 'logo' | 'other';
export interface EntryData {
  value?: string; state?: string; note?: string; note_en?: string; title?: string; title_en?: string; body?: string; body_en?: string;
  text?: string; text_en?: string; target?: string; started?: string; resolved?: string; reveal?: string; image?: string; file?: string;
  year?: string; project?: string; type?: string; credit?: string;
}
export interface Entry { kind: EntryKind; id: string; data: EntryData; sort: number; updated_at: string }

let cache: Promise<Entry[]> | null = null;
export function fetchEntries(): Promise<Entry[]> {
  if (!supabaseConfigured) return Promise.resolve([]);
  return (cache ??= (async () => {
    try {
      const c = await publicClient()!;
      const { data, error } = await c.from('public_site_entries').select('kind, id, data, sort, updated_at').order('sort').limit(2000);
      if (error || !Array.isArray(data)) return [];
      return (data as Entry[]).filter((e) => e && typeof e.id === 'string' && !!e.data && typeof e.data === 'object');
    } catch { return []; }
  })());
}
export function useEntries(kind: EntryKind): Entry[] {
  const [list, setList] = useState<Entry[]>([]);
  useEffect(() => { let on = true; void fetchEntries().then((l) => { if (on) setList(l.filter((e) => e.kind === kind)); }); return () => { on = false; }; }, [kind]);
  return list;
}

/** ja / en pair of an entry for <LText> */
export const pair = (d: EntryData, k: 'title' | 'text' | 'body' | 'note') => ({ ja: d[k] ?? '', en: d[`${k}_en`] || null });

export interface SiteLinks { email: string | null; contactForm: string | null; feedbackForm: string | null; donate: string | null; securityForm: string | null }
const HTTPS = /^https:\/\/[^\s"<>]+$/;
/** links from the staff screen over the ones from the build settings; anything that is not a plain address is dropped */
export function mergeLinks(base: SiteLinks, entries: Pick<Entry, 'id' | 'data'>[]): SiteLinks {
  const get = (id: string, re: RegExp) => { const v = entries.find((e) => e.id === id)?.data.value; return typeof v === 'string' && re.test(v) ? v : null; };
  return {
    email: get('email', /^[^\s@"<>]+@[^\s@"<>]+\.[^\s@"<>]+$/) ?? base.email,
    contactForm: get('contact-form', HTTPS) ?? base.contactForm, feedbackForm: get('feedback-form', HTTPS) ?? base.feedbackForm,
    donate: get('donate', HTTPS) ?? base.donate, securityForm: get('security-form', HTTPS) ?? base.securityForm,
  };
}
export const BUILD_LINKS: SiteLinks = { email: SITE.contact.email, contactForm: SITE.contact.contactForm, feedbackForm: SITE.contact.feedbackForm, donate: SITE.donateUrl, securityForm: SITE.securityForm };
export function useSiteLinks(): SiteLinks {
  const entries = useEntries('link');
  return mergeLinks(BUILD_LINKS, entries);
}
