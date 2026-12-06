// Transactional mail providers. Real sending happens only when the owner has configured and approved delivery.
import type { OutgoingMail } from './support.ts';

export type SendResult = { ok: true; id: string } | { ok: false; error: string; retryable: boolean };

export interface MailProvider { send(m: OutgoingMail, idempotencyKey: string): Promise<SendResult> }

/** Resend (https://resend.com) HTTP API. The key stays in the Edge Function secret store. */
export class ResendProvider implements MailProvider {
  constructor(private apiKey: string, private fetchImpl: typeof fetch = (...a) => fetch(...a)) {}
  async send(m: OutgoingMail, idempotencyKey: string): Promise<SendResult> {
    try {
      const r = await this.fetchImpl('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${this.apiKey}`, 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey },
        body: JSON.stringify({ from: m.from, to: [m.to], subject: m.subject, text: m.text, ...(m.replyTo ? { reply_to: m.replyTo } : {}) }),
      });
      if (r.ok) { const j = (await r.json()) as { id?: string }; return { ok: true, id: j.id ?? 'accepted' }; }
      return { ok: false, error: `provider ${r.status}`, retryable: r.status === 429 || r.status >= 500 };
    } catch { return { ok: false, error: 'network', retryable: true }; }
  }
}

/** Records messages instead of sending them (local development and tests). */
export class MockProvider implements MailProvider {
  sent: Array<{ mail: OutgoingMail; key: string }> = [];
  constructor(private failFor: Set<string> = new Set()) {}
  async send(m: OutgoingMail, key: string): Promise<SendResult> {
    if (this.failFor.has(m.to)) return { ok: false, error: 'mock failure', retryable: true };
    if (this.sent.some((s) => s.key === key)) return { ok: true, id: `mock-dup-${key}` }; // provider-side idempotency
    this.sent.push({ mail: m, key });
    return { ok: true, id: `mock-${this.sent.length}` };
  }
}
