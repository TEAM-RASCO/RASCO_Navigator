// Client for the support-submit Edge Function. Recipients are server-side settings and never part of this bundle.
import type { Diagnostics, TicketKind } from '../../supabase/functions/_shared/support';
import { SITE } from '../config/site';
import { functionsUrl, isOffline, supabaseConfigured } from './supabase';

import { LIMITS } from '../../supabase/functions/_shared/support';
export { INQUIRY_CATEGORIES, FEEDBACK_CATEGORIES, SERVICES, LIMITS } from '../../supabase/functions/_shared/support';

export interface SupportInput {
  kind: TicketKind; category: string; game: string | null; subject: string; body: string;
  contact_name: string; reply_email: string; want_reply: boolean; diagnostics: Diagnostics | null; website: string;
}
export type SupportOutcome =
  | { ok: true; ticket: string; outcome: 'sent' | 'queued' | 'stored' | 'failed' }
  | { ok: false; reason: 'unconfigured' | 'offline' | 'invalid' | 'unavailable' | 'rate_limited' | 'error'; fields?: string[] };

export const newIdempotencyKey = () => (crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}`).replace(/[^A-Za-z0-9]/g, '').slice(0, 40).padEnd(16, '0');

export async function submitSupport(input: SupportInput, idempotencyKey: string, fetchImpl: typeof fetch = (...a) => fetch(...a)): Promise<SupportOutcome> {
  if (!supabaseConfigured) return { ok: false, reason: 'unconfigured' };
  if (isOffline()) return { ok: false, reason: 'offline' };
  const body = {
    kind: input.kind, category: input.category, game: input.game || null, subject: input.subject, body: input.body,
    contact_name: input.contact_name || null, reply_email: input.reply_email || null, want_reply: input.want_reply,
    diagnostics: input.diagnostics, idempotency_key: idempotencyKey, website: input.website,
  };
  try {
    const r = await fetchImpl(functionsUrl('support-submit'), {
      method: 'POST', headers: { 'content-type': 'application/json', apikey: SITE.supabase.key! }, body: JSON.stringify(body), credentials: 'omit',
    });
    const j = (await r.json().catch(() => ({}))) as { ticket?: string; outcome?: string; error?: string; fields?: string[] };
    if (r.ok && typeof j.ticket === 'string' && ['sent', 'queued', 'stored', 'failed'].includes(j.outcome ?? '')) {
      return { ok: true, ticket: j.ticket, outcome: j.outcome as 'sent' };
    }
    // an older receiving function does not know every work yet: send the same message under "other", with the work named in the subject
    if (r.status === 400 && input.game && input.game !== 'other' && Array.isArray(j.fields) && j.fields.length === 1 && j.fields[0] === 'game') {
      return submitSupport({ ...input, game: 'other', subject: `[${input.game}] ${input.subject}`.slice(0, LIMITS.subject) }, idempotencyKey, fetchImpl);
    }
    if (r.status === 400) return { ok: false, reason: 'invalid', fields: Array.isArray(j.fields) ? j.fields : [] };
    if (r.status === 429) return { ok: false, reason: 'rate_limited' };
    if (r.status === 503) return { ok: false, reason: 'unavailable' };
    return { ok: false, reason: 'error' };
  } catch { return { ok: false, reason: isOffline() ? 'offline' : 'error' }; }
}
