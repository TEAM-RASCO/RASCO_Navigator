// Pure, runtime-independent support/feedback logic shared by the Edge Function (Deno) and unit tests (Node).
// No secrets live here; configuration is passed in from the function's environment.

export type TicketKind = 'inquiry' | 'feedback';
export const INQUIRY_CATEGORIES = ['account', 'bug', 'gameplay', 'website', 'business', 'other'] as const;
export const FEEDBACK_CATEGORIES = ['feature', 'bug', 'translation', 'design', 'other'] as const;
export const SERVICES = ['meridian-blue-christmas', 'demesne-online-wars', 'almaz-online', 'navigator', 'other'] as const;

export const LIMITS = { subject: 160, body: 8000, name: 80, email: 254, diagValue: 120, payloadBytes: 16_000 } as const;

/** diagnostics the client may send — anything else is dropped */
export const DIAGNOSTIC_KEYS = ['appVersion', 'browser', 'os', 'language', 'viewport', 'screen', 'route', 'timestampUtc', 'online', 'displayMode'] as const;
export type Diagnostics = Partial<Record<(typeof DIAGNOSTIC_KEYS)[number], string>>;

export interface Submission {
  kind: TicketKind;
  category: string;
  game: string | null;
  subject: string;
  body: string;
  contact_name: string | null;
  reply_email: string | null;
  diagnostics: Diagnostics | null;
  idempotency_key: string;
}

const CTRL = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/; // control chars except \t \n \r
const LINEBREAK = /[\r\n\u{2028}\u{2029}]/u;
export const EMAIL_RE = /^[^\s@<>",;()\[\]\\]+@[^\s@<>",;()\[\]\\]+\.[A-Za-z]{2,}$/;

export function isValidEmail(v: string): boolean {
  return v.length <= LIMITS.email && EMAIL_RE.test(v) && !LINEBREAK.test(v);
}

const str = (v: unknown) => (typeof v === 'string' ? v : null);

