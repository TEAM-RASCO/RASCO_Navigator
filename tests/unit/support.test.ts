import { describe, expect, it } from 'vitest';
import { deliverTicket, publicOutcome, type DeliveryRow, type DeliveryStore } from '../../supabase/functions/_shared/deliver';
import { MockProvider } from '../../supabase/functions/_shared/mail';
import { composeMail, deliveryConfig, sanitizeDiagnostics, validateSubmission, type Submission } from '../../supabase/functions/_shared/support';

const base = { kind: 'inquiry', category: 'bug', game: 'almaz-online', subject: '画面が止まる', body: '本文', idempotency_key: 'k'.repeat(24) };

describe('support intake validation (S01/S03/S05)', () => {
  it('accepts a valid inquiry and drops unknown diagnostics', () => {
    const r = validateSubmission({ ...base, reply_email: 'user@example.com', want_reply: true, diagnostics: { language: 'ja', route: '/games/almaz-online?x=1#y', cookie: 'secret', ip: '1.2.3.4' } });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.diagnostics).toEqual({ language: 'ja', route: '/games/almaz-online' });
  });
  it('rejects header injection, oversize fields, unknown fields and honeypot', () => {
    expect(validateSubmission({ ...base, reply_email: 'a@b.co\r\nBcc: x@y.z' }).ok).toBe(false);
    expect(validateSubmission({ ...base, subject: 'a\nb' }).ok).toBe(false);
    expect(validateSubmission({ ...base, body: 'x'.repeat(8001) }).ok).toBe(false);
    expect(validateSubmission({ ...base, to: 'attacker@example.com' }).ok).toBe(false);
    expect(validateSubmission({ ...base, website: 'spam' }).ok).toBe(false);
    expect(validateSubmission({ ...base, category: 'nope' }).ok).toBe(false);
    expect(validateSubmission({ ...base, game: 'other-studio-game' }).ok).toBe(false);
  });
  it('always requires a reply address in a valid format (inquiries and feedback)', () => {
    const errs = (x: Record<string, unknown>) => { const r = validateSubmission(x); return r.ok ? [] : r.errors; };
    expect(errs({ ...base })).toContain('reply_email_required');
    expect(errs({ ...base, kind: 'feedback', category: 'design' })).toContain('reply_email_required');
    expect(errs({ ...base, reply_email: 'not-an-address' })).toContain('reply_email');
    expect(errs({ ...base, reply_email: 'user@localhost' })).toContain('reply_email');
    expect(validateSubmission({ ...base, kind: 'feedback', category: 'design', reply_email: 'user@example.com' }).ok).toBe(true);
  });
  it('strips URLs, addresses and personal path segments from diagnostics', () => {
    expect(sanitizeDiagnostics({ browser: 'Chrome 140', os: 'https://evil', language: 'me@example.com', route: '/users/taro/profile' })).toEqual({ browser: 'Chrome 140', route: '/(other)' });
    expect(sanitizeDiagnostics('nope')).toBeNull();
  });
});

