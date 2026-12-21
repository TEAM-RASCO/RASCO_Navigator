// Profiles that staff edit themselves in /admin → プロフィール (Supabase view `public_authors`, public-safe columns only).
// The static authors.json is the official record; a staff member's own text is shown on top of it, so a founder
// without GitHub (HITA) can keep the profile up to date. Matching is by display name (case-insensitive).
import { useEffect, useState } from 'react';
import { publicClient, supabaseConfigured } from './supabase';

export interface LiveProfile { display_name: string; title_label: string | null; team: string | null; bio: string | null; languages: string[]; profile_url: string | null }

let cache: Promise<LiveProfile[]> | null = null;
export function fetchLiveProfiles(): Promise<LiveProfile[]> {
  if (!supabaseConfigured) return Promise.resolve([]);
  cache ??= (async () => {
    try {
      const c = await publicClient()!;
      const { data, error } = await c.from('public_authors').select('display_name, title_label, team, bio, languages, profile_url').limit(500);
      if (error) return [];
      return ((data ?? []) as LiveProfile[]).filter((p) => typeof p.display_name === 'string');
    } catch { return []; }
  })();
  return cache;
}

export const matchProfile = (list: LiveProfile[], displayName: string) =>
  list.find((p) => p.display_name.trim().toLowerCase() === displayName.trim().toLowerCase()) ?? null;

export function useLiveProfile(displayName: string | undefined): LiveProfile | null {
  const [p, setP] = useState<LiveProfile | null>(null);
  useEffect(() => {
    let on = true;
    if (displayName) void fetchLiveProfiles().then((l) => { if (on) setP(matchProfile(l, displayName)); });
    return () => { on = false; };
  }, [displayName]);
  return p;
}
