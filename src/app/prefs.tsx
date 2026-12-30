import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { configureSound } from './sound';
import { detectLocale, isLocale, RTL_LOCALES, translate, type Locale, type MessageKey } from '../i18n';
import { loadUiTexts } from '../services/uiTexts';
import { EMBEDDED } from './embed';

// REV.01–03: five themes. Stored ids are kept for compatibility (emerald = Navigator Emerald, professional = RASCO
// Professional, almaz-heritage = ALMAZ Edition); argent-crimson is the fifth theme (Q29/Q32/Q97).
export const THEMES = ['navigator-blue', 'emerald', 'professional', 'almaz-heritage', 'argent-crimson'] as const;
export type Theme = (typeof THEMES)[number];
/** The startup screen cannot be turned off (owner decision 2026-12-20); a stored 'never' is read as 'daily'. */
export type StartupMode = 'every' | 'daily';
export type MotionPref = 'system' | 'reduce' | 'full';
/** REV.06 Q245: Lite (static, silent, standard cursor) / Standard / Ultra */
export const PERF_MODES = ['lite', 'standard', 'ultra'] as const;
export type PerfMode = (typeof PERF_MODES)[number];
export type ToolbarMode = 'fixed' | 'collapsed';

export interface Prefs {
  theme: Theme;
  locale: Locale;
  sound: boolean;
  volume: number;
  motion: MotionPref;
  fontLarge: boolean;
  startup: StartupMode;
  sidebarOpen: boolean;
  /** Q245–247; null = not decided yet (a short benchmark proposes one on first visit) */
  perf: PerfMode | null;
  /** Q90: master (volume) + effects + media (BGM channel re-read as media, 08 §7) */
  sfxVolume: number;
  mediaVolume: number;
  /** Q39 site-only custom cursor with left/right glow (off in Lite) */
  cursor: boolean;
  /** Q38 theme background animation */
  bgAnim: boolean;
  /** Q42 toolbar fixed or collapsed */
  toolbar: ToolbarMode;
  /** Q43 sidebar width (px) */
  sidebarWidth: number;
  /** Q240 additional clocks (IANA zone ids) and Q241 millisecond display */
  clocks: string[];
  clockMs: boolean;
  /** Q250 data saver: images/videos load only on request */
  dataSaver: boolean;
  /** Q206 optional vibration on supported devices */
  haptics: boolean;
  /** Q209 use the desktop layout on a phone */
  forceDesktop: boolean;
  /** Q21 official background (0 = theme default, 1–3 = official variants; no user uploads) */
  background: 0 | 1 | 2 | 3;
}

export const PREFS_KEY = 'rasco.prefs.v1';
export const LAST_STARTUP_KEY = 'rasco.startup.last';

export function defaultPrefs(langs?: readonly string[]): Prefs {
  return {
    theme: 'navigator-blue', locale: detectLocale(langs), sound: false, volume: 0.5, motion: 'system', fontLarge: false, startup: 'every', sidebarOpen: true,
    perf: null, sfxVolume: 0.8, mediaVolume: 0.8, cursor: true, bgAnim: true, toolbar: 'fixed', sidebarWidth: 232, clocks: [], clockMs: false,
    dataSaver: false, haptics: false, forceDesktop: false, background: 0,
  };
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
    startup: raw.startup === 'daily' || raw.startup === 'never' ? 'daily' : raw.startup === 'every' ? 'every' : d.startup,
    sidebarOpen: typeof raw.sidebarOpen === 'boolean' ? raw.sidebarOpen : d.sidebarOpen,
    perf: (PERF_MODES as readonly string[]).includes(raw.perf as string) ? (raw.perf as PerfMode) : d.perf,
    sfxVolume: unit(raw.sfxVolume, d.sfxVolume),
    mediaVolume: unit(raw.mediaVolume, d.mediaVolume),
    cursor: bool(raw.cursor, d.cursor),
    bgAnim: bool(raw.bgAnim, d.bgAnim),
    toolbar: raw.toolbar === 'collapsed' || raw.toolbar === 'fixed' ? raw.toolbar : d.toolbar,
    sidebarWidth: typeof raw.sidebarWidth === 'number' && raw.sidebarWidth >= 180 && raw.sidebarWidth <= 360 ? Math.round(raw.sidebarWidth) : d.sidebarWidth,
    clocks: Array.isArray(raw.clocks) ? (raw.clocks as unknown[]).filter((z): z is string => typeof z === 'string' && /^[A-Za-z_]+(\/[A-Za-z0-9_+-]+){0,2}$|^UTC$/.test(z)).slice(0, 12) : d.clocks,
    clockMs: bool(raw.clockMs, d.clockMs),
    dataSaver: bool(raw.dataSaver, d.dataSaver),
    haptics: bool(raw.haptics, d.haptics),
    forceDesktop: bool(raw.forceDesktop, d.forceDesktop),
    background: raw.background === 1 || raw.background === 2 || raw.background === 3 || raw.background === 0 ? raw.background : d.background,
  };
}
const bool = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d);
const unit = (v: unknown, d: number) => (typeof v === 'number' && v >= 0 && v <= 1 ? v : d);

