import { useRef, useState } from 'react';
import { usePrefs, THEMES, PERF_MODES, PRESET_KEY, exportPrefs, importPrefs, resetCategory, localStore, type MotionPref, type PrefCategory, type StartupMode } from '../app/prefs';
import { Link } from '../app/router';
import { SoundPanel } from './settings/SoundPanel';
import { LanguagePicker } from './settings/LanguagePicker';
import { AppPanel } from './settings/AppPanel';
import { lastBenchmark, runBenchmark, type BenchResult } from '../services/perf';
import { resetAllLayouts } from '../ui/layout';
import type { MessageKey } from '../i18n';
import { PageHeader, Panel } from '../ui/common';

// RASCO Control Panel (REV.06 Q255–Q261): settings are saved on this device and applied immediately, except
// importing a settings file and applying the preset, which ask first (Q260). Settings survive site updates (Q261):
// the stored document is validated field by field, so new versions keep every value they still understand.
const SECTIONS: { id: string; label: MessageKey }[] = [
  { id: 's-theme', label: 'settings.theme' }, { id: 's-lang', label: 'settings.language' }, { id: 's-sound', label: 'settings.sound' },
  { id: 's-a11y', label: 'settings.accessibility' }, { id: 's-perf', label: 'settings.perf' }, { id: 's-startup', label: 'settings.startup' },
  { id: 's-app', label: 'settings.app' }, { id: 's-data', label: 'settings.data' },
];

function CatReset({ cat }: { cat: PrefCategory }) {
  const { t, prefs, set } = usePrefs();
  return <p className="cat-reset"><button type="button" className="btn-mini" onClick={() => { if (window.confirm(t('settings.resetCategoryConfirm'))) set(resetCategory(prefs, cat, navigator.languages)); }}>{t('settings.resetCategory')}</button></p>;
}

function PerfPanel() {
  const { t, prefs, set } = usePrefs();
  const [bench, setBench] = useState<BenchResult | null>(() => lastBenchmark());
  const [busy, setBusy] = useState(false);
  return (
    <Panel title={t('settings.perf')} id="s-perf">
      <fieldset className="radio-list">
        <legend className="sr-only">{t('settings.perf')}</legend>
        {PERF_MODES.map((m) => (
          <label key={m} className="check perf-choice"><input type="radio" name="perf" checked={(prefs.perf ?? 'standard') === m} onChange={() => set({ perf: m })} />
            <span><strong>{t(`perf.${m}` as MessageKey)}</strong> <span className="muted small">— {t(`perf.${m}.desc` as MessageKey)}</span></span></label>
        ))}
      </fieldset>
      <p className="small">
        <button type="button" className="btn" disabled={busy} onClick={async () => { setBusy(true); const r = await runBenchmark(); setBench(r); setBusy(false); }}>{busy ? t('perf.measuring') : t('perf.rerun')}</button>{' '}
        {bench && <span className="muted" dir="ltr">{t('perf.result')}: {bench.fps} fps / {bench.hz} Hz · {t('perf.suggested')}: {t(`perf.${bench.suggestion}` as MessageKey)}</span>}
      </p>
      <p className="muted small">{t('perf.note')}</p>
      <label className="check"><input type="checkbox" checked={prefs.dataSaver} onChange={(e) => set({ dataSaver: e.target.checked })} /> {t('settings.dataSaver')}</label>
      <p className="muted small">{t('settings.dataSaverNote')}</p>
      <label className="check"><input type="checkbox" checked={prefs.forceDesktop} onChange={(e) => set({ forceDesktop: e.target.checked })} /> {t('settings.forceDesktop')}</label>
      <p className="small"><Link to="/diagnostics">{t('nav.diagnostics')} →</Link></p>
      <CatReset cat="performance" />
    </Panel>
  );
}

function AppearanceExtras() {
  const { t, prefs, set } = usePrefs();
  const lite = prefs.perf === 'lite';
  const [done, setDone] = useState(false);
  return (
    <>
      <fieldset className="radio-list">
        <legend>{t('settings.background')}</legend>
        {([0, 1, 2, 3] as const).map((b) => <label key={b} className="check"><input type="radio" name="bg" checked={prefs.background === b} onChange={() => set({ background: b })} /> {b === 0 ? t('settings.backgroundDefault') : `${t('settings.backgroundOfficial')} ${b}`}</label>)}
      </fieldset>
      <label className="check"><input type="checkbox" checked={prefs.cursor} disabled={lite} onChange={(e) => set({ cursor: e.target.checked })} /> {t('settings.cursor')}</label>
      <label className="check"><input type="checkbox" checked={prefs.bgAnim} disabled={lite} onChange={(e) => set({ bgAnim: e.target.checked })} /> {t('settings.bgAnim')}</label>
      {lite && <p className="muted small">{t('settings.liteDisables')}</p>}
      <label className="check"><input type="checkbox" checked={prefs.toolbar === 'collapsed'} onChange={(e) => set({ toolbar: e.target.checked ? 'collapsed' : 'fixed' })} /> {t('settings.toolbarCollapsed')}</label>
      <p className="small"><button type="button" className="btn-mini" onClick={() => { resetAllLayouts(); set({ sidebarWidth: 232 }); setDone(true); }}>{t('settings.resetLayout')}</button> {done && <span role="status">{t('settings.done')}</span>}</p>
    </>
  );
}

