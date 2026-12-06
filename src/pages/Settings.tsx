import { usePrefs, THEMES, type MotionPref, type StartupMode } from '../app/prefs';
import { playSound } from '../app/sound';
import { LOCALES, MESSAGES, type MessageKey } from '../i18n';
import { PageHeader, Panel } from '../ui/common';

export function SettingsPage() {
  const { t, prefs, set, reset } = usePrefs();
  return (
    <div className="page settings">
      <PageHeader title={t('settings.title')} lead={t('settings.saved')} />

      <Panel title={t('settings.theme')} id="s-theme">
        <fieldset className="choice-grid">
          <legend className="sr-only">{t('settings.theme')}</legend>
          {THEMES.map((th) => (
            <label key={th} className={`theme-choice${prefs.theme === th ? ' selected' : ''}`} data-theme-preview={th}>
              <input type="radio" name="theme" value={th} checked={prefs.theme === th} onChange={() => set({ theme: th })} />
              <span className="swatch" aria-hidden="true" />
              <span>{t(`theme.${th}` as MessageKey)}</span>
            </label>
          ))}
        </fieldset>
      </Panel>

      <Panel title={t('settings.language')} id="s-lang">
        <label className="field">
          <span>{t('settings.language')}</span>
          <select value={prefs.locale} onChange={(e) => set({ locale: e.target.value as typeof prefs.locale })}>
            {LOCALES.map((l) => <option key={l} value={l} lang={l}>{MESSAGES[l]['meta.langName']}</option>)}
          </select>
        </label>
        <p className="muted small">{t('settings.languageNote')}</p>
      </Panel>

      <Panel title={t('settings.sound')} id="s-sound">
        <label className="check"><input type="checkbox" checked={prefs.sound} onChange={(e) => { set({ sound: e.target.checked }); playSound('toggle', e.target.checked, prefs.volume); }} /> {t('settings.soundEnable')}</label>
        <label className="field">
          <span>{t('settings.soundVolume')}</span>
          <input type="range" min={0} max={1} step={0.1} value={prefs.volume} onChange={(e) => set({ volume: Number(e.target.value) })} disabled={!prefs.sound} />
        </label>
        <button type="button" className="btn" disabled={!prefs.sound} onClick={() => playSound('startup', prefs.sound, prefs.volume)}>{t('settings.soundTest')}</button>
      </Panel>

      <Panel title={t('settings.accessibility')} id="s-a11y">
        <fieldset className="radio-list">
          <legend>{t('settings.motion')}</legend>
          {(['system', 'reduce', 'full'] as MotionPref[]).map((m) => (
            <label key={m} className="check"><input type="radio" name="motion" checked={prefs.motion === m} onChange={() => set({ motion: m })} /> {t(m === 'system' ? 'settings.motionSystem' : m === 'reduce' ? 'settings.motionOn' : 'settings.motionOff')}</label>
          ))}
        </fieldset>
        <fieldset className="radio-list">
          <legend>{t('settings.fontSize')}</legend>
          <label className="check"><input type="radio" name="font" checked={!prefs.fontLarge} onChange={() => set({ fontLarge: false })} /> {t('settings.fontNormal')}</label>
          <label className="check"><input type="radio" name="font" checked={prefs.fontLarge} onChange={() => set({ fontLarge: true })} /> {t('settings.fontLarge')}</label>
        </fieldset>
      </Panel>

      <Panel title={t('settings.startup')} id="s-startup">
        <fieldset className="radio-list">
          <legend className="sr-only">{t('settings.startup')}</legend>
          {(['every', 'daily', 'never'] as StartupMode[]).map((m) => (
            <label key={m} className="check"><input type="radio" name="startup" checked={prefs.startup === m} onChange={() => set({ startup: m })} /> {t(m === 'every' ? 'settings.startupEvery' : m === 'daily' ? 'settings.startupDaily' : 'settings.startupNever')}</label>
          ))}
        </fieldset>
        <button type="button" className="btn" onClick={() => window.dispatchEvent(new Event('rasco:replay-startup'))}>{t('settings.startupReplay')}</button>
      </Panel>

      <p><button type="button" className="btn btn-danger" onClick={reset}>{t('settings.reset')}</button></p>
    </div>
  );
}
