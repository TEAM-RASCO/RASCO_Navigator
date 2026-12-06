import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { detectLocale, isLocale, RTL_LOCALES, translate, type Locale, type MessageKey } from '../i18n';

export const THEMES = ['navigator-blue', 'emerald', 'professional', 'almaz-heritage'] as const;
export type Theme = (typeof THEMES)[number];
export type StartupMode = 'every' | 'daily' | 'never';
export type MotionPref = 'system' | 'reduce' | 'full';

export interface Prefs {
  theme: Theme;
  locale: Locale;
  sound: boolean;
  volume: number;
  motion: MotionPref;
  fontLarge: boolean;
  startup: StartupMode;
  sidebarOpen: boolean;
}

export const PREFS_KEY = 'rasco.prefs.v1';
export const LAST_STARTUP_KEY = 'rasco.startup.last';

export function defaultPrefs(langs?: readonly string[]): Prefs {
  return { theme: 'navigator-blue', locale: detectLocale(langs), sound: false, volume: 0.5, motion: 'system', fontLarge: false, startup: 'every', sidebarOpen: true };
}

/** Reads stored preferences, dropping anything invalid (old versions, hand edits). */
export function loadPrefs(storage: Pick<Storage, 'getItem'> | null, langs?: readonly string[]): Prefs {
  const d = defaultPrefs(langs);
  let raw: Record<string, unknown> = {};
  try { raw = JSON.parse(storage?.getItem(PREFS_KEY) ?? '{}') ?? {}; } catch { /* corrupted → defaults */ }
  return {
    theme: (THEMES as readonly string[]).includes(raw.theme as string) ? (raw.theme as Theme) : d.theme,
    locale: isLocale(raw.locale) ? raw.locale : d.locale,
    sound: typeof raw.sound === 'boolean' ? raw.sound : d.sound,
    volume: typeof raw.volume === 'number' && raw.volume >= 0 && raw.volume <= 1 ? raw.volume : d.volume,
    motion: raw.motion === 'reduce' || raw.motion === 'full' || raw.motion === 'system' ? raw.motion : d.motion,
    fontLarge: typeof raw.fontLarge === 'boolean' ? raw.fontLarge : d.fontLarge,
    startup: raw.startup === 'daily' || raw.startup === 'never' || raw.startup === 'every' ? raw.startup : d.startup,
    sidebarOpen: typeof raw.sidebarOpen === 'boolean' ? raw.sidebarOpen : d.sidebarOpen,
  };
}

/** Startup screen policy: 'every' = each new visit (browser session), 'daily' = first visit of the local day. */
export function shouldShowStartup(mode: StartupMode, session: Pick<Storage, 'getItem'> | null, local: Pick<Storage, 'getItem'> | null, now = new Date()): boolean {
  if (mode === 'never') return false;
  if (mode === 'every') return session?.getItem('rasco.startup.session') !== '1';
  const today = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
  return local?.getItem(LAST_STARTUP_KEY) !== today;
}
export function markStartupShown(session: Pick<Storage, 'setItem'> | null, local: Pick<Storage, 'setItem'> | null, now = new Date()) {
  try {
    session?.setItem('rasco.startup.session', '1');
    local?.setItem(LAST_STARTUP_KEY, `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`);
  } catch { /* storage unavailable (private mode) */ }
}

const safeStorage = (k: 'localStorage' | 'sessionStorage'): Storage | null => { try { return window[k]; } catch { return null; } };

interface Ctx { prefs: Prefs; set: (p: Partial<Prefs>) => void; reset: () => void; t: (k: MessageKey) => string; reducedMotion: boolean }
const PrefsContext = createContext<Ctx | null>(null);

export function PrefsProvider({ children }: { children: ReactNode }) {
  const [prefs, setPrefs] = useState<Prefs>(() => loadPrefs(safeStorage('localStorage'), navigator.languages));
  const [systemReduce, setSystemReduce] = useState(() => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);

  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!mq) return;
    const on = () => setSystemReduce(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);

  const reducedMotion = prefs.motion === 'reduce' || (prefs.motion === 'system' && systemReduce);

  useEffect(() => {
    const el = document.documentElement;
    el.dataset.theme = prefs.theme;
    el.lang = prefs.locale;
    el.dir = RTL_LOCALES.has(prefs.locale) ? 'rtl' : 'ltr';
    el.dataset.motion = reducedMotion ? 'reduce' : 'full';
    el.dataset.font = prefs.fontLarge ? 'large' : 'normal';
    try { safeStorage('localStorage')?.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch { /* ignore */ }
  }, [prefs, reducedMotion]);

  const set = useCallback((p: Partial<Prefs>) => setPrefs((old) => ({ ...old, ...p })), []);
  const reset = useCallback(() => setPrefs(defaultPrefs(navigator.languages)), []);
  const t = useCallback((k: MessageKey) => translate(prefs.locale, k), [prefs.locale]);
  const value = useMemo(() => ({ prefs, set, reset, t, reducedMotion }), [prefs, set, reset, t, reducedMotion]);
  return <PrefsContext.Provider value={value}>{children}</PrefsContext.Provider>;
}

export function usePrefs(): Ctx {
  const c = useContext(PrefsContext);
  if (!c) throw new Error('usePrefs outside PrefsProvider');
  return c;
}

export const sessionStore = () => safeStorage('sessionStorage');
export const localStore = () => safeStorage('localStorage');