function DataPanel() {
  const { t, prefs, set, reset } = usePrefs();
  const file = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState('');
  const [hasPreset, setHasPreset] = useState(() => !!localStore()?.getItem(PRESET_KEY));
  const download = () => {
    const url = URL.createObjectURL(new Blob([exportPrefs(prefs)], { type: 'application/json' }));
    const a = document.createElement('a'); a.href = url; a.download = 'rasco-navigator-settings.json'; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <Panel title={t('settings.data')} id="s-data">
      <div className="row">
        <button type="button" className="btn" onClick={download}>{t('settings.export')}</button>
        <button type="button" className="btn" onClick={() => file.current?.click()}>{t('settings.import')}</button>
        <input ref={file} type="file" accept="application/json,.json" hidden onChange={async (e) => {
          const f = e.target.files?.[0]; e.target.value = '';
          if (!f) return;
          const p = f.size < 100_000 ? importPrefs(await f.text(), navigator.languages) : null;
          if (!p) { setMsg(t('settings.importInvalid')); return; }
          if (window.confirm(t('settings.importConfirm'))) { set(p); setMsg(t('settings.importDone')); }
        }} />
      </div>
      <p className="muted small">{t('settings.exportNote')}</p>
      <div className="row">
        <button type="button" className="btn" onClick={() => { localStore()?.setItem(PRESET_KEY, exportPrefs(prefs)); setHasPreset(true); setMsg(t('settings.presetSaved')); }}>{t('settings.presetSave')}</button>
        <button type="button" className="btn" disabled={!hasPreset} onClick={() => {
          const p = importPrefs(localStore()?.getItem(PRESET_KEY) ?? '', navigator.languages);
          if (p && window.confirm(t('settings.presetConfirm'))) { set(p); setMsg(t('settings.presetApplied')); }
        }}>{t('settings.presetApply')}</button>
      </div>
      {msg && <p role="status">{msg}</p>}
      <p><button type="button" className="btn btn-danger" onClick={() => { if (window.confirm(t('settings.resetConfirm'))) { reset(); resetAllLayouts(); } }}>{t('settings.reset')}</button></p>
    </Panel>
  );
}

export function SettingsPage() {
  const { t, prefs, set } = usePrefs();
  return (
    <div className="page settings">
      <PageHeader title={t('settings.title')} lead={t('settings.saved')} />
      <nav className="settings-nav" aria-label={t('settings.sections')}>
        {SECTIONS.map((s) => <button key={s.id} type="button" className="btn-mini" onClick={() => document.getElementById(s.id)?.closest('section')?.scrollIntoView({ block: 'start' })}>{t(s.label)}</button>)}
      </nav>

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
        <AppearanceExtras />
        <CatReset cat="appearance" />
      </Panel>

      <Panel title={t('settings.language')} id="s-lang">
        <LanguagePicker />
        <p className="small"><Link to="/translations">{t('nav.translations')} →</Link> · <Link to="/clock">{t('nav.clock')} →</Link></p>
        <CatReset cat="language" />
      </Panel>

      <SoundPanel />
      <section className="panel cat-only" aria-label={t('settings.sound')}>
        <div className="panel-body">
          <label className="check"><input type="checkbox" checked={prefs.haptics} onChange={(e) => set({ haptics: e.target.checked })} disabled={!('vibrate' in navigator)} /> {t('settings.haptics')}</label>
          {!('vibrate' in navigator) && <p className="muted small">{t('settings.hapticsUnsupported')}</p>}
          <CatReset cat="sound" />
        </div>
      </section>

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
        <p className="muted small">{t('settings.a11yNote')}</p>
        <CatReset cat="accessibility" />
      </Panel>

      <PerfPanel />

      <Panel title={t('settings.startup')} id="s-startup">
        <fieldset className="radio-list">
          <legend className="sr-only">{t('settings.startup')}</legend>
          {(['every', 'daily', 'never'] as StartupMode[]).map((m) => (
            <label key={m} className="check"><input type="radio" name="startup" checked={prefs.startup === m} onChange={() => set({ startup: m })} /> {t(m === 'every' ? 'settings.startupEvery' : m === 'daily' ? 'settings.startupDaily' : 'settings.startupNever')}</label>
          ))}
        </fieldset>
        <button type="button" className="btn" onClick={() => window.dispatchEvent(new Event('rasco:replay-startup'))}>{t('settings.startupReplay')}</button>
        <CatReset cat="startup" />
      </Panel>

      <AppPanel />
      <DataPanel />
    </div>
  );
}
