// Interest voting: two distinct options per game (ordinary 'normal' and 'strong'), mutually exclusive and changeable.
// Counts are "interest", never players or sales. Until a backend is configured AND tested, the adapter reports
// 'unavailable' and the UI shows that state — it never fakes success or invents counts. See docs/VOTES.md.

export type VoteChoice = 'normal' | 'strong';
export interface VoteSummary { normal: number; strong: number; mine: VoteChoice | null }
export type VoteResult = { ok: true; summary: VoteSummary } | { ok: false; reason: 'unavailable' | 'offline' | 'error' };

export interface VoteAdapter {
  readonly available: boolean;
  get(gameId: string): Promise<VoteResult>;
  /** choice null = withdraw */
  set(gameId: string, choice: VoteChoice | null): Promise<VoteResult>;
}

export class UnconfiguredVoteAdapter implements VoteAdapter {
  readonly available = false;
  async get(): Promise<VoteResult> { return { ok: false, reason: 'unavailable' }; }
  async set(): Promise<VoteResult> { return { ok: false, reason: 'unavailable' }; }
}

const isSummary = (v: unknown): v is VoteSummary => {
  const s = v as VoteSummary;
  return !!s && Number.isInteger(s.normal) && s.normal >= 0 && Number.isInteger(s.strong) && s.strong >= 0 && (s.mine === null || s.mine === 'normal' || s.mine === 'strong');
};

/**
 * Generic HTTPS adapter for an independent (free-tier) backend:
 *   GET  {base}/games/{id}/interest            → VoteSummary
 *   PUT  {base}/games/{id}/interest {choice}   → VoteSummary   (server validates eligibility, one choice per voter)
 * Voter identity / abuse protection is the server's job (cookie or token it issues); no credentials live in this bundle.
 */
export class HttpVoteAdapter implements VoteAdapter {
  readonly available = true;
  constructor(private base: string, private fetchImpl: typeof fetch = (...a) => fetch(...a)) {}
  private url(id: string) { return `${this.base.replace(/\/$/, '')}/games/${encodeURIComponent(id)}/interest`; }
  private async call(init: RequestInit & { url: string }): Promise<VoteResult> {
    try {
      const r = await this.fetchImpl(init.url, { ...init, credentials: 'include', headers: { 'content-type': 'application/json' } });
      if (!r.ok) return { ok: false, reason: 'error' };
      const body: unknown = await r.json();
      return isSummary(body) ? { ok: true, summary: body } : { ok: false, reason: 'error' };
    } catch { return { ok: false, reason: 'error' }; }
  }
  get(id: string) { return this.call({ url: this.url(id), method: 'GET' }); }
  set(id: string, choice: VoteChoice | null) { return this.call({ url: this.url(id), method: 'PUT', body: JSON.stringify({ choice }) }); }
}

/** Minimal slice of the Supabase client used here (keeps the adapter testable without the SDK). */
export interface VoteClient {
  auth: {
    getSession(): Promise<{ data: { session: unknown | null } }>;
    signInAnonymously(): Promise<{ error: { code?: string; message?: string } | null }>;
  };
  rpc(fn: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: { code?: string; message?: string } | null }>;
}

/**
 * Supabase-backed votes. Counts come from the get_interest_summary RPC (aggregates + the caller's own choice only).
 * Voting signs the visitor in with an anonymous Supabase identity on first use. One vote per game per identity is
 * enforced by the database (primary key game_id + voter_id). An anonymous identity is not a unique person.
 */
export class SupabaseVoteAdapter implements VoteAdapter {
  readonly available = true;
  constructor(private client: () => Promise<VoteClient>, private offline: () => boolean = () => false) {}
  private async run(fn: string, args: Record<string, unknown>, needIdentity: boolean): Promise<VoteResult> {
    if (this.offline()) return { ok: false, reason: 'offline' };
    try {
      const c = await this.client();
      if (needIdentity) {
        const { data } = await c.auth.getSession();
        if (!data.session) {
          const { error } = await c.auth.signInAnonymously();
          if (error) return { ok: false, reason: /anonymous|disabled|not.?enabled/i.test(`${error.code} ${error.message}`) ? 'unavailable' : 'error' };
        }
      }
      const { data, error } = await c.rpc(fn, args);
      if (error) return { ok: false, reason: error.code === '55000' ? 'unavailable' : 'error' };   // 55000: stopped by an owner (Q310)
      return isSummary(data) ? { ok: true, summary: data } : { ok: false, reason: 'error' };
    } catch { return { ok: false, reason: this.offline() ? 'offline' : 'error' }; }
  }
  get(id: string) { return this.run('get_interest_summary', { p_game_id: id }, false); }
  set(id: string, choice: VoteChoice | null) { return this.run('set_interest_vote', { p_game_id: id, p_choice: choice }, true); }
}

export function createVoteAdapter(apiBase: string | null, supabase?: (() => Promise<VoteClient>) | null, offline?: () => boolean): VoteAdapter {
  if (supabase) return new SupabaseVoteAdapter(supabase, offline);
  return apiBase ? new HttpVoteAdapter(apiBase) : new UnconfiguredVoteAdapter();
}
