// Per-recipient delivery with idempotency and bounded retries. Storage is abstracted so it can be unit tested.
import type { MailProvider } from './mail.ts';
import { composeMail, nextAttemptDelayMinutes, type DeliveryConfig, type Submission } from './support.ts';

export type RecipientRole = 'rasco_to' | 'milo_cc';
export type DeliveryState = 'pending' | 'accepted' | 'failed' | 'disabled';
export interface DeliveryRow { recipient_role: RecipientRole; state: DeliveryState; attempts: number }

export interface DeliveryStore {
  rows(ticketId: string): Promise<DeliveryRow[]>;
  update(ticketId: string, role: RecipientRole, patch: { state: DeliveryState; attempts: number; provider_message_id?: string | null; last_error?: string | null; next_attempt_at?: string | null }): Promise<void>;
}

/** Sends to each fixed recipient that is still pending/failed. Never sends twice to a recipient that was accepted. */
export async function deliverTicket(store: DeliveryStore, provider: MailProvider, cfg: DeliveryConfig, s: Submission, ticketId: string, displayId: string, now = new Date()): Promise<Record<RecipientRole, DeliveryState>> {
  const rows = await store.rows(ticketId);
  const out = Object.fromEntries(rows.map((r) => [r.recipient_role, r.state])) as Record<RecipientRole, DeliveryState>;
  if (!cfg.enabled || !cfg.to || !cfg.cc || !cfg.from) return out;
  const target: Record<RecipientRole, string> = { rasco_to: cfg.to, milo_cc: cfg.cc };
  for (const r of rows) {
    if (r.state !== 'pending' && r.state !== 'failed') continue;
    const mail = composeMail(s, displayId, target[r.recipient_role], cfg.from);
    const res = await provider.send(mail, `${ticketId}:${r.recipient_role}`);
    const attempts = r.attempts + 1;
    if (res.ok) {
      await store.update(ticketId, r.recipient_role, { state: 'accepted', attempts, provider_message_id: res.id, last_error: null, next_attempt_at: null });
      out[r.recipient_role] = 'accepted';
    } else {
      const delay = res.retryable ? nextAttemptDelayMinutes(attempts - 1) : null;
      await store.update(ticketId, r.recipient_role, { state: 'failed', attempts, last_error: res.error, next_attempt_at: delay == null ? null : new Date(now.getTime() + delay * 60_000).toISOString() });
      out[r.recipient_role] = 'failed';
    }
  }
  return out;
}

/** What the visitor is told. "Sent" only when the provider accepted the message for BOTH recipients. */
export function publicOutcome(states: Partial<Record<RecipientRole, DeliveryState>>): 'sent' | 'queued' | 'failed' | 'stored' {
  const a = states.rasco_to, b = states.milo_cc;
  if (a === 'accepted' && b === 'accepted') return 'sent';
  if (a === 'disabled' && b === 'disabled') return 'stored';
  if (a === 'failed' || b === 'failed') return 'queued';
  return 'failed';
}
