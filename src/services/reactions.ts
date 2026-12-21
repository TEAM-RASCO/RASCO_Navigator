// Reactions without an account (Q144) and privacy-first view counts (Q306). Same anonymous identity as interest
// votes; the database keeps one row per target + identity + reaction and limits changes to 60 an hour (Q307).
// View counts store no visitor data: a page is counted at most once per tab session, never with DNT / GPC.
import type { VoteClient } from './votes';

export const REACTIONS = ['like', 'cheer', 'excited', 'wow'] as const;
export type Reaction = (typeof REACTIONS)[number];
export type ReactionKind = 'news' | 'blog';
export interface ReactionSummary { counts: Record<Reaction, number>; mine: Reaction[] }
export type ReactionResult = { ok: true; summary: ReactionSummary } | { ok: false; reason: 'unavailable' | 'offline' | 'limited' | 'error' };

export const isReactionSummary = (v: unknown): v is ReactionSummary => {
  const s = v as ReactionSummary;
  return !!s && !!s.counts && REACTIONS.every((r) => Number.isInteger(s.counts[r]) && s.counts[r] >= 0)
    && Array.isArray(s.mine) && s.mine.every((r) => (REACTIONS as readonly string[]).includes(r));
};

export async function getReactions(client: () => Promise<VoteClient>, kind: ReactionKind, id: string, offline = () => false): Promise<ReactionResult> {
  if (offline()) return { ok: false, reason: 'offline' };
  try {
    const { data, error } = await (await client()).rpc('reaction_summary', { p_kind: kind, p_id: id });
    return !error && isReactionSummary(data) ? { ok: true, summary: data } : { ok: false, reason: 'error' };
  } catch { return { ok: false, reason: offline() ? 'offline' : 'error' }; }
}

export async function setReaction(client: () => Promise<VoteClient>, kind: ReactionKind, id: string, reaction: Reaction, on: boolean, offline = () => false): Promise<ReactionResult> {
  if (offline()) return { ok: false, reason: 'offline' };
  try {
    const c = await client();
    const { data: s } = await c.auth.getSession();
    if (!s.session) {
      const { error } = await c.auth.signInAnonymously();
      if (error) return { ok: false, reason: /anonymous|disabled|not.?enabled/i.test(`${error.code} ${error.message}`) ? 'unavailable' : 'error' };
    }
    const { data, error } = await c.rpc('set_reaction', { p_kind: kind, p_id: id, p_reaction: reaction, p_on: on });
    if (error) return { ok: false, reason: error.code === '55000' ? 'unavailable' : error.code === '54000' || /rate limited/i.test(error.message ?? '') ? 'limited' : 'error' };
    return isReactionSummary(data) ? { ok: true, summary: data } : { ok: false, reason: 'error' };
  } catch { return { ok: false, reason: offline() ? 'offline' : 'error' }; }
}

/** Do Not Track / Global Privacy Control: never count. */
export const trackingRefused = (nav: Partial<Navigator> & { globalPrivacyControl?: boolean } = typeof navigator !== 'undefined' ? navigator : {}) =>
  nav.doNotTrack === '1' || nav.globalPrivacyControl === true;

const SEEN_KEY = 'rasco.views.seen';
/** true when this tab session has not counted the path yet (and marks it) */
export function firstViewThisSession(pathKey: string, store: Pick<Storage, 'getItem' | 'setItem'> | null = typeof sessionStorage !== 'undefined' ? sessionStorage : null): boolean {
  if (!store) return true;
  let seen: string[] = [];
  try { seen = JSON.parse(store.getItem(SEEN_KEY) ?? '[]') as string[]; } catch { /* reset */ }
  if (seen.includes(pathKey)) return false;
  try { store.setItem(SEEN_KEY, JSON.stringify([...seen, pathKey].slice(-300))); } catch { /* full */ }
  return true;
}

/** Records one view (when allowed) and returns the total, or null when counts are unavailable. */
export async function countView(client: () => Promise<VoteClient>, pathKey: string, offline = () => false): Promise<number | null> {
  if (offline()) return null;
  try {
    const c = await client();
    if (!trackingRefused() && firstViewThisSession(pathKey)) await c.rpc('record_view', { p_path: pathKey });
    const { data, error } = await c.rpc('view_count', { p_path: pathKey });
    const n = Number(data);
    return !error && Number.isFinite(n) && n >= 0 ? n : null;
  } catch { return null; }
}