/** route without query, hash or anything that looks like personal data; only known site sections */
export function safeRoute(v: string): string | null {
  const p = v.split(/[?#]/)[0];
  if (!/^\/[A-Za-z0-9/_-]{0,80}$/.test(p)) return null;
  const seg = p.split('/').filter(Boolean);
  const known = ['games', 'news', 'wiki', 'downloads', 'community', 'about', 'settings', 'admin'];
  if (seg.length && !known.includes(seg[0])) return '/(other)';
  return '/' + seg.slice(0, 2).join('/');
}

export function sanitizeDiagnostics(d: unknown): Diagnostics | null {
  if (!d || typeof d !== 'object' || Array.isArray(d)) return null;
  const out: Diagnostics = {};
  for (const k of DIAGNOSTIC_KEYS) {
    const v = str((d as Record<string, unknown>)[k]);
    if (v == null) continue;
    const t = v.trim().slice(0, LIMITS.diagValue);
    if (!t || CTRL.test(t) || LINEBREAK.test(t)) continue;
    if (k === 'route') { const r = safeRoute(t); if (r) out.route = r; continue; }
    if (/https?:|@/.test(t)) continue; // no URLs or addresses smuggled into diagnostics
    out[k] = t;
  }
  return Object.keys(out).length ? out : null;
}

export type ValidationResult = { ok: true; value: Submission } | { ok: false; errors: string[] };

export function validateSubmission(raw: unknown): ValidationResult {
  const e: string[] = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, errors: ['body'] };
  const r = raw as Record<string, unknown>;
  const allowed = new Set(['kind', 'category', 'game', 'subject', 'body', 'contact_name', 'reply_email', 'want_reply', 'diagnostics', 'idempotency_key', 'captcha_token', 'website']);
  for (const k of Object.keys(r)) if (!allowed.has(k)) e.push(`unknown:${k}`);
  // honeypot field: real users never fill it
  if (str(r.website)) e.push('spam');
  const kind = r.kind === 'inquiry' || r.kind === 'feedback' ? r.kind : null;
  if (!kind) e.push('kind');
  const category = str(r.category);
  const cats: readonly string[] = kind === 'feedback' ? FEEDBACK_CATEGORIES : INQUIRY_CATEGORIES;
  if (!category || !cats.includes(category)) e.push('category');
  const game = r.game == null || r.game === '' ? null : str(r.game);
  if (game !== null && !(SERVICES as readonly string[]).includes(game)) e.push('game');
  const subject = (str(r.subject) ?? '').trim();
  if (!subject || subject.length > LIMITS.subject || LINEBREAK.test(subject) || CTRL.test(subject)) e.push('subject');
  const body = (str(r.body) ?? '').replace(/\r\n/g, '\n').trim();
  if (!body || body.length > LIMITS.body || CTRL.test(body)) e.push('body');
  const name = (str(r.contact_name) ?? '').trim() || null;
  if (name && (name.length > LIMITS.name || LINEBREAK.test(name) || CTRL.test(name))) e.push('contact_name');
  const email = (str(r.reply_email) ?? '').trim() || null;
  // Owner decision 2026-12-12: every message needs a reply address in a valid format (staff reply by e-mail by hand).
  if (!email) e.push('reply_email_required');
  else if (!isValidEmail(email)) e.push('reply_email');
  const key = str(r.idempotency_key);
  if (!key || !/^[A-Za-z0-9_-]{16,80}$/.test(key)) e.push('idempotency_key');
  if (e.length) return { ok: false, errors: e };
  return { ok: true, value: { kind: kind!, category: category!, game, subject, body, contact_name: name, reply_email: email, diagnostics: sanitizeDiagnostics(r.diagnostics), idempotency_key: key! } };
}

// ---------------------------------------------------------------- delivery configuration (server-only values)
export interface DeliveryConfig { enabled: boolean; to: string | null; cc: string | null; from: string | null; reason: string | null }

export function deliveryConfig(env: (k: string) => string | undefined): DeliveryConfig {
  const to = (env('SUPPORT_TO_RASCO') ?? '').trim();
  // SUPPORT_CC is the current name; SUPPORT_CC_MILO is still read for old configurations (the address is no longer Milo's)
  const cc = (env('SUPPORT_CC') ?? env('SUPPORT_CC_MILO') ?? '').trim();
  const from = (env('SUPPORT_FROM') ?? '').trim();
  const reasons: string[] = [];
  if (env('SUPPORT_DELIVERY_ENABLED') !== 'true') reasons.push('delivery disabled');
  if (!isValidEmail(to)) reasons.push('SUPPORT_TO_RASCO missing/invalid');
  if (!isValidEmail(cc)) reasons.push('SUPPORT_CC missing/invalid');
  if (!isValidEmail(from)) reasons.push('SUPPORT_FROM missing/invalid');
  if (!env('MAIL_API_KEY')) reasons.push('MAIL_API_KEY missing');
  if (to && cc && to.toLowerCase() === cc.toLowerCase()) reasons.push('recipients must be two different mailboxes');
  return { enabled: reasons.length === 0, to: isValidEmail(to) ? to : null, cc: isValidEmail(cc) ? cc : null, from: isValidEmail(from) ? from : null, reason: reasons.join('; ') || null };
}

// ---------------------------------------------------------------- e-mail composition (plain text; nothing untrusted in headers except a validated Reply-To)
export interface OutgoingMail { from: string; to: string; replyTo: string | null; subject: string; text: string }

const KIND_JA: Record<TicketKind, string> = { inquiry: 'お問い合わせ', feedback: 'ご意見' };

export function composeMail(s: Submission, displayId: string, to: string, from: string): OutgoingMail {
  // Subject carries only the ticket id and fixed labels — never user text or diagnostics.
  const subject = `[RASCO ${KIND_JA[s.kind]}] ${displayId}`;
  const diag = s.diagnostics ? Object.entries(s.diagnostics).map(([k, v]) => `  ${k}: ${v}`).join('\n') : '  (なし / none)';
  const text = [
    `受付番号 / Ticket: ${displayId}`,
    `種別 / Type: ${KIND_JA[s.kind]} (${s.kind})`,
    `カテゴリ / Category: ${s.category}`,
    `対象 / Service: ${s.game ?? '-'}`,
    `件名 / Subject: ${s.subject}`,
    `名前 / Name: ${s.contact_name ?? '-'}`,
    `返信先 / Reply-To: ${s.reply_email ?? '（なし：直接の返信はできません / none: no direct reply possible）'}`,
    '',
    '--- 本文 / Message ---',
    s.body,
    '',
    '--- 診断情報（送信者が確認済み） / Diagnostics (shown to the sender before sending) ---',
    diag,
  ].join('\n');
  if (LINEBREAK.test(subject) || LINEBREAK.test(to) || LINEBREAK.test(from) || (s.reply_email && LINEBREAK.test(s.reply_email))) throw new Error('header injection');
  return { from, to, replyTo: s.reply_email, subject, text };
}

/** bounded exponential backoff for failed deliveries (minutes): 1, 5, 25, 120, then give up */
export function nextAttemptDelayMinutes(attempts: number): number | null {
  const steps = [1, 5, 25, 120];
  return attempts < steps.length ? steps[attempts] : null;
}
