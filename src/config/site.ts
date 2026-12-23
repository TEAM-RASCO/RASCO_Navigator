// Site configuration. Every external value is UNSET until verified and supplied (see .env.example).
// Nothing here may contain secrets: VITE_* values are bundled into the public site.

const clean = (v: unknown): string | null => {
  const s = typeof v === 'string' ? v.trim() : '';
  return s ? s : null;
};
const httpsOnly = (v: unknown): string | null => { const s = clean(v); return s && /^https:\/\/[^\s]+$/.test(s) ? s : null; };
const email = (v: unknown): string | null => { const s = clean(v); return s && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) ? s : null; };

/** genuine Discord invitation links only (https://discord.gg/… or https://discord.com/invite/…) — anything else is ignored */
export const DISCORD_INVITE_RE = /^https:\/\/(discord\.gg\/[A-Za-z0-9-]{2,32}|(www\.)?discord\.com\/invite\/[A-Za-z0-9-]{2,32})$/;
export const discordInvite = (v: unknown): string | null => { const s = clean(v); return s && DISCORD_INVITE_RE.test(s) ? s : null; };

/** refuses secret keys by mistake placed in a public variable (sb_secret_… or a legacy JWT whose role is service_role) */
export function publicKeyOnly(v: unknown): string | null {
  const k = clean(v);
  if (!k || /^sb_secret_/.test(k)) return null;
  const parts = k.split('.');
  if (parts.length === 3) {
    try {
      const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/'))) as { role?: string };
      if (payload.role !== 'anon') return null;
    } catch { return null; }
  }
  return k;
}

/** TEAM RASCO's own donation page only: https, and never another organisation's site that the works link to. */
export function donationUrl(v: unknown): string | null {
  const s = httpsOnly(v);
  if (!s) return null;
  try { const h = new URL(s).hostname; return h === 'esyverse.com' || h.endsWith('.esyverse.com') ? null : s; } catch { return null; }
}

const env = import.meta.env;
function logins(v: unknown): string[] {
  return (clean(v) ?? '').split(',').map((x) => x.trim().toLowerCase()).filter((x) => /^[a-z0-9](?:[a-z0-9-]{0,38})$/.test(x));
}

export const SITE = {
  name: 'RASCO Navigator',
  team: 'TEAM RASCO',
  slogan: 'MAKE WORLDS. MOVE PEOPLE.',
  /** intended production origin (registration/DNS not verified) — canonical tags are emitted only when set */
  origin: httpsOnly(env.VITE_SITE_ORIGIN),
  /** planned domain kept for documentation only; not used for links until verified */
  intendedDomain: 'teamrasco.website',
  /** optional donations to TEAM RASCO. Unset = no button is shown. */
  donateUrl: donationUrl(env.VITE_DONATE_URL),
  contact: {
    discord: httpsOnly(env.VITE_DISCORD_URL),
    email: email(env.VITE_CONTACT_EMAIL),
    contactForm: httpsOnly(env.VITE_CONTACT_FORM_URL),
    feedbackForm: httpsOnly(env.VITE_FEEDBACK_FORM_URL),
  },
  /** Discord invitations per community (team + each game). Unset = "準備中". The staff console can override these. */
  discord: {
    team: discordInvite(env.VITE_DISCORD_TEAM) ?? discordInvite(env.VITE_DISCORD_URL),
    'almaz-online': discordInvite(env.VITE_DISCORD_ALMAZ),
    'mode-city-wars': discordInvite(env.VITE_DISCORD_WARS),
    'mode-city-rp': discordInvite(env.VITE_DISCORD_RP),
  } as Record<string, string | null>,
  votes: { apiBase: httpsOnly(env.VITE_VOTE_API_BASE) },
  /** Supabase backend (accounts, CMS, votes, support). Both values are public by design; RLS protects the data. */
  supabase: {
    url: httpsOnly(env.VITE_SUPABASE_URL),
    key: publicKeyOnly(env.VITE_SUPABASE_PUBLISHABLE_KEY),
  },
  /** admin mode: team repository "owner/name" and base branch that pull requests target (unset until the repo exists) */
  admin: {
    repo: clean(env.VITE_GITHUB_REPO), base: clean(env.VITE_GITHUB_BASE) ?? 'main',
    /** 08 §2: GitHub logins allowed to use a PAT here (comma separated, case-insensitive). Since 2026-12-20: Cartoon only */
    allowedLogins: logins(env.VITE_ADMIN_GITHUB_LOGINS),
    /** Q01/Q181: Cartoon's GitHub login (Founder, emergency publishing) */
    founderLogin: logins(env.VITE_FOUNDER_GITHUB_LOGIN)[0] ?? null,
    /** Q174: delegated final approvers (subset of allowedLogins) */
    approverLogins: logins(env.VITE_APPROVER_GITHUB_LOGINS),
  },
  /** Q309: dedicated Google Form for vulnerability reports. Unset = no link is shown (never a placeholder link). */
  securityForm: httpsOnly(env.VITE_SECURITY_FORM_URL),
} as const;
