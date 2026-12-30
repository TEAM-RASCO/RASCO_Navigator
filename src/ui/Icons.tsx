// Original RASCO Navigator icon set: glossy, early-2000s portal style, drawn for this site (no third-party icons,
// no emoji). Each icon is decorative (aria-hidden); the surrounding control carries the accessible name.
import type { ReactElement } from 'react';

export type IconName = 'home' | 'games' | 'news' | 'blog' | 'wiki' | 'downloads' | 'community' | 'about' | 'settings' | 'back' | 'forward' | 'reload' | 'sidebar' | 'menu' | 'soundOn' | 'soundOff' | 'close' | 'external' | 'globe' | 'window';

const G = ({ id, a, b }: { id: string; a: string; b: string }) => (
  <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stopColor={a} />
    <stop offset="1" stopColor={b} />
  </linearGradient>
);
const Gloss = () => <ellipse cx="12" cy="7" rx="8" ry="3.2" fill="#fff" opacity=".35" />;

const PATHS: Record<IconName, ReactElement> = {
  home: (
    <>
      <defs><G id="ih" a="#ffd36b" b="#e07b12" /><G id="ihr" a="#e94c3d" b="#a3201a" /></defs>
      <path d="M4 11.5 12 5l8 6.5V20a1 1 0 0 1-1 1h-4.5v-5h-5v5H5a1 1 0 0 1-1-1z" fill="url(#ih)" stroke="#8a4a08" strokeWidth=".8" />
      <path d="M2.5 12 12 4.2 21.5 12" fill="none" stroke="url(#ihr)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  games: (
    <>
      <defs><G id="ig" a="#8fd3ff" b="#2a6fd1" /></defs>
      <rect x="2.5" y="7.5" width="19" height="10" rx="5" fill="url(#ig)" stroke="#1b4c96" strokeWidth=".8" />
      <path d="M7 10.5v4M5 12.5h4" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="15.5" cy="11.3" r="1.2" fill="#ffd24a" /><circle cx="18" cy="13.6" r="1.2" fill="#ff6b5e" />
      <Gloss />
    </>
  ),
  blog: (
    <>
      <defs><G id="ibl" a="#ffffff" b="#e6ecf7" /></defs>
      <rect x="4" y="3.5" width="13" height="17" rx="1.5" fill="url(#ibl)" stroke="#5a6f8f" strokeWidth=".9" />
      <path d="M6.5 7.5h8M6.5 10h8M6.5 12.5h5" stroke="#2f5fb3" strokeWidth="1.1" />
      <path d="M13.5 18.5l1-3.2 5.6-5.6a1.3 1.3 0 0 1 1.9 1.9l-5.6 5.6z" fill="#ffd055" stroke="#7a5a00" strokeWidth=".9" />
      <path d="M13.5 18.5l2.2-1" stroke="#7a5a00" strokeWidth=".9" />
    </>
  ),
  news: (
    <>
      <defs><G id="in" a="#ffffff" b="#d9e3f2" /></defs>
      <rect x="3.5" y="4" width="15" height="16" rx="1.5" fill="url(#in)" stroke="#5a6f8f" strokeWidth=".9" />
      <path d="M18.5 8h2v10.5a1.5 1.5 0 0 1-3 0" fill="#cfd9ea" stroke="#5a6f8f" strokeWidth=".9" />
      <rect x="6" y="6.5" width="10" height="3" fill="#d23b2f" />
      <path d="M6 12h10M6 14.5h10M6 17h6" stroke="#5a6f8f" strokeWidth="1.1" />
    </>
  ),
  wiki: (
    <>
      <defs><G id="iw" a="#7fe0a8" b="#178a4d" /></defs>
      <path d="M12 6.5C9.5 5 6.5 4.6 3.5 5v13.5c3-.4 6 0 8.5 1.5 2.5-1.5 5.5-1.9 8.5-1.5V5c-3-.4-6 0-8.5 1.5z" fill="url(#iw)" stroke="#0f5e33" strokeWidth=".9" />
      <path d="M12 6.5V20" stroke="#0f5e33" strokeWidth="1" />
      <path d="M5.8 9h4M5.8 11.5h4M14.2 9h4M14.2 11.5h4" stroke="#eafff2" strokeWidth="1" />
    </>
  ),
  downloads: (
    <>
      <defs><G id="id" a="#9ff07a" b="#2f9a1c" /></defs>
      <circle cx="12" cy="12" r="9" fill="url(#id)" stroke="#1d6b10" strokeWidth=".9" />
      <path d="M12 6.8v7.4M8.6 11l3.4 3.4 3.4-3.4M8 17h8" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <Gloss />
    </>
  ),
  community: (
    <>
      <defs><G id="ic1" a="#ffb07a" b="#e25b1f" /><G id="ic2" a="#93c2ff" b="#2b62c9" /></defs>
      <circle cx="8.5" cy="8.5" r="3" fill="url(#ic1)" /><path d="M3 19c0-3.4 2.5-6 5.5-6s5.5 2.6 5.5 6z" fill="url(#ic1)" />
      <circle cx="16" cy="9.5" r="2.6" fill="url(#ic2)" /><path d="M11.5 19.5c.3-3 2.2-5.3 4.5-5.3s4.3 2.3 4.5 5.3z" fill="url(#ic2)" />
    </>
  ),
  about: (
    <>
      <defs><G id="ia" a="#7fc6ff" b="#1d5fbf" /></defs>
      <circle cx="12" cy="12" r="9" fill="url(#ia)" stroke="#133f80" strokeWidth=".9" />
      <circle cx="12" cy="8" r="1.4" fill="#fff" /><path d="M12 11v6" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" />
      <Gloss />
    </>
  ),
  settings: (
    <>
      <defs><G id="is" a="#e6ebf2" b="#8a97ab" /></defs>
      <path d="M10.3 3h3.4l.5 2.4 1.8.8 2-1.4 2.4 2.4-1.4 2 .8 1.8 2.4.5v3.4l-2.4.5-.8 1.8 1.4 2-2.4 2.4-2-1.4-1.8.8-.5 2.4h-3.4l-.5-2.4-1.8-.8-2 1.4-2.4-2.4 1.4-2-.8-1.8L2.8 13.7v-3.4l2.4-.5.8-1.8-1.4-2 2.4-2.4 2 1.4 1.8-.8z" fill="url(#is)" stroke="#4d5a6e" strokeWidth=".8" />
      <circle cx="12" cy="12" r="3" fill="#4d5a6e" /><circle cx="12" cy="12" r="1.5" fill="#e6ebf2" />
    </>
  ),
  back: (
    <>
      <defs><G id="ib" a="#8ee07c" b="#2c8f1d" /></defs>
      <circle cx="12" cy="12" r="9.5" fill="url(#ib)" stroke="#1c6611" strokeWidth=".9" />
      <path d="M13.5 7 8.5 12l5 5M9 12h7" stroke="#fff" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <Gloss />
    </>
  ),
  forward: (
    <>
      <defs><G id="if" a="#8ee07c" b="#2c8f1d" /></defs>
      <circle cx="12" cy="12" r="9.5" fill="url(#if)" stroke="#1c6611" strokeWidth=".9" />
      <path d="M10.5 7l5 5-5 5M15 12H8" stroke="#fff" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <Gloss />
    </>
  ),
  reload: (
    <>
      <defs><G id="ir" a="#8fd3ff" b="#2a6fd1" /></defs>
      <circle cx="12" cy="12" r="9.5" fill="url(#ir)" stroke="#1b4c96" strokeWidth=".9" />
      <path d="M16.5 9.5A5 5 0 1 0 17 13" stroke="#fff" strokeWidth="2" fill="none" strokeLinecap="round" />
      <path d="M17.6 5.8v4.2h-4.2" stroke="#fff" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  sidebar: (
    <>
      <rect x="3" y="4.5" width="18" height="15" rx="2" fill="#fff" stroke="currentColor" strokeWidth="1.4" />
      <rect x="3" y="4.5" width="7" height="15" rx="2" fill="currentColor" opacity=".55" />
    </>
  ),
  window: (
    <>
      <rect x="7" y="3.5" width="14" height="11" rx="1.6" fill="#fff" stroke="currentColor" strokeWidth="1.4" />
      <path d="M7 5.1c0-.9.7-1.6 1.6-1.6h10.8c.9 0 1.6.7 1.6 1.6V7H7z" fill="currentColor" opacity=".55" />
      <rect x="3" y="9.5" width="13" height="11" rx="1.6" fill="#fff" stroke="currentColor" strokeWidth="1.4" />
      <path d="M3 11.1c0-.9.7-1.6 1.6-1.6h9.8c.9 0 1.6.7 1.6 1.6V13H3z" fill="currentColor" opacity=".75" />
    </>
  ),
  menu: <path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />,
  soundOn: (
    <>
      <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor" />
      <path d="M15 9a4 4 0 0 1 0 6M17.5 6.5a7.5 7.5 0 0 1 0 11" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" />
    </>
  ),
  soundOff: (
    <>
      <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor" />
      <path d="M15.5 9.5l5 5M20.5 9.5l-5 5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </>
  ),
  close: <path d="M6 6l12 12M18 6 6 18" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />,
  external: <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />,
  globe: (
    <>
      <circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <path d="M3.5 12h17M12 3.5c2.6 2.6 2.6 14.4 0 17M12 3.5c-2.6 2.6-2.6 14.4 0 17" fill="none" stroke="currentColor" strokeWidth="1.4" />
    </>
  ),
};

export function Icon({ name, size = 24, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {PATHS[name]}
    </svg>
  );
}
