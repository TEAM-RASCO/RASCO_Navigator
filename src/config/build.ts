// Build flavour. SINGLE = the one-file HTML build (npm run build:single): assets are embedded as data URIs,
// routing uses the URL hash (works from file://), and the service worker / install prompt are not used.
export const SINGLE = import.meta.env.VITE_SINGLE === '1';
/** deploy base path ('/' at a domain root, '/RASCO_Navigator/' on a GitHub Pages project site); always ends with '/' */
export const BASE = SINGLE ? '/' : (import.meta.env.BASE_URL || '/');
/** prefix a site-absolute path ('/media/…') with the deploy base */
export const withBase = (p: string) => (p.startsWith('/') && !p.startsWith('//') ? BASE.replace(/\/$/, '') + p : p);

/** Resolves a public asset path; in the single-file build returns the embedded data URI. */
const overrides = new Map<string, string>();
/** Admin preview: show a not-yet-published upload (blob: URL) wherever its future public path is used. */
export function setAssetOverride(path: string, url: string | null) { if (url) overrides.set(path, url); else overrides.delete(path); }
export function asset(path: string): string {
  const o = overrides.get(path);
  if (o) return o;
  const map = (window as unknown as { __RASCO_ASSETS?: Record<string, string> }).__RASCO_ASSETS;
  return (SINGLE && map?.[path]) || withBase(path);
}
/** media width embedded in the single-file build */
export const SINGLE_MEDIA_WIDTH = 960;
