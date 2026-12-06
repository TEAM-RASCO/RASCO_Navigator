import { useEffect, useState } from 'react';
import { usePrefs } from '../app/prefs';

/** Compact status/footer: online state, service-worker update prompt, copyright. */
export function StatusBar() {
  const { t } = usePrefs();
  const [online, setOnline] = useState(() => navigator.onLine);
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);
  useEffect(() => {
    const on = () => setOnline(navigator.onLine);
    const upd = (e: Event) => setWaiting((e as CustomEvent<ServiceWorker>).detail);
    window.addEventListener('online', on); window.addEventListener('offline', on);
    window.addEventListener('rasco:sw-update', upd);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', on); window.removeEventListener('rasco:sw-update', upd); };
  }, []);
  return (
    <footer className="statusbar">
      <span className={`status-dot ${online ? 'on' : 'off'}`} aria-hidden="true" />
      <span role="status">{online ? t('status.ready') : t('status.offline')}</span>
      {waiting && (
        <span className="status-update">
          {t('status.updateReady')}{' '}
          <button type="button" className="link-btn" onClick={() => waiting.postMessage({ type: 'SKIP_WAITING' })}>{t('status.updateApply')}</button>
        </span>
      )}
      <span className="status-copy">{t('footer.copyright')} · MAKE WORLDS. MOVE PEOPLE.</span>
    </footer>
  );
}
