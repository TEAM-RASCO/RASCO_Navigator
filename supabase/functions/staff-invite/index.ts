// Supabase Edge Function (Deno): invite a staff member (invitation-only accounts; no public staff sign-up).
//   POST /staff-invite  Authorization: Bearer <signed-in staff JWT>  body: { email, role, display_name }
// The caller's identity comes from their own session; capability is checked again in register_invitation().
// Sending the invitation e-mail is an externally visible action: run it only after the owner approved the invitee.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders, json, apiKey, DEFAULT_SITE_ORIGIN } from '../_shared/http.ts';
import { isValidEmail } from '../_shared/support.ts';

const env = (k: string) => Deno.env.get(k);
const ROLES = ['OWNER', 'CO_FOUNDER', 'ADMINISTRATOR', 'EDITOR', 'TRANSLATOR', 'REVIEWER'];

Deno.serve(async (req) => {
  const headers = corsHeaders(req, env('ALLOWED_ORIGIN'));
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (req.method !== 'POST' || !headers['Access-Control-Allow-Origin']) return json({ error: 'forbidden' }, 403, headers);
  const jwt = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  const admin = createClient(env('SUPABASE_URL')!, apiKey(env, 'secret'), { auth: { persistSession: false } });
  const { data: who } = await admin.auth.getUser(jwt);
  if (!who?.user) return json({ error: 'unauthenticated' }, 401, headers);
  // privileged action: require an MFA session (aal2) — the user client sees the JWT's aal claim
  const asUser = createClient(env('SUPABASE_URL')!, apiKey(env, 'publishable'), { global: { headers: { Authorization: `Bearer ${jwt}` } }, auth: { persistSession: false } });
  const { data: can } = await asUser.rpc('has_cap', { cap: 'staff.manage' });
  if (can !== true) return json({ error: 'forbidden' }, 403, headers);

  let body: { email?: unknown; role?: unknown; display_name?: unknown };
  try { body = await req.json(); } catch { return json({ error: 'invalid' }, 400, headers); }
  const email = typeof body.email === 'string' ? body.email.trim() : '';
  const role = typeof body.role === 'string' && ROLES.includes(body.role) ? body.role : null;
  const name = typeof body.display_name === 'string' ? body.display_name.trim().slice(0, 60) : '';
  if (!isValidEmail(email) || !role || !name) return json({ error: 'invalid' }, 400, headers);

  const redirectTo = `${(env('SITE_ORIGIN') || DEFAULT_SITE_ORIGIN).replace(/\/$/, '')}/admin`;
  const { data: inv, error } = await admin.auth.admin.inviteUserByEmail(email, { redirectTo });
  if (error || !inv?.user) return json({ error: 'invite_failed' }, 502, headers);
  const { error: regErr } = await admin.rpc('register_invitation', { p_actor: who.user.id, p_user_id: inv.user.id, p_role: role, p_display_name: name });
  if (regErr) return json({ error: 'register_failed' }, 400, headers);
  return json({ invited: true }, 200, headers);
});
