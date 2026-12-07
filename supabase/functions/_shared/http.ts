// CORS limited to the approved site origins (ALLOWED_ORIGIN, comma separated). CORS is not authentication.
/** Public site origin used when the ALLOWED_ORIGIN / SITE_ORIGIN function settings are not set (not a secret). */
export const DEFAULT_SITE_ORIGIN = 'https://teamrasco.website';
export function corsHeaders(req: Request, allowed: string | undefined): Record<string, string> {
  const origin = req.headers.get('origin') ?? '';
  const list = (allowed || DEFAULT_SITE_ORIGIN).split(',').map((s) => s.trim()).filter(Boolean);
  const h: Record<string, string> = { 'Vary': 'Origin', 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
  if (list.includes(origin)) {
    h['Access-Control-Allow-Origin'] = origin;
    h['Access-Control-Allow-Headers'] = 'authorization, apikey, content-type, x-client-info';
    h['Access-Control-Allow-Methods'] = 'POST, OPTIONS';
  }
  return h;
}
export const json = (body: unknown, status: number, headers: Record<string, string>) => new Response(JSON.stringify(body), { status, headers });
export async function sha256Hex(s: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Supabase API keys provided to Edge Functions. Current platform: SUPABASE_SECRET_KEYS / SUPABASE_PUBLISHABLE_KEYS
 * (JSON dictionaries, e.g. {"default": "sb_secret_…"}); legacy projects: SUPABASE_SERVICE_ROLE_KEY / SUPABASE_ANON_KEY.
 */
export function apiKey(env: (k: string) => string | undefined, kind: 'secret' | 'publishable'): string {
  const dict = env(kind === 'secret' ? 'SUPABASE_SECRET_KEYS' : 'SUPABASE_PUBLISHABLE_KEYS');
  if (dict) {
    try { const d = JSON.parse(dict) as Record<string, string>; const k = d.default ?? Object.values(d)[0]; if (k) return k; } catch { /* fall through */ }
  }
  const legacy = env(kind === 'secret' ? 'SUPABASE_SERVICE_ROLE_KEY' : 'SUPABASE_ANON_KEY') ?? (kind === 'publishable' ? env('SUPABASE_PUBLISHABLE_KEY') : env('SUPABASE_SECRET_KEY'));
  if (!legacy) throw new Error(`missing Supabase ${kind} key`);
  return legacy;
}
