// Safe, previewable diagnostics for support/feedback. Coarse values only; unknown stays unknown.
// Never collected: precise location, hardware/advertising IDs, cookies, tokens, clipboard, console logs, fingerprints,
// browsing history, full URL, query or hash.
import { version } from '../../package.json';
import { safeRoute, type Diagnostics } from '../../supabase/functions/_shared/support';

export function browserFamily(ua: string): string | undefined {
  // most specific first: Edge and Opera also contain "Chrome", Chrome also contains "Safari"
  const rules: [RegExp, string][] = [[/Edg\/(\d+)/, 'Edge'], [/OPR\/(\d+)/, 'Opera'], [/(?:Firefox|FxiOS)\/(\d+)/, 'Firefox'],
    [/(?:Chrome|CriOS)\/(\d+)/, 'Chrome'], [/Version\/(\d+).*Safari/, 'Safari']];
  for (const [re, name] of rules) { const m = re.exec(ua); if (m) return `${name} ${m[1]}`; }
  return undefined;
}
export function osFamily(ua: string): string | undefined {
  if (/iPhone|iPad|iPod/.test(ua)) return 'iOS';
  if (/Android/.test(ua)) return 'Android';
  if (/Windows/.test(ua)) return 'Windows';
  if (/Mac OS X|Macintosh/.test(ua)) return 'macOS';
  if (/CrOS/.test(ua)) return 'ChromeOS';
  if (/Linux/.test(ua)) return 'Linux';
  return undefined;
}
const bucket = (w: number, h: number) => `${Math.round(w / 10) * 10}x${Math.round(h / 10) * 10}`;

export function collectDiagnostics(route: string, now = new Date()): Diagnostics {
  const ua = navigator.userAgent;
  const d: Diagnostics = {
    appVersion: version,
    browser: browserFamily(ua),
    os: osFamily(ua),
    language: navigator.language || undefined,
    viewport: bucket(window.innerWidth, window.innerHeight),
    screen: window.screen ? bucket(window.screen.width, window.screen.height) : undefined,
    route: safeRoute(route) ?? undefined,
    timestampUtc: now.toISOString().slice(0, 16) + 'Z',
    online: navigator.onLine ? 'online' : 'offline',
    displayMode: window.matchMedia?.('(display-mode: standalone)').matches ? 'standalone' : 'browser',
  };
  for (const k of Object.keys(d) as (keyof Diagnostics)[]) if (d[k] === undefined) delete d[k];
  return d;
}
