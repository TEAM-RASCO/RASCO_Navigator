import { useEffect, useState } from 'react';
import { usePrefs } from '../app/prefs';
import { BUILD_VERSION } from '../config/version';
import { intlTag } from '../i18n';
import { Icon } from './Icons';
import { sfx } from '../app/sound';

/** Local digital clock (Q244). Milliseconds are display only, not a precision guarantee (Q241). */
export function Clock({ zone, ms, label }: { zone?: string; ms: boolean; label?: string }) {
  const { prefs } = usePrefs();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    if (ms) { let id = 0; const tick = () => { setNow(new Date()); id = requestAnimationFrame(tick); }; id = requestAnimationFrame(tick); return () => cancelAnimationFrame(id); }
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, [ms]);
  let text: string;
  try {
    text = new Intl.DateTimeFormat(intlTag(prefs.locale), { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23', timeZone: zone, ...(ms ? { fractionalSecondDigits: 3 } : {}) } as Intl.DateTimeFormatOptions).format(now);
  } catch { text = now.toISOString().slice(11, ms ? 23 : 19); }
  return <time className="clock" dateTime={now.toISOString()} aria-label={label} dir="ltr">{text}</time>;
}

/** Status bar (Q45/Q92/Q293): connection, version/build, clock, update state, mute. */
export function StatusBar() {
  const { t, prefs, set } = usePrefs();
  const [online, setOnline] = useState(() => navigator.onLine);
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);
  useEffect(() => {
    const on = () => { setOnline(navigator.onLine); void sfx(navigator.onLine ? 'S19' : 'S18'); };
    const upd = (e: Event) => { setWaiting((e as CustomEvent<ServiceWorker>).detail); void sfx('S07'); };
    window.addEventListener('online', on); window.addEventListener('offline', on);
    window.addEventListener('rasco:sw-update', upd);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', on); window.removeEventListener('rasco:sw-update', upd); };
  }, []);
  const lite = prefs.perf === 'lite';
  return (
    <footer className="statusbar">
      <span className={`status-dot ${online ? 'on' : 'off'}`} aria-hidden="true" />
      <span role="status">{online ? t('status.ready') : t('status.offline')}</span>
      {waiting && (
        <span className="status-update">
          {t('status.updateReady')}{' '}
          <button type="button" className="link-btn" onClick={() => { void sfx('S12'); waiting.postMessage({ type: 'SKIP_WAITING' }); }}>{t('status.updateApply')}</button>
        </span>
      )}
      <span className="status-spacer" />
      <span className="status-version" title={t('status.version')}><span className="sr-only">{t('status.version')} </span><span dir="ltr">{BUILD_VERSION}</span></span>
      <span className="status-clock"><Clock ms={prefs.clockMs} label={t('status.clock')} /></span>
      <button type="button" className="status-mute" aria-pressed={!prefs.sound || lite} disabled={lite}
        onClick={() => set({ sound: !prefs.sound })} title={prefs.sound && !lite ? t('status.mute') : t('status.unmute')} aria-label={prefs.sound && !lite ? t('status.mute') : t('status.unmute')}>
        <Icon name={prefs.sound && !lite ? 'soundOn' : 'soundOff'} size={16} />
      </button>
      <span className="status-copy">{t('footer.copyright')}</span>
    </footer>
  );
}