/** Q256 settings export: a plain JSON document (no secrets are ever part of the preferences). */
export function exportPrefs(p: Prefs): string {
  return JSON.stringify({ format: 'rasco-navigator-settings', version: 1, exportedAt: new Date().toISOString(), prefs: p }, null, 2);
}
/** Q256 settings import: validated through loadPrefs, unknown or invalid values are dropped. */
export function importPrefs(text: string, langs?: readonly string[]): Prefs | null {
  try {
    const doc = JSON.parse(text) as { format?: string; prefs?: unknown };
    if (doc?.format !== 'rasco-navigator-settings' || typeof doc.prefs !== 'object' || !doc.prefs) return null;
    return loadPrefs({ getItem: () => JSON.stringify(doc.prefs) }, langs);
  } catch { return null; }
}

/** Q259 settings categories for per-category reset (and the control panel sections, Q258) */
export const PREF_CATEGORIES = {
  appearance: ['theme', 'cursor', 'bgAnim', 'toolbar', 'sidebarWidth', 'sidebarOpen', 'background'],
  sound: ['sound', 'volume', 'sfxVolume', 'mediaVolume', 'haptics'],
  language: ['locale', 'clocks', 'clockMs'],
  accessibility: ['motion', 'fontLarge'],
  performance: ['perf', 'dataSaver', 'forceDesktop'],
  startup: ['startup'],
} as const satisfies Record<string, readonly (keyof Prefs)[]>;
export type PrefCategory = keyof typeof PREF_CATEGORIES;

export function resetCategory(p: Prefs, cat: PrefCategory, langs?: readonly string[]): Prefs {
  const d = defaultPrefs(langs) as unknown as Record<string, unknown>;
  const out = { ...p } as unknown as Record<string, unknown>;
  for (const k of PREF_CATEGORIES[cat]) out[k] = d[k];
  return out as unknown as Prefs;
}

/** Q257: one saved preset slot on this device */
export const PRESET_KEY = 'rasco.prefs.preset';

/** Startup screen policy: 'every' = each new visit (browser session), 'daily' = first visit of the local day. */
export function shouldShowStartup(mode: StartupMode, session: Pick<Storage, 'getItem'> | null, local: Pick<Storage, 'getItem'> | null, now = new Date()): boolean {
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

  const lite = prefs.perf === 'lite';
  const reducedMotion = lite || prefs.motion === 'reduce' || (prefs.motion === 'system' && systemReduce);

  useEffect(() => {
    const el = document.documentElement;
    el.dataset.theme = prefs.theme;
    el.lang = prefs.locale;
    el.dir = RTL_LOCALES.has(prefs.locale) ? 'rtl' : 'ltr';
    el.dataset.motion = reducedMotion ? 'reduce' : 'full';
    el.dataset.font = prefs.fontLarge ? 'large' : 'normal';
    el.dataset.perf = prefs.perf ?? 'standard';
    el.dataset.bganim = prefs.bgAnim && !reducedMotion ? 'on' : 'off';
    el.dataset.toolbar = prefs.toolbar;
    el.dataset.layout = prefs.forceDesktop ? 'desktop' : 'auto';
    // Q209: desktop layout on a phone = a desktop-width viewport (the browser zooms out); off restores device width
    const vp = document.querySelector('meta[name="viewport"]');
    if (vp) vp.setAttribute('content', prefs.forceDesktop && window.screen.width < 900 ? 'width=1200' : 'width=device-width, initial-scale=1, viewport-fit=cover');
    el.dataset.bg = String(prefs.background);
    el.style.setProperty('--sidebar-w', `${prefs.sidebarWidth}px`);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', getComputedStyle(el).getPropertyValue('--theme-color').trim() || '#1d4f9c');
    try { safeStorage('localStorage')?.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch { /* ignore */ }
    configureSound({ enabled: prefs.sound, master: prefs.volume, sfx: prefs.sfxVolume, theme: prefs.theme, lite });
  }, [prefs, reducedMotion, lite]);

  const set = useCallback((p: Partial<Prefs>) => setPrefs((old) => ({ ...old, ...p })), []);
  const reset = useCallback(() => setPrefs(defaultPrefs(navigator.languages)), []);
  // texts corrected in the staff screen; `texts` changes when newer ones arrive
  const [texts, setTexts] = useState(0);
  useEffect(() => loadUiTexts(() => setTexts((n) => n + 1)), []);
  // a page shown in an in-site window follows the settings of the main screen
  useEffect(() => {
    if (!EMBEDDED) return;
    const on = (e: StorageEvent) => { if (e.key === PREFS_KEY && e.newValue) setPrefs(loadPrefs(safeStorage('localStorage'), navigator.languages)); };
    window.addEventListener('storage', on);
    return () => window.removeEventListener('storage', on);
  }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const t = useCallback((k: MessageKey) => translate(prefs.locale, k), [prefs.locale, texts]);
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
