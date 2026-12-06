import { asset } from '../config/build';
import { useEffect, useRef } from 'react';
import { usePrefs } from '../app/prefs';
import { Link } from '../app/router';
import type { MessageKey } from '../i18n';
import { Icon, type IconName } from './Icons';

// Proposed (reversible) eight navigation items — order and grouping are not to be changed without approval.
export const NAV: Array<{ id: string; to: string; icon: IconName; label: MessageKey }> = [
  { id: 'home', to: '/', icon: 'home', label: 'nav.home' },
  { id: 'games', to: '/games', icon: 'games', label: 'nav.games' },
  { id: 'news', to: '/news', icon: 'news', label: 'nav.news' },
  { id: 'wiki', to: '/wiki', icon: 'wiki', label: 'nav.wiki' },
  { id: 'downloads', to: '/downloads', icon: 'downloads', label: 'nav.downloads' },
  { id: 'community', to: '/community', icon: 'community', label: 'nav.community' },
  { id: 'about', to: '/about', icon: 'about', label: 'nav.about' },
  { id: 'settings', to: '/settings', icon: 'settings', label: 'nav.settings' },
];

export function Sidebar({ current, drawerOpen, onClose }: { current: string; drawerOpen: boolean; onClose: () => void }) {
  const { t } = usePrefs();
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
        <img className="sidebar-logo" src={asset("/brand/rasco-dark-transparent.png")} alt="TEAM RASCO" width={1254} height={1254} decoding="async" />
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
    </nav>
  );
}
