// RASCO Navigator UI — base icon manifest (REV.02 Q52/Q53, 02_VISUAL §96アイコン内訳).
// 96 base icon ids x 5 themes = 480 independent assets. Each theme must get its OWN 3D-rendered asset (Q22/Q311);
// no theme may reuse another theme's picture. Work-specific icons (Q56) are a separate list.
//
// HONEST STATUS (2026-12-06): no 3D-rendered asset has been produced yet. `assets[theme]` stays null until a real file
// exists under public/icons/ui/<theme>/<id>.webp; until then the UI draws the original line-art SVG named in
// `fallback` (src/ui/Icons.tsx) tinted by the theme material. tests/unit/visual.test.ts checks counts and that no
// asset path is declared without the file.
import type { Theme } from '../app/prefs';
import type { IconName } from './Icons';

export type IconCategory = 'nav' | 'game' | 'media' | 'settings' | 'news' | 'network' | 'admin' | 'state';
export const ICON_CATEGORY_COUNTS: Record<IconCategory, number> = { nav: 12, game: 12, media: 12, settings: 16, news: 12, network: 8, admin: 16, state: 8 };

const ids: Record<IconCategory, string[]> = {
  nav: ['home', 'back', 'forward', 'reload', 'menu', 'sidebar', 'search', 'address', 'favorites', 'history', 'up', 'exit'],
  game: ['games', 'play', 'launch', 'calendar', 'countdown', 'progress', 'roadmap', 'map', 'requirements', 'patch-notes', 'archive-game', 'teaser'],
  media: ['player', 'pause', 'stop', 'next', 'previous', 'volume', 'mute', 'speed', 'fullscreen', 'gallery', 'soundtrack', 'download-media'],
  settings: ['settings', 'theme', 'language', 'sound', 'display', 'motion', 'cursor', 'performance', 'clock', 'timezone', 'accessibility', 'storage', 'layout', 'import', 'export', 'reset'],
  news: ['news', 'article', 'wiki', 'author', 'category', 'tag', 'rss', 'share', 'pin', 'top-story', 'document', 'attachment'],
  network: ['globe', 'online', 'offline', 'server', 'latency', 'players', 'incident', 'community'],
  admin: ['admin', 'login', 'logout', 'account', 'role', 'permission', 'draft', 'edit', 'preview', 'submit', 'approve', 'reject', 'schedule', 'publish', 'audit', 'restore'],
  state: ['info', 'success', 'warning', 'error', 'loading', 'update', 'new', 'locked'],
};

const fallbackOf: Partial<Record<string, IconName>> = {
  home: 'home', back: 'back', forward: 'forward', reload: 'reload', menu: 'menu', sidebar: 'sidebar', games: 'games', news: 'news',
  wiki: 'wiki', 'download-media': 'downloads', community: 'community', settings: 'settings', sound: 'soundOn', mute: 'soundOff',
  globe: 'globe', exit: 'close', share: 'external', about: 'about',
};

export interface IconEntry { id: string; category: IconCategory; fallback: IconName; assets: Record<Theme, string | null> }

const none = (): Record<Theme, string | null> => ({ 'navigator-blue': null, emerald: null, professional: null, 'almaz-heritage': null, 'argent-crimson': null });

export const ICON_MANIFEST: IconEntry[] = (Object.keys(ids) as IconCategory[]).flatMap((category) =>
  ids[category].map((id) => ({ id, category, fallback: fallbackOf[id] ?? 'about', assets: none() })));

/** Work-specific 3D icons (Q56, confirmed B). Assets not produced yet. */
export const WORK_ICONS: { gameId: string; assets: Record<Theme, string | null> }[] = [
  { gameId: 'almaz-online', assets: none() },
  { gameId: 'mode-city-wars', assets: none() },
  { gameId: 'mode-city-rp', assets: none() },
];

export function iconProgress() {
  const total = ICON_MANIFEST.length * 5;
  const done = ICON_MANIFEST.reduce((n, e) => n + Object.values(e.assets).filter(Boolean).length, 0);
  return { total, done };
}
