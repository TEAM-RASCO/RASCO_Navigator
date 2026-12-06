// Site configuration. Every external value is UNSET until verified and supplied (see .env.example).
// Nothing here may contain secrets: VITE_* values are bundled into the public site.

const clean = (v: unknown): string | null => {
  const s = typeof v === 'string' ? v.trim() : '';
  return s ? s : null;
};
const httpsOnly = (v: unknown): string | null => { const s = clean(v); return s && /^https:\/\/[^\s]+$/.test(s) ? s : null; };
const email = (v: unknown): string | null => { const s = clean(v); return s && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) ? s : null; };

const env = import.meta.env;

export const SITE = {
  name: 'RASCO Navigator',
  team: 'TEAM RASCO',
  slogan: 'MAKE WORLDS. MOVE PEOPLE.',
  /** intended production origin (registration/DNS not verified) — canonical tags are emitted only when set */
  origin: httpsOnly(env.VITE_SITE_ORIGIN),
  /** planned domain kept for documentation only; not used for links until verified */
  intendedDomain: 'rascoalmaz.online',
  contact: {
    discord: httpsOnly(env.VITE_DISCORD_URL),
    email: email(env.VITE_CONTACT_EMAIL),
    contactForm: httpsOnly(env.VITE_CONTACT_FORM_URL),
    feedbackForm: httpsOnly(env.VITE_FEEDBACK_FORM_URL),
  },
  votes: { apiBase: httpsOnly(env.VITE_VOTE_API_BASE) },
  /** admin mode: team repository "owner/name" and base branch that pull requests target (unset until the repo exists) */
  admin: { repo: clean(env.VITE_GITHUB_REPO), base: clean(env.VITE_GITHUB_BASE) ?? 'main' },
} as const;
