// Internal date-based version (REV.07 Q290). The product name stays "RASCO Navigator" — the version is never part of it.
export const BUILD_VERSION: string = typeof __BUILD_VERSION__ === 'string' ? __BUILD_VERSION__ : 'dev';
export const BUILD_TIME: string = typeof __BUILD_TIME__ === 'string' ? __BUILD_TIME__ : '';

export type ReleaseKind = 'major' | 'minor' | 'patch' | 'hotfix';
export const RELEASE_KINDS: ReleaseKind[] = ['major', 'minor', 'patch', 'hotfix'];
/** "2026.12.06+build.042" → { date: "2026.12.06", build: "build.042" } */
export function parseVersion(v: string): { date: string; build: string } | null {
  const m = /^(\d{4}\.\d{2}\.\d{2})\+([a-z0-9.]+)$/.exec(v);
  return m ? { date: m[1], build: m[2] } : null;
}
