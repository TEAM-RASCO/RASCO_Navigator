// Profiles that staff edit themselves in /admin → 自分のプロフィール (Supabase view `public_authors`, public-safe columns only).
// The static authors.json holds the official record (role, history, works); the name, picture and texts a staff member
// set in the own profile are shown on top of it everywhere: blogs, author pages, article bylines.
// A profile belongs to an author page by `site_id` (set by an owner, or through the personal blog), else by equal name.
import { useEffect, useState } from 'react';
import { authorById, authors } from '../content';
import type { Author } from '../content/schema';
import { publicClient, supabaseConfigured } from './supabase';

export interface ProfileLink { label: string; url: string; kind?: 'sns' | 'site' }
export interface LiveProfile {
  author_id?: string; staff_code?: string | null; display_name: string; title_label: string | null; team: string | null; bio: string | null;
  languages: string[]; profile_url: string | null; avatar_path?: string | null; cover_path?: string | null; links?: ProfileLink[] | null; site_id?: string | null;
}

const CACHE_KEY = 'rasco-profiles-v1';
const usable = (v: unknown): LiveProfile[] => (Array.isArray(v) ? (v as LiveProfile[]).filter((p) => p && typeof p.display_name === 'string') : []);
/** last known list, so a name does not change visibly while the page loads */
export function cachedProfiles(): LiveProfile[] {
  if (!supabaseConfigured) return [];
  try { return usable(JSON.parse(localStorage.getItem(CACHE_KEY) ?? '[]')); } catch { return []; }
}

let cache: Promise<LiveProfile[]> | null = null;
export function fetchLiveProfiles(force = false): Promise<LiveProfile[]> {
  if (!supabaseConfigured) return Promise.resolve([]);
  if (force) cache = null;
  cache ??= (async () => {
    try {
      const c = await publicClient()!;
      const { data, error } = await c.from('public_authors').select('*').limit(500);
      if (error || !Array.isArray(data)) return cachedProfiles();
      const list = usable(data);
      try { localStorage.setItem(CACHE_KEY, JSON.stringify(list)); } catch { /* storage full */ }
      return list;
    } catch { return cachedProfiles(); }
  })();
  return cache;
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
/** the profile that belongs to an author page */
export const matchProfile = (list: LiveProfile[], a: Pick<Author, 'id' | 'displayName'>): LiveProfile | null =>
  list.find((p) => p.site_id === a.id) ?? list.find((p) => !p.site_id && same(p.display_name, a.displayName)) ?? null;

/** page id of a profile: its official author page, else a page of its own under the staff number */
export function profilePageId(p: LiveProfile): string | null {
  const own = authors.authors.find((a) => a.kind === 'person' && (p.site_id ? a.id === p.site_id : same(a.displayName, p.display_name)));
  return own?.id ?? (p.staff_code ? p.staff_code.toLowerCase() : null);
}

/** an author page for a staff member who has no entry in authors.json */
export function authorFromProfile(p: LiveProfile): Author {
  return {
    id: profilePageId(p) ?? 'staff', kind: 'person', displayName: p.display_name, role: p.title_label ? { ja: p.title_label } : { ja: 'スタッフ', en: 'Staff' },
    bio: p.bio ? { ja: p.bio } : { ja: '', en: '' }, verified: true, group: 'staff', languages: p.languages ?? [], links: [],
  };
}

export function useLiveProfiles(): { list: LiveProfile[]; loaded: boolean } {
  const [s, setS] = useState(() => ({ list: cachedProfiles(), loaded: !supabaseConfigured }));
  useEffect(() => { let on = true; void fetchLiveProfiles().then((list) => { if (on) setS({ list, loaded: true }); }); return () => { on = false; }; }, []);
  return s;
}

export interface AuthorView { a: Author; name: string; live: LiveProfile | null }
/** pure: official record + the person's own profile */
export function viewOf(a: Author, list: LiveProfile[]): AuthorView {
  const live = a.kind === 'person' && !a.former ? matchProfile(list, a) : null;
  return { a, name: live?.display_name ?? a.displayName, live };
}
/** pure: author page id → what to show (official authors first, then staff known only from their profile) */
export function findAuthor(id: string, list: LiveProfile[]): AuthorView | null {
  const a = authorById(id);
  if (a) return viewOf(a, list);
  const p = list.find((x) => x.staff_code && x.staff_code.toLowerCase() === id.toLowerCase());
  return p ? { a: authorFromProfile(p), name: p.display_name, live: p } : null;
}
export function useAuthorView(id: string | undefined): AuthorView | null {
  const { list } = useLiveProfiles();
  return id ? findAuthor(id, list) : null;
}