describe('delivery configuration and mail (S02)', () => {
  const env = (o: Record<string, string>) => (k: string) => o[k];
  const full = { SUPPORT_DELIVERY_ENABLED: 'true', SUPPORT_TO_RASCO: 'team@example.org', SUPPORT_CC_MILO: 'milo@example.org', SUPPORT_FROM: 'support@example.org', MAIL_API_KEY: 'x' };
  it('is enabled only when both distinct recipients, sender and key are configured', () => {
    expect(deliveryConfig(env(full)).enabled).toBe(true);
    expect(deliveryConfig(env({ ...full, SUPPORT_CC_MILO: '' })).enabled).toBe(false);
    expect(deliveryConfig(env({ ...full, SUPPORT_CC_MILO: 'TEAM@example.org' })).enabled).toBe(false);
    expect(deliveryConfig(env({ ...full, SUPPORT_DELIVERY_ENABLED: 'false' })).enabled).toBe(false);
  });
  it('keeps user text out of headers and sets Reply-To only to the validated address', () => {
    const v = validateSubmission({ ...base, reply_email: 'user@example.com' });
    if (!v.ok) throw new Error('fixture');
    const m = composeMail(v.value, 'RSC-2026-000001', 'team@example.org', 'support@example.org');
    expect(m.subject).toBe('[RASCO お問い合わせ] RSC-2026-000001');
    expect(m.replyTo).toBe('user@example.com');
    expect(m.text).toContain('画面が止まる');
  });

  class MemStore implements DeliveryStore {
    data = new Map<string, DeliveryRow>([['rasco_to', { recipient_role: 'rasco_to', state: 'pending', attempts: 0 }], ['milo_cc', { recipient_role: 'milo_cc', state: 'pending', attempts: 0 }]]);
    async rows() { return [...this.data.values()]; }
    async update(_id: string, role: 'rasco_to' | 'milo_cc', p: { state: DeliveryRow['state']; attempts: number }) { this.data.set(role, { recipient_role: role, state: p.state, attempts: p.attempts }); }
  }
  const sub = (validateSubmission({ ...base, reply_email: 'user@example.com' }) as { ok: true; value: Submission }).value;

  it('sends separately to TEAM RASCO and Milo and reports "sent" only when both were accepted', async () => {
    const store = new MemStore(); const mock = new MockProvider();
    const s = await deliverTicket(store, mock, deliveryConfig(env(full)), sub, 't1', 'RSC-2026-000001');
    expect(mock.sent.map((x) => x.mail.to).sort()).toEqual(['milo@example.org', 'team@example.org']);
    expect(publicOutcome(s)).toBe('sent');
    // retry never resends an accepted recipient
    await deliverTicket(store, mock, deliveryConfig(env(full)), sub, 't1', 'RSC-2026-000001');
    expect(mock.sent).toHaveLength(2);
  });
  it('a failure for one recipient is not reported as success and is retried later', async () => {
    const store = new MemStore(); const mock = new MockProvider(new Set(['milo@example.org']));
    const s = await deliverTicket(store, mock, deliveryConfig(env(full)), sub, 't2', 'RSC-2026-000002');
    expect(publicOutcome(s)).toBe('queued');
    expect(store.data.get('milo_cc')?.state).toBe('failed');
    const ok = new MockProvider();
    const s2 = await deliverTicket(store, ok, deliveryConfig(env(full)), sub, 't2', 'RSC-2026-000002');
    expect(ok.sent.map((x) => x.mail.to)).toEqual(['milo@example.org']);
    expect(publicOutcome(s2)).toBe('sent');
  });
  it('does nothing when delivery is not configured', async () => {
    const store = new MemStore(); const mock = new MockProvider();
    await deliverTicket(store, mock, deliveryConfig(env({})), sub, 't3', 'RSC-2026-000003');
    expect(mock.sent).toHaveLength(0);
  });
});

import { apiKey } from '../../supabase/functions/_shared/http';
describe('Edge Function API key lookup', () => {
  it('prefers the current key dictionaries and falls back to legacy variables', () => {
    const env = (o: Record<string, string>) => (k: string) => o[k];
    expect(apiKey(env({ SUPABASE_SECRET_KEYS: '{"default":"sb_secret_a"}', SUPABASE_SERVICE_ROLE_KEY: 'legacy' }), 'secret')).toBe('sb_secret_a');
    expect(apiKey(env({ SUPABASE_SERVICE_ROLE_KEY: 'legacy' }), 'secret')).toBe('legacy');
    expect(apiKey(env({ SUPABASE_PUBLISHABLE_KEYS: '{"default":"sb_publishable_b"}' }), 'publishable')).toBe('sb_publishable_b');
    expect(() => apiKey(env({}), 'secret')).toThrow();
  });
});
