// Build flavour. SINGLE = the one-file HTML build (npm run build:single): assets are embedded as data URIs,
// routing uses the URL hash (works from file://), and the service worker / install prompt are not used.
export const SINGLE = import.meta.env.VITE_SINGLE === '1';

/** Resolves a public asset path; in the single-file build returns the embedded data URI. */
const overrides = new Map<string, string>();
/** Admin preview: show a not-yet-published upload (blob: URL) wherever its future public path is used. */
export function setAssetOverride(path: string, url: string | null) { if (url) overrides.set(path, url); else overrides.delete(path); }
export function asset(path: string): string {
  const o = overrides.get(path);
  if (o) return o;
  const map = (window as unknown as { __RASCO_ASSETS?: Record<string, string> }).__RASCO_ASSETS;
  return (SINGLE && map?.[path]) || path;
}
/** media width embedded in the single-file build */
export const SINGLE_MEDIA_WIDTH = 960;
