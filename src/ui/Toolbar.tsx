import { asset } from '../config/build';
import { usePrefs } from '../app/prefs';
import { useEffect, useState, type FormEvent } from 'react';
import { useRouter, Link } from '../app/router';
import { playSound } from '../app/sound';
import { Icon } from './Icons';
import { useWindows } from './Windows';

export function Toolbar({ onToggleSidebar, sidebarOpen, drawerOpen, onExit }: { onToggleSidebar: () => void; sidebarOpen: boolean; drawerOpen: boolean; onExit: () => void }) {
  const { prefs, set, t } = usePrefs();
  const { path, navigate } = useRouter();
  const windows = useWindows();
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
          <img className="brand-logo" src={asset('/icons/rasco-logo-light.png')} alt="" width={1148} height={477} decoding="async" />
        </Link>
        <div className="tb-nav">
          <button type="button" data-hover-sound className="tb-btn big" onClick={() => { sfx(); window.history.back(); }} aria-label={t('toolbar.back')} title={t('toolbar.back')}>
            <Icon name="back" size={28} className="flip-rtl" /><span className="tb-label">{t('toolbar.back')}</span>
          </button>
          <button type="button" data-hover-sound className="tb-btn big" onClick={() => { sfx(); window.history.forward(); }} aria-label={t('toolbar.forward')} title={t('toolbar.forward')}>
            <Icon name="forward" size={28} className="flip-rtl" /><span className="tb-label">{t('toolbar.forward')}</span>
          </button>
          <button type="button" data-hover-sound className="tb-btn big hide-xs" onClick={() => { sfx(); window.location.reload(); }} aria-label={t('toolbar.reload')} title={t('toolbar.reload')}>
            <Icon name="reload" size={28} /><span className="tb-label">{t('toolbar.reload')}</span>
          </button>
          <button type="button" data-hover-sound className="tb-btn big hide-xs" onClick={() => { sfx(); navigate('/'); }} aria-label={t('toolbar.home')} title={t('toolbar.home')}>
            <Icon name="home" size={28} /><span className="tb-label">{t('toolbar.home')}</span>
          </button>
        </div>
        {windows.available && <button type="button" className="tb-btn hide-xs tb-window" onClick={() => { sfx(); windows.open(path); }} aria-label={t('win.open')} title={t('win.openHint')}>
          <Icon name="window" size={20} />
        </button>}
        <button type="button" className="tb-btn hide-xs" onClick={() => { sfx(); set({ toolbar: prefs.toolbar === 'fixed' ? 'collapsed' : 'fixed' }); }}
          aria-pressed={prefs.toolbar === 'collapsed'} aria-label={prefs.toolbar === 'fixed' ? t('toolbar.collapse') : t('toolbar.expand')} title={prefs.toolbar === 'fixed' ? t('toolbar.collapse') : t('toolbar.expand')}>
          <Icon name="sidebar" size={20} />
        </button>
        <button type="button" className="tb-btn hide-xs" onClick={onExit} aria-label={t('toolbar.exit')} title={t('toolbar.exit')}>
          <Icon name="close" size={20} />
        </button>
        <button type="button" className="tb-btn tb-sound" onClick={toggleSound} aria-pressed={prefs.sound}
          aria-label={prefs.sound ? t('toolbar.soundOn') : t('toolbar.soundOff')} title={prefs.sound ? t('toolbar.soundOn') : t('toolbar.soundOff')}>
          <Icon name={prefs.sound ? 'soundOn' : 'soundOff'} />
        </button>
      </div>
      <AddressBar path={path} navigate={navigate} />
    </header>
  );
}

/**
 * In-site address bar (REV.02 Q44): accepts a site path ("/games") or keywords (→ site search). External URLs are
 * refused, so the bar can never pretend to show or open another site.
 */
export function resolveAddress(input: string): { kind: 'path'; to: string } | { kind: 'search'; q: string } | { kind: 'external' } | { kind: 'empty' } {
  const v = input.trim();
  if (!v) return { kind: 'empty' };
  if (/^[a-z][a-z0-9+.-]*:/i.test(v) || v.startsWith('//') || /^(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)+(\/|$)/i.test(v)) return { kind: 'external' };
  if (v.startsWith('/')) return { kind: 'path', to: v.replace(/\s+/g, '') };
  return { kind: 'search', q: v.slice(0, 120) };
}

function AddressBar({ path, navigate }: { path: string; navigate: (to: string) => void }) {
  const { t } = usePrefs();
  const [value, setValue] = useState(path);
  const [msg, setMsg] = useState('');
  useEffect(() => { setValue(path); setMsg(''); }, [path]);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const r = resolveAddress(value);
    if (r.kind === 'external') { setMsg(t('toolbar.addrExternal')); return; }
    if (r.kind === 'path') navigate(r.to);
    else if (r.kind === 'search') navigate(`/search?q=${encodeURIComponent(r.q)}`);
  };
  return (
    <div className="addressbar">
      <label className="addr-label" htmlFor="addr-input"><Icon name="globe" size={16} /> {t('toolbar.address')}</label>
      <form className="addr-form" onSubmit={submit} role="search">
        <input id="addr-input" className="addr-input" dir="ltr" value={value} onChange={(e) => { setValue(e.target.value); setMsg(''); }}
          placeholder={t('toolbar.addrPlaceholder')} autoComplete="off" spellCheck={false} aria-describedby={msg ? 'addr-msg' : undefined} />
        <button type="submit" className="addr-go">{t('toolbar.addrGo')}</button>
      </form>
      {msg && <span id="addr-msg" className="addr-msg" role="alert">{msg}</span>}
    </div>
  );
}
