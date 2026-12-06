import { useState } from 'react';
import { usePrefs, THEMES, type Theme } from '../../app/prefs';
import { previewSound, SOUND_IDS, playSound } from '../../app/sound';
import manifest from '../../app/soundManifest.json';
import type { MessageKey } from '../../i18n';
import { Panel } from '../../ui/common';

const nameOf = (id: string) => manifest.sounds.find((s) => s.id === id)?.name ?? id;

/** Sound settings (Q75/Q90/Q92/Q95): master + effects + media volume, preview of all 100 sources. */
export function SoundPanel() {
  const { t, prefs, set } = usePrefs();
  const [theme, setTheme] = useState<Theme>(prefs.theme);
  const lite = prefs.perf === 'lite';
  return (
    <Panel title={t('settings.sound')} id="s-sound">
      {lite && <p className="notice notice-warn" role="note">{t('settings.soundLite')}</p>}
      <label className="check"><input type="checkbox" checked={prefs.sound} disabled={lite} onChange={(e) => { set({ sound: e.target.checked }); playSound('toggle', e.target.checked); }} /> {t('settings.soundEnable')}</label>
      <div className="vol-grid">
        <label className="field"><span>{t('settings.masterVolume')} ({Math.round(prefs.volume * 100)}%)</span>
          <input type="range" min={0} max={1} step={0.05} value={prefs.volume} onChange={(e) => set({ volume: Number(e.target.value) })} /></label>
        <label className="field"><span>{t('settings.sfxVolume')} ({Math.round(prefs.sfxVolume * 100)}%)</span>
          <input type="range" min={0} max={1} step={0.05} value={prefs.sfxVolume} onChange={(e) => set({ sfxVolume: Number(e.target.value) })} /></label>
        <label className="field"><span>{t('settings.mediaVolume')} ({Math.round(prefs.mediaVolume * 100)}%)</span>
          <input type="range" min={0} max={1} step={0.05} value={prefs.mediaVolume} onChange={(e) => set({ mediaVolume: Number(e.target.value) })} /></label>
      </div>
      <details className="sound-preview">
        <summary>{t('settings.soundPreview')}</summary>
        <p className="muted small">{t('settings.soundPreviewNote')}</p>
        <label className="field"><span>{t('settings.theme')}</span>
          <select value={theme} onChange={(e) => setTheme(e.target.value as Theme)}>
            {THEMES.map((th) => <option key={th} value={th}>{t(`theme.${th}` as MessageKey)}</option>)}
          </select></label>
        <ul className="sound-grid">
          {SOUND_IDS.map((id) => (
            <li key={id}><button type="button" className="btn-mini" disabled={lite} onClick={() => void previewSound(theme, id)}>▶ <span dir="ltr">{id}</span> {nameOf(id)}</button></li>
          ))}
        </ul>
        <p className="muted small">{t('settings.soundRights')}</p>
      </details>
    </Panel>
  );
}
