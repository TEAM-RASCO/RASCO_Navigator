import { useEffect, useState } from 'react';
import { usePrefs } from '../app/prefs';
import { SINGLE } from '../config/build';
import { gamesSorted } from '../content';
import { Notice, PageHeader, Panel } from '../ui/common';
import { Icon } from '../ui/Icons';
import { wikiZipHref } from './Wiki';

interface BeforeInstallPromptEvent extends Event { prompt(): Promise<void>; userChoice: Promise<{ outcome: string }> }

export function DownloadsPage() {
  const { t } = usePrefs();
  const [prompt, setPrompt] = useState<BeforeInstallPromptEvent | null>(() => (window as unknown as { __rascoInstall?: BeforeInstallPromptEvent }).__rascoInstall ?? null);
  const [installed, setInstalled] = useState(() => window.matchMedia?.('(display-mode: standalone)').matches ?? false);
  useEffect(() => {
    const on = (e: Event) => setPrompt(e as BeforeInstallPromptEvent);
    const done = () => { setInstalled(true); setPrompt(null); };
    window.addEventListener('rasco:installable', on);
    window.addEventListener('appinstalled', done);
    return () => { window.removeEventListener('rasco:installable', on); window.removeEventListener('appinstalled', done); };
  }, []);
  const downloadable = gamesSorted().filter((g) => g.status === 'released' && g.playUrl);
  return (
    <div className="page">
      <PageHeader title={t('downloads.title')} />
      <Panel title={t('downloads.games')} id="d-games">
        {downloadable.length === 0 ? <Notice tone="empty">{t('downloads.gamesNone')}</Notice> : (
          <ul>{downloadable.map((g) => <li key={g.id}><a href={g.playUrl!} rel="noopener noreferrer" target="_blank">{g.name}</a></li>)}</ul>
        )}
      </Panel>
      {!SINGLE && <Panel title={t('downloads.app')} id="d-app">
        <p>{t('downloads.appNote')}</p>
        {installed ? <Notice>{t('downloads.installed')}</Notice>
          : prompt ? <button type="button" className="btn btn-primary" onClick={() => { void prompt.prompt(); void prompt.userChoice.finally(() => setPrompt(null)); }}>{t('downloads.install')}</button>
          : <Notice>{t('downloads.installUnsupported')}</Notice>}
      </Panel>}
      <Panel title={t('downloads.wiki')} id="d-wiki">
        <p><a className="btn" href={wikiZipHref()} download="rasco-wiki-public.zip"><Icon name="downloads" size={20} /> {t('wiki.zip')}</a></p>
        <p className="muted small">{t('wiki.zipNote')}</p>
      </Panel>
    </div>
  );
}
