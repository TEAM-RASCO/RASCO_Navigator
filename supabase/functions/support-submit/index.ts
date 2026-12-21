// Supabase Edge Function (Deno): public inquiry / feedback intake.
//   POST /support-submit         body: see _shared/support.ts validateSubmission
//   POST /support-submit/retry   header x-cron-secret: SUPPORT_CRON_SECRET  (scheduled retry of failed deliveries)
// Secrets (Supabase → Edge Functions → Secrets): SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (provided by Supabase),
//   SUPPORT_DELIVERY_ENABLED, SUPPORT_TO_RASCO, SUPPORT_CC (old name SUPPORT_CC_MILO), SUPPORT_FROM, MAIL_API_KEY, MAIL_PROVIDER (resend|mock),
//   ALLOWED_ORIGIN (default https://teamrasco.website), RATE_LIMIT_SALT (default: generated in the database), SUPPORT_CRON_SECRET, SUPPORT_QUEUE_WHEN_DISABLED (default: store and reply by hand).
import { createClient } from 'npm:@supabase/supabase-js@2';
import { deliverTicket, publicOutcome, type DeliveryStore, type RecipientRole } from '../_shared/deliver.ts';
import { corsHeaders, json, sha256Hex, apiKey } from '../_shared/http.ts';
import { MockProvider, ResendProvider, type MailProvider } from '../_shared/mail.ts';
import { deliveryConfig, LIMITS, validateSubmission, type Submission } from '../_shared/support.ts';

const env = (k: string) => Deno.env.get(k);
const db = createClient(env('SUPABASE_URL')!, apiKey(env, 'secret'), { auth: { persistSession: false } });

const store: DeliveryStore = {
  async rows(id) {
    const { data, error } = await db.from('support_delivery').select('recipient_role,state,attempts').eq('ticket_id', id);
    if (error) throw error;
    return data ?? [];
  },
  async update(id, role, patch) {
    const { error } = await db.from('support_delivery').update({ ...patch, updated_at: new Date().toISOString() }).eq('ticket_id', id).eq('recipient_role', role);
    if (error) throw error;
  },
};

// Salt for the rate-limit hash: the RATE_LIMIT_SALT secret if set, otherwise the value generated inside the database
// (app_settings 'support.rate_limit_salt', readable only with the service role). Cached per function instance.
let saltCache: string | null = null;
async function rateLimitSalt(): Promise<string> {
  const fromEnv = env('RATE_LIMIT_SALT');
  if (fromEnv) return fromEnv;
  if (saltCache !== null) return saltCache;
  const { data } = await db.from('app_settings').select('value').eq('key', 'support.rate_limit_salt').maybeSingle();
  saltCache = typeof data?.value === 'string' ? data.value : '';
  return saltCache;
}

function provider(): MailProvider {
  return env('MAIL_PROVIDER') === 'mock' ? new MockProvider() : new ResendProvider(env('MAIL_API_KEY') ?? '');
}

Deno.serve(async (req) => {
  const headers = corsHeaders(req, env('ALLOWED_ORIGIN'));
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (req.method !== 'POST') return json({ error: 'method' }, 405, headers);
  const url = new URL(req.url);
  const cfg = deliveryConfig(env);

  // ---------------------------------------------------------------- scheduled retry
  if (url.pathname.endsWith('/retry')) {
    const secret = env('SUPPORT_CRON_SECRET');
    if (!secret || req.headers.get('x-cron-secret') !== secret) return json({ error: 'forbidden' }, 403, headers);
    const { data } = await db.from('support_delivery').select('ticket_id').eq('state', 'failed').lte('next_attempt_at', new Date().toISOString()).limit(20);
    let n = 0;
    for (const id of new Set((data ?? []).map((r: { ticket_id: string }) => r.ticket_id))) {
      const { data: t } = await db.from('support_tickets').select('*').eq('id', id).single();
      if (!t) continue;
      await deliverTicket(store, provider(), cfg, t as Submission, t.id, t.display_id);
      n++;
    }
    return json({ retried: n }, 200, headers);
  }

  // ---------------------------------------------------------------- public intake
  if (!headers['Access-Control-Allow-Origin']) return json({ error: 'origin' }, 403, headers);
  const raw = await req.text();
  if (raw.length > LIMITS.payloadBytes) return json({ error: 'too_large' }, 413, headers);
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return json({ error: 'invalid' }, 400, headers); }
  const v = validateSubmission(body);
  if (!v.ok) return json({ error: 'invalid', fields: v.errors.filter((e) => !e.startsWith('spam')) }, 400, headers);

  // Without automatic e-mail the message is stored and staff reply by hand from /admin (owner decision 2026-12-12;
  // the visitor is told exactly that). Set SUPPORT_QUEUE_WHEN_DISABLED=false to refuse messages instead.
  const queueAllowed = env('SUPPORT_QUEUE_WHEN_DISABLED') !== 'false';
  if (!cfg.enabled && !queueAllowed) return json({ error: 'unavailable' }, 503, headers);

  // Rate limit by a salted, daily-rotating hash of the client address (the address itself is never stored).
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';
  const bucket = await sha256Hex(`${await rateLimitSalt()}|${new Date().toISOString().slice(0, 10)}|${ip}`);
  const limit = Number(env('SUPPORT_MAX_PER_HOUR') ?? '5');
  const { data: allowed, error: rlErr } = await db.rpc('support_rate_hit', { p_bucket: bucket, p_limit: limit });
  if (rlErr) return json({ error: 'server' }, 500, headers);
  if (!allowed) return json({ error: 'rate_limited' }, 429, headers);

  const { data: created, error } = await db.rpc('support_create_ticket', { p: v.value, p_delivery_enabled: cfg.enabled });
  if (error || !created) return json({ error: 'server' }, 500, headers);
  const states = cfg.enabled ? await deliverTicket(store, provider(), cfg, v.value, created.id, created.display_id) : { rasco_to: 'disabled', milo_cc: 'disabled' } as Record<RecipientRole, 'disabled'>;
  // Recipient addresses are never returned to the browser.
  return json({ ticket: created.display_id, outcome: publicOutcome(states) }, 200, headers);
});
