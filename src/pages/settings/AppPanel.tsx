import { useEffect, useState } from 'react';
import { usePrefs } from '../../app/prefs';
import { SINGLE } from '../../config/build';
import { BUILD_VERSION } from '../../config/version';
import { Panel } from '../../ui/common';

// PWA (REV.06 Q211–Q216): install where the browser offers it, iOS/iPadOS instructions, and a manual update check.
// Updates are detected automatically and applied only after the user agrees (status bar "update ready").
interface BIPEvent extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }
// main.tsx keeps the browser's install event in window.__rascoInstall (shared with the Downloads page)
const w = () => window as unknown as { __rascoInstall?: BIPEvent };

export function AppPanel() {
  const { t } = usePrefs();
  const [canInstall, setCanInstall] = useState(() => !!w().__rascoInstall);
  const [msg, setMsg] = useState('');
  useEffect(() => {
    const on = () => setCanInstall(true);
    window.addEventListener('rasco:installable', on);
    return () => window.removeEventListener('rasco:installable', on);
  }, []);
  const standalone = window.matchMedia?.('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const check = async () => {
    if (SINGLE || !('serviceWorker' in navigator)) { setMsg(t('app.noSw')); return; }
    setMsg(t('app.checking'));
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      if (!reg) { setMsg(t('app.noSw')); return; }
      await reg.update();
      setMsg(reg.waiting || reg.installing ? t('status.updateReady') : t('app.latest'));
    } catch { setMsg(navigator.onLine ? t('app.checkFailed') : t('status.offline')); }
  };
  return (
    <Panel title={t('settings.app')} id="s-app">
      <p className="small">{t('app.version')}: <span dir="ltr">{BUILD_VERSION}</span> · {standalone ? t('app.standalone') : t('app.browser')}</p>
      {!standalone && !SINGLE && (canInstall
        ? <button type="button" className="btn" onClick={async () => { const ev = w().__rascoInstall; if (!ev) return; await ev.prompt(); const r = await ev.userChoice; w().__rascoInstall = undefined; setCanInstall(false); setMsg(r.outcome === 'accepted' ? t('app.installed') : ''); }}>{t('app.install')}</button>
        : <p className="muted small">{ios ? t('app.iosHint') : t('app.installUnavailable')}</p>)}
      <p><button type="button" className="btn" onClick={() => void check()}>{t('app.checkUpdate')}</button></p>
      {msg && <p role="status">{msg}</p>}
      <p className="muted small">{t('app.note')}</p>
    </Panel>
  );
}
