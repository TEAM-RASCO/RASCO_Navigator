// Supabase clients, created lazily and only when VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY are set.
// Two separate sessions:
//   * public  — anonymous identity for interest votes (kept in localStorage so a visitor keeps one vote per game)
//   * staff   — invitation-only staff sign-in for /admin (sessionStorage: ends when the tab closes; cleared on sign-out)
// Neither key is secret: access is enforced by Row Level Security and server-side functions.
import type { SupabaseClient } from '@supabase/supabase-js';
import { SITE } from '../config/site';

export const supabaseConfigured = !!(SITE.supabase.url && SITE.supabase.key);
export const functionsUrl = (name: string) => `${SITE.supabase.url}/functions/v1/${name}`;

let pub: Promise<SupabaseClient> | null = null;
let staff: Promise<SupabaseClient> | null = null;
const load = () => import('@supabase/supabase-js');

export function publicClient(): Promise<SupabaseClient> | null {
  if (!supabaseConfigured) return null;
  return (pub ??= load().then(({ createClient }) => createClient(SITE.supabase.url!, SITE.supabase.key!, {
    auth: { storageKey: 'rasco-public-auth', persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  })));
}

export const STAFF_STORAGE_KEY = 'rasco-staff-auth';
export function staffClient(): Promise<SupabaseClient> | null {
  if (!supabaseConfigured) return null;
  return (staff ??= load().then(({ createClient }) => createClient(SITE.supabase.url!, SITE.supabase.key!, {
    auth: { storageKey: STAFF_STORAGE_KEY, storage: window.sessionStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  })));
}

/** Sign out of the staff session and remove every staff-related value this browser keeps. */
export async function staffSignOut(): Promise<void> {
  const c = await staffClient();
  try { await c?.auth.signOut(); } catch { /* offline: still clear local state */ }
  for (const store of [window.sessionStorage, window.localStorage]) {
    for (const k of Object.keys(store)) if (k.startsWith(STAFF_STORAGE_KEY) || k.startsWith('rasco-staff-')) store.removeItem(k);
  }
}

export const isOffline = () => typeof navigator !== 'undefined' && navigator.onLine === false;
