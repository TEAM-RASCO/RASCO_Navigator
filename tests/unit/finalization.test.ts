// FINALIZATION-01: public configuration guards, votes, published content, Wiki pack, diagnostics, support client.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { discordInvite, publicKeyOnly } from '../../src/config/site';
import { SupabaseVoteAdapter, type VoteClient } from '../../src/services/votes';
import { groupRows, pickLocale } from '../../src/services/published';
import { crc32, zipStore } from '../../src/services/zip';
import { wikiFiles } from '../../src/services/wikiExport';
import { browserFamily, collectDiagnostics, osFamily } from '../../src/services/diagnostics';
import { matchRoute } from '../../src/app/router';
import { sanitizeDiagnostics } from '../../supabase/functions/_shared/support';

describe('public configuration guards', () => {
  it('accepts only genuine Discord invitation URLs', () => {
    expect(discordInvite('https://discord.gg/abcDEF12')).toBe('https://discord.gg/abcDEF12');
    expect(discordInvite('https://discord.com/invite/abc-12')).toBe('https://discord.com/invite/abc-12');
    for (const bad of ['http://discord.gg/abc', 'https://discord.gg.evil.com/abc', 'https://evil.com/discord.gg/abc', 'https://discord.com/channels/1/2', 'javascript:alert(1)', '', null]) expect(discordInvite(bad)).toBeNull();
  });
  it('refuses secret keys placed in the public key variable', () => {
    const jwt = (role: string) => `x.${btoa(JSON.stringify({ role })).replace(/=+$/, '')}.y`;
    expect(publicKeyOnly('sb_publishable_abc123')).toBe('sb_publishable_abc123');
    expect(publicKeyOnly(jwt('anon'))).toBe(jwt('anon'));
    expect(publicKeyOnly('sb_secret_abc123')).toBeNull();
    expect(publicKeyOnly(jwt('service_role'))).toBeNull();
  });
  it('routes /admin/github to the GitHub editor', () => {
    expect(matchRoute('/admin')).toEqual({ name: 'admin' });
    expect(matchRoute('/admin/github')).toEqual({ name: 'adminGithub' });
    expect(matchRoute('/admin/other').name).toBe('notFound');
  });
});

describe('SupabaseVoteAdapter', () => {
  const summary = { normal: 2, strong: 1, mine: 'normal' };
  const fake = (o: { session?: boolean; anonError?: { code?: string; message?: string } | null; rpc?: { data: unknown; error: unknown } }) => {
    const calls: string[] = [];
    const c: VoteClient = {
      auth: {
        getSession: async () => ({ data: { session: o.session ? {} : null } }),
        signInAnonymously: async () => { calls.push('anon'); return { error: o.anonError ?? null }; },
      },
      rpc: (fn: string, args: Record<string, unknown>) => { calls.push(`${fn}:${JSON.stringify(args)}`); return Promise.resolve((o.rpc ?? { data: summary, error: null }) as { data: unknown; error: null }); },
    };
    return { c, calls };
  };
  it('reads aggregates without creating an identity', async () => {
    const { c, calls } = fake({});
    const r = await new SupabaseVoteAdapter(async () => c).get('almaz-online');
    expect(r).toEqual({ ok: true, summary });
    expect(calls).toEqual(['get_interest_summary:{"p_game_id":"almaz-online"}']);
  });
  it('signs in anonymously on first vote, then votes', async () => {
    const { c, calls } = fake({});
    await new SupabaseVoteAdapter(async () => c).set('almaz-online', 'strong');
    expect(calls).toEqual(['anon', 'set_interest_vote:{"p_game_id":"almaz-online","p_choice":"strong"}']);
  });
  it('reports unavailable when anonymous sign-in is disabled, offline when offline, error on failures', async () => {
    expect(await new SupabaseVoteAdapter(async () => fake({ anonError: { code: 'anonymous_provider_disabled' } }).c).set('x', 'normal')).toEqual({ ok: false, reason: 'unavailable' });
    expect(await new SupabaseVoteAdapter(async () => fake({}).c, () => true).get('x')).toEqual({ ok: false, reason: 'offline' });
    expect(await new SupabaseVoteAdapter(async () => fake({ rpc: { data: null, error: { message: 'boom' } } }).c).get('x')).toEqual({ ok: false, reason: 'error' });
    expect(await new SupabaseVoteAdapter(async () => fake({ rpc: { data: { normal: -1, strong: 0, mine: null }, error: null } }).c).get('x')).toEqual({ ok: false, reason: 'error' });
  });
});

