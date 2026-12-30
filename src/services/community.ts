// Discord links per community (team and each game). Order: link published by the staff → closed → link from the build
// settings → not open yet. A closed community never shows a link.
import { useEffect, useState } from 'react';
import { DISCORD_INVITE_RE, SITE } from '../config/site';
import { catalog } from '../content';
import { publicClient } from './supabase';

export type CommunityLink = { state: 'open'; url: string } | { state: 'closed' } | { state: 'unset' };
/** `closed` is null until the database has answered; the state in the catalogue counts until then */
export interface CommunityData { published: { key: string; url: string }[]; closed: string[] | null }
const idOf = (key: string) => key.replace(/^game:/, '');

export function communityLink(id: string, d: CommunityData, build: Record<string, string | null> = SITE.discord): CommunityLink {
  if (d.closed?.some((k) => idOf(k) === id)) return { state: 'closed' };
  const url = d.published.find((r) => idOf(r.key) === id && DISCORD_INVITE_RE.test(r.url))?.url;
  if (url) return { state: 'open', url };
  if (!d.closed && catalog.games.find((g) => g.id === id)?.discordClosed) return { state: 'closed' };
  return build[id] ? { state: 'open', url: build[id]! } : { state: 'unset' };
}

export function useCommunityData(): CommunityData {
  const [d, setD] = useState<CommunityData>({ published: [], closed: null });
  useEffect(() => {
    const c = publicClient();
    if (!c) return;
    let alive = true;
    void (async () => {
      try {
        const cl = await c;
        const [a, b] = await Promise.all([cl.from('public_community_links').select('key, url'), cl.from('public_closed_links').select('key')]);
        if (!alive) return;
        setD({ published: Array.isArray(a.data) ? (a.data as CommunityData['published']) : [], closed: Array.isArray(b.data) ? (b.data as { key: string }[]).map((x) => x.key) : null });
      } catch { /* the built-in state stays */ }
    })();
    return () => { alive = false; };
  }, []);
  return d;
}
