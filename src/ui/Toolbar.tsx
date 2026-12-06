import { asset } from '../config/build';
import { usePrefs } from '../app/prefs';
import { useRouter, Link } from '../app/router';
import { playSound } from '../app/sound';
import { Icon } from './Icons';

export function Toolbar({ onToggleSidebar, sidebarOpen, drawerOpen }: { onToggleSidebar: () => void; sidebarOpen: boolean; drawerOpen: boolean }) {
  const { prefs, set, t } = usePrefs();
  const { path, navigate } = useRouter();
  const sfx = () => playSound('click', prefs.sound, prefs.volume);
  const toggleSound = () => {
    const next = !prefs.sound;
    set({ sound: next });
    playSound('toggle', next, prefs.volume); // first sound only after this explicit user gesture
  };
  return (
    <header className="toolbar" role="banner">
      <div className="toolbar-row" role="toolbar" aria-label={t('toolbar.label')}>
        <button type="button" className="tb-btn tb-sidebar" onClick={onToggleSidebar} aria-expanded={sidebarOpen || drawerOpen} aria-controls="sidebar"
          aria-label={sidebarOpen || drawerOpen ? t('toolbar.sidebarClose') : t('toolbar.sidebarOpen')} title={sidebarOpen || drawerOpen ? t('toolbar.sidebarClose') : t('toolbar.sidebarOpen')}>
          <Icon name="sidebar" className="only-desktop" /><Icon name="menu" className="only-mobile" />
        </button>
        <Link to="/" className="brand" aria-label={`${t('site.name')} — ${t('nav.home')}`}>
          <span className="brand-logo" aria-hidden="true"><img src={asset("/brand/rasco-primary-square.jpg")} alt="" width={1536} height={1536} decoding="async" /></span>
          <span className="brand-text"><span className="brand-name">RASCO Navigator</span><span className="brand-slogan">MAKE WORLDS. MOVE PEOPLE.</span></span>
        </Link>
        <div className="tb-nav">
          <button type="button" className="tb-btn big" onClick={() => { sfx(); window.history.back(); }} aria-label={t('toolbar.back')} title={t('toolbar.back')}>
            <Icon name="back" size={28} className="flip-rtl" /><span className="tb-label">{t('toolbar.back')}</span>
          </button>
          <button type="button" className="tb-btn big" onClick={() => { sfx(); window.history.forward(); }} aria-label={t('toolbar.forward')} title={t('toolbar.forward')}>
            <Icon name="forward" size={28} className="flip-rtl" /><span className="tb-label">{t('toolbar.forward')}</span>
          </button>
          <button type="button" className="tb-btn big hide-xs" onClick={() => { sfx(); window.location.reload(); }} aria-label={t('toolbar.reload')} title={t('toolbar.reload')}>
            <Icon name="reload" size={28} /><span className="tb-label">{t('toolbar.reload')}</span>
          </button>
          <button type="button" className="tb-btn big hide-xs" onClick={() => { sfx(); navigate('/'); }} aria-label={t('toolbar.home')} title={t('toolbar.home')}>
            <Icon name="home" size={28} /><span className="tb-label">{t('toolbar.home')}</span>
          </button>
        </div>
        <button type="button" className="tb-btn tb-sound" onClick={toggleSound} aria-pressed={prefs.sound}
          aria-label={prefs.sound ? t('toolbar.soundOn') : t('toolbar.soundOff')} title={prefs.sound ? t('toolbar.soundOn') : t('toolbar.soundOff')}>
          <Icon name={prefs.sound ? 'soundOn' : 'soundOff'} />
        </button>
      </div>
      <div className="addressbar">
        <span className="addr-label" id="addr-label"><Icon name="globe" size={16} /> {t('toolbar.address')}</span>
        <output className="addr-field" aria-labelledby="addr-label" dir="ltr">{path}</output>
      </div>
    </header>
  );
}