describe('published content', () => {
  const base = { id: 'i1', kind: 'news' as const, slug: 'hello', game_ids: null, published_at: '2026-12-06T00:00:00Z', updated_at: '2026-12-06T00:00:00Z', author_snapshot: { author_id: 'a', display_name: 'Cartoon', title_label: 'Founder' }, body_md: 'x' };
  const rows = [
    { ...base, locale: 'ja' as const, title: 'こんにちは', locale_status: 'DRAFT' as const, reviewed: true },
    { ...base, locale: 'en' as const, title: 'Hello', locale_status: 'MACHINE_TRANSLATED' as const, reviewed: false },
    { ...base, locale: 'fr' as const, title: 'Bonjour', locale_status: 'VERIFIED' as const, reviewed: true },
    { ...base, locale: 'ko' as const, title: '안녕', locale_status: 'STALE' as const, reviewed: false },
    { ...base, id: 'orphan', locale: 'en' as const, title: 'No original', locale_status: 'VERIFIED' as const, reviewed: true },
  ];
  it('groups locales, drops items without the Japanese original, keeps public author fields only', () => {
    const items = groupRows(rows);
    expect(items.map((i) => i.id)).toEqual(['i1']);
    expect(items[0].author).toEqual({ author_id: 'a', display_name: 'Cartoon', title_label: 'Founder', staff_code: null });
  });
  it('labels unreviewed translations as provisional and falls back to Japanese for stale ones', () => {
    const [it] = groupRows(rows);
    expect(pickLocale(it, 'en')).toMatchObject({ lang: 'en', provisional: true });
    expect(pickLocale(it, 'fr')).toMatchObject({ lang: 'fr', provisional: false });
    expect(pickLocale(it, 'ko')).toMatchObject({ lang: 'ja', fallback: true });
    expect(pickLocale(it, 'ru')).toMatchObject({ lang: 'ja', fallback: true });
  });
});

describe('Wiki pack', () => {
  it('crc32 matches the standard value', () => { expect(crc32(new TextEncoder().encode('hello'))).toBe(0x3610a686); });
  it('builds a valid ZIP structure', () => {
    const z = zipStore([{ name: 'a.txt', text: 'hi' }], new Date('2026-12-06T00:00:00Z'));
    const v = new DataView(z.buffer);
    expect(v.getUint32(0, true)).toBe(0x04034b50);
    expect(v.getUint32(z.length - 22, true)).toBe(0x06054b50);
    expect(v.getUint16(z.length - 22 + 10, true)).toBe(1);
  });
  it('contains only published public text with a manifest; truthful when empty', () => {
    const empty = wikiFiles([], [], new Date('2026-12-06T00:00:00Z'));
    expect(empty.map((f) => f.name)).toEqual(['README.md', 'manifest.json', 'games.json']);
    expect(empty[0].text).toContain('No Wiki pages are published yet');
    const item = groupRows([
      { id: 'w', kind: 'wiki', slug: 'faq', game_ids: [], published_at: '2026-12-06T00:00:00Z', updated_at: '2026-12-06T00:00:00Z', author_snapshot: null, locale: 'ja', title: 'FAQ', body_md: '本文', locale_status: 'DRAFT', reviewed: true },
      { id: 'w', kind: 'wiki', slug: 'faq', game_ids: [], published_at: '2026-12-06T00:00:00Z', updated_at: '2026-12-06T00:00:00Z', author_snapshot: null, locale: 'en', title: 'FAQ', body_md: 'Body', locale_status: 'MACHINE_TRANSLATED', reviewed: false },
    ] as never);
    const files = wikiFiles([], item, new Date('2026-12-06T00:00:00Z'));
    expect(files.map((f) => f.name)).toContain('wiki/faq.ja.md');
    const manifest = JSON.parse(files[1].text);
    expect(manifest.pages[0].languages).toEqual([{ lang: 'ja', status: 'ORIGINAL', file: 'wiki/faq.ja.md' }, { lang: 'en', status: 'PROVISIONAL', file: 'wiki/faq.en.md' }]);
    const games = JSON.parse(files[2].text) as { releaseDate: unknown }[];
    expect(games.every((g) => g.releaseDate === null)).toBe(true);
  });
});

