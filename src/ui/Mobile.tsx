import { useEffect, useState } from 'react';
import { usePrefs, localStore } from '../app/prefs';
import { Link } from '../app/router';
import { BUILD_TIME } from '../config/version';
import { runBenchmark } from '../services/perf';
import { LanguagePicker } from '../pages/settings/LanguagePicker';
import { Icon, type IconName } from './Icons';
import type { MessageKey } from '../i18n';

// REV.06 mobile shell pieces: bottom navigation (Q200/Q201), edge-swipe drawer (Q204), offline banner (Q219),
// first-visit guidance with language choice (Q212/Q229) and the first-visit performance check (Q246/Q247).

const BOTTOM: { id: string; to: string; icon: IconName; label: MessageKey }[] = [
  { id: 'home', to: '/', icon: 'home', label: 'nav.home' },
  { id: 'games', to: '/games', icon: 'games', label: 'nav.games' },
  { id: 'news', to: '/news', icon: 'news', label: 'nav.news' },
  { id: 'search', to: '/search', icon: 'globe', label: 'nav.search' },
];

export function MobileNav({ current, onMenu, menuOpen }: { current: string; onMenu: () => void; menuOpen: boolean }) {
  const { t } = usePrefs();
  return (
    <nav className="mobile-nav" aria-label={t('nav.mobile')}>
      {BOTTOM.map((b) => (
        <Link key={b.id} to={b.to} className={`mnav-item${current === b.id ? ' active' : ''}`} aria-current={current === b.id ? 'page' : undefined}>
          <Icon name={b.icon} size={22} /><span>{t(b.label)}</span>
        </Link>
      ))}
      <button type="button" className="mnav-item" onClick={onMenu} aria-expanded={menuOpen}><Icon name="menu" size={22} /><span>{t('nav.menu')}</span></button>
    </nav>
  );
}

/** open the drawer with a swipe from the start edge, close it with a swipe back (touch only, phones/tablets) */
export function useSwipeDrawer(open: boolean, setOpen: (v: boolean) => void) {
  useEffect(() => {
    let x0 = -1, y0 = 0;
    const rtl = () => document.documentElement.dir === 'rtl';
    const start = (e: TouchEvent) => {
      if (!window.matchMedia('(max-width: 899px)').matches || e.touches.length !== 1) { x0 = -1; return; }
      const x = e.touches[0].clientX, edge = rtl() ? window.innerWidth - x : x;
      x0 = open || edge < 24 ? x : -1; y0 = e.touches[0].clientY;
    };
    const end = (e: TouchEvent) => {
      if (x0 < 0) return;
      const dx = (e.changedTouches[0].clientX - x0) * (rtl() ? -1 : 1), dy = Math.abs(e.changedTouches[0].clientY - y0);
      if (dy < 60) { if (!open && dx > 60) setOpen(true); else if (open && dx < -60) setOpen(false); }
      x0 = -1;
    };
    window.addEventListener('touchstart', start, { passive: true });
    window.addEventListener('touchend', end, { passive: true });
    return () => { window.removeEventListener('touchstart', start); window.removeEventListener('touchend', end); };
  }, [open, setOpen]);
}

/** Q219: normal UI stays usable offline; this says so and how old the shown public data is (it is part of the build) */
export function OfflineBanner() {
  const { t, prefs } = usePrefs();
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(navigator.onLine);
    window.addEventListener('online', on); window.addEventListener('offline', on);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', on); };
  }, []);
  if (online) return null;
  const when = BUILD_TIME ? new Date(BUILD_TIME).toLocaleString(prefs.locale) : '—';
  return <div className="offline-banner" role="status">{t('offline.banner')} {t('offline.dataAsOf')} <span dir="ltr">{when}</span></div>;
}

/** Q246/Q247: short benchmark on the first visit; a heavy result asks before switching to Lite. */
export function PerfAutoCheck() {
  const { t, prefs, set } = usePrefs();
  const [ask, setAsk] = useState(false);
  useEffect(() => {
    if (prefs.perf !== null) return;
    let alive = true;
    const id = window.setTimeout(() => {
      void runBenchmark().then((r) => { if (!alive) return; if (r.suggestion === 'lite') setAsk(true); else set({ perf: r.suggestion }); });
    }, 800);
    return () => { alive = false; window.clearTimeout(id); };
  }, [prefs.perf, set]);
  if (!ask) return null;
  return (
    <div className="toast" role="alertdialog" aria-labelledby="perf-ask">
      <p id="perf-ask">{t('perf.ask')}</p>
      <div className="row">
        <button type="button" className="btn btn-primary" onClick={() => { set({ perf: 'lite' }); setAsk(false); }}>{t('perf.askLite')}</button>
        <button type="button" className="btn" onClick={() => { set({ perf: 'standard' }); setAsk(false); }}>{t('perf.askKeep')}</button>
      </div>
    </div>
  );
}

export const FIRST_RUN_KEY = 'rasco.firstrun.done';

/** Q212/Q229: first visit — confirm the language (detected from the browser) and point to settings / install. */
export function FirstRun({ onDone }: { onDone: () => void }) {
  const { t } = usePrefs();
  const done = () => { try { localStore()?.setItem(FIRST_RUN_KEY, new Date().toISOString()); } catch { /* ignore */ } onDone(); };
  return (
    <div className="first-run" role="dialog" aria-labelledby="fr-title">
      <h2 id="fr-title">{t('first.title')}</h2>
      <p className="small">{t('first.lang')}</p>
      <LanguagePicker compact />
      <p className="small">{t('first.hint')}</p>
      <div className="row">
        <button type="button" className="btn btn-primary" onClick={done}>{t('first.ok')}</button>
        <Link to="/settings" className="btn" onClick={done}>{t('first.settings')}</Link>
      </div>
    </div>
  );
}
