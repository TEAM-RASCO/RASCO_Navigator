import { useEffect, useRef, useState } from 'react';
import { greetingKey } from './Startup';
import type React from 'react';
import { usePrefs } from '../app/prefs';
import { Link } from '../app/router';
import type { MessageKey } from '../i18n';
import { Icon, type IconName } from './Icons';

// Proposed (reversible) eight navigation items — order and grouping are not to be changed without approval.
export const NAV: Array<{ id: string; to: string; icon: IconName; label: MessageKey }> = [
  { id: 'home', to: '/', icon: 'home', label: 'nav.home' },
  { id: 'games', to: '/games', icon: 'games', label: 'nav.games' },
  { id: 'news', to: '/news', icon: 'news', label: 'nav.news' },
  { id: 'blogs', to: '/blog', icon: 'blog', label: 'nav.blog' },
  { id: 'wiki', to: '/wiki', icon: 'wiki', label: 'nav.wiki' },
  { id: 'downloads', to: '/downloads', icon: 'downloads', label: 'nav.downloads' },
  { id: 'community', to: '/community', icon: 'community', label: 'nav.community' },
  { id: 'about', to: '/about', icon: 'about', label: 'nav.about' },
  { id: 'settings', to: '/settings', icon: 'settings', label: 'nav.settings' },
];

/** Information center links added by the Master Spec (REV.04/05/07); the original eight items above are unchanged. */
export const NAV_INFO: Array<{ id: string; to: string; icon: IconName; label: MessageKey }> = [
  { id: 'search', to: '/search', icon: 'globe', label: 'nav.search' },
  { id: 'calendar', to: '/calendar', icon: 'games', label: 'nav.calendar' },
  { id: 'network', to: '/network', icon: 'globe', label: 'nav.network' },
  { id: 'authors', to: '/authors', icon: 'community', label: 'nav.authors' },
  { id: 'archive', to: '/archive', icon: 'wiki', label: 'nav.archive' },
  { id: 'updates', to: '/updates', icon: 'news', label: 'nav.updates' },
  { id: 'clock', to: '/clock', icon: 'globe', label: 'nav.clock' },
  { id: 'translations', to: '/translations', icon: 'globe', label: 'nav.translations' },
  { id: 'diagnostics', to: '/diagnostics', icon: 'settings', label: 'nav.diagnostics' },
];

export function Sidebar({ current, drawerOpen, onClose }: { current: string; drawerOpen: boolean; onClose: () => void }) {
  const { t, prefs, set } = usePrefs();
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!drawerOpen) return;
    ref.current?.querySelector<HTMLElement>('a')?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawerOpen, onClose]);
  return (
    <nav id="sidebar" ref={ref} className="sidebar" aria-label={t('nav.label')}>
      <div className="sidebar-head">
        <SidebarWelcome />
        <button type="button" className="tb-btn drawer-close only-mobile" onClick={onClose} aria-label={t('toolbar.sidebarClose')}><Icon name="close" /></button>
      </div>
      <ul className="nav-list">
        {NAV.map((n) => (
          <li key={n.id}>
            <Link to={n.to} className={`nav-item${current === n.id ? ' active' : ''}`} aria-current={current === n.id ? 'page' : undefined}>
              <Icon name={n.icon} size={26} />
              <span>{t(n.label)}</span>
            </Link>
          </li>
        ))}
      </ul>
      <div className="nav-sub">
        <p className="nav-sub-title">{t('nav.info')}</p>
        <ul className="nav-list">
          {NAV_INFO.map((n) => (
            <li key={n.id}><Link to={n.to} className={`nav-item${current === n.id ? ' active' : ''}`} aria-current={current === n.id ? 'page' : undefined}><Icon name={n.icon} size={20} /><span>{t(n.label)}</span></Link></li>
          ))}
        </ul>
      </div>
      <SidebarResize width={prefs.sidebarWidth} onChange={(w) => set({ sidebarWidth: w })} label={t('sidebar.resize')} />
    </nav>
  );
}

/** Width handle (REV.02 Q43): drag with mouse/touch/pen, or focus and use arrow keys / Home. Range 180–360 px. */
function SidebarResize({ width, onChange, label }: { width: number; onChange: (w: number) => void; label: string }) {
  const clamp = (w: number) => Math.max(180, Math.min(360, Math.round(w)));
  const rtl = () => document.documentElement.dir === 'rtl';
  const down = (e: React.PointerEvent<HTMLButtonElement>) => {
    const start = e.clientX, w0 = width, el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => onChange(clamp(w0 + (rtl() ? start - ev.clientX : ev.clientX - start)));
    const up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  };
  const key = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 40 : 10;
    const dir = rtl() ? -1 : 1;
    if (e.key === 'ArrowRight') { e.preventDefault(); onChange(clamp(width + step * dir)); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); onChange(clamp(width - step * dir)); }
    else if (e.key === 'Home') { e.preventDefault(); onChange(232); }
  };
  return <button type="button" className="sidebar-resize" role="slider" aria-label={label} aria-orientation="horizontal" aria-valuemin={180} aria-valuemax={360} aria-valuenow={width} onPointerDown={down} onKeyDown={key} />;
}

/** Sidebar head: local greeting, clock and slogan (the logo moved to the toolbar). Updates once a minute. */
function SidebarWelcome() {
  const { t, prefs } = usePrefs();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const id = window.setInterval(() => setNow(new Date()), 30_000); return () => window.clearInterval(id); }, []);
  const time = new Intl.DateTimeFormat(prefs.locale, { weekday: 'short', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(now);
  return (
    <div className="sidebar-welcome">
      <span className="sidebar-welcome-greet">{t(greetingKey(now.getHours()))}</span>
      <time className="sidebar-welcome-time" dateTime={now.toISOString()}>{time}</time>
      <span className="sidebar-welcome-slogan" lang="en">MAKE WORLDS. MOVE PEOPLE.</span>
    </div>
  );
}