describe('diagnostics', () => {
  it('detects coarse browser/OS families in the right order', () => {
    const edge = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0';
    const safari = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
    expect(browserFamily(edge)).toBe('Edge 131');
    expect(osFamily(edge)).toBe('Windows');
    expect(browserFamily(safari)).toBe('Safari 18');
    expect(osFamily(safari)).toBe('iOS');
    expect(browserFamily('curl/8')).toBeUndefined();
  });
  it('collects only allow-listed values that the server also accepts', () => {
    const d = collectDiagnostics('/community?email=a@b.c#x', new Date('2026-12-06T01:02:03Z'));
    expect(Object.keys(d).every((k) => ['appVersion', 'browser', 'os', 'language', 'viewport', 'screen', 'route', 'timestampUtc', 'online', 'displayMode'].includes(k))).toBe(true);
    expect(d.route).toBe('/community');
    expect(JSON.stringify(d)).not.toMatch(/@|email|\?|#/);
    expect(sanitizeDiagnostics(d)).toEqual(d);
  });
});

describe('support client', () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });
  const input = { kind: 'inquiry' as const, category: 'bug', game: null, subject: 's', body: 'b', contact_name: '', reply_email: '', want_reply: false, diagnostics: null, website: '' };
  it('is honest when no backend is configured', async () => {
    const { submitSupport } = await import('../../src/services/support');
    expect(await submitSupport(input, 'k'.repeat(20))).toEqual({ ok: false, reason: 'unconfigured' });
  });
  it('maps server responses and never sends recipients', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://example.supabase.co');
    vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_test');
    vi.resetModules();
    const { submitSupport } = await import('../../src/services/support');
    const sent: RequestInit[] = [];
    const mk = (status: number, body: unknown) => (async (_u: RequestInfo | URL, init?: RequestInit) => { sent.push(init!); return new Response(JSON.stringify(body), { status }); }) as typeof fetch;
    expect(await submitSupport(input, 'k'.repeat(20), mk(200, { ticket: 'RSC-2026-000001', outcome: 'stored' }))).toEqual({ ok: true, ticket: 'RSC-2026-000001', outcome: 'stored' });
    expect(await submitSupport(input, 'k'.repeat(20), mk(503, { error: 'unavailable' }))).toEqual({ ok: false, reason: 'unavailable' });
    expect(await submitSupport(input, 'k'.repeat(20), mk(429, { error: 'rate_limited' }))).toEqual({ ok: false, reason: 'rate_limited' });
    expect(await submitSupport(input, 'k'.repeat(20), mk(400, { error: 'invalid', fields: ['subject'] }))).toEqual({ ok: false, reason: 'invalid', fields: ['subject'] });
    expect(await submitSupport(input, 'k'.repeat(20), mk(200, { ticket: 'x', outcome: 'sent to both' }))).toEqual({ ok: false, reason: 'error' });
    const body = JSON.parse(sent[0].body as string);
    expect(Object.keys(body).sort()).toEqual(['body', 'category', 'contact_name', 'diagnostics', 'game', 'idempotency_key', 'kind', 'reply_email', 'subject', 'want_reply', 'website']);
  });
});
