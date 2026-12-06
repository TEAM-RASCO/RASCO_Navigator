import { useEffect, useMemo, useState } from 'react';
import { usePrefs } from '../app/prefs';
import { BUILD_TIME, BUILD_VERSION } from '../config/version';
import { SINGLE } from '../config/build';
import { LOCALES, LOCALE_FLAG, LOCALE_REVIEW, MESSAGES, intlTag, translationStatus, type MessageKey } from '../i18n';
import { dstInfo, fmtOffset, isValidZone, localToInstant, offsetMinutes, wallClock, zoneOptions } from '../services/time';
import { estimateHz, lastBenchmark } from '../services/perf';
import { Clock } from '../ui/StatusBar';
import { englishName } from './settings/LanguagePicker';
import { Notice, PageHeader, Panel } from '../ui/common';

/** "Asia/Tokyo" → { city: "Tokyo", region: "Asia" } */
export function zoneLabel(zone: string): { city: string; region: string } {
  if (zone === 'UTC') return { city: 'UTC', region: '' };
  const parts = zone.split('/');
  return { city: parts.at(-1)!.replace(/_/g, ' '), region: parts.slice(0, -1).join(' / ').replace(/_/g, ' ') };
}

/** difference between two zones at instant t, e.g. "+8:00" (zone b relative to zone a) */
export function zoneDiff(t: number, a: string, b: string): string {
  const d = offsetMinutes(t, b) - offsetMinutes(t, a);
  return d === 0 ? '±0' : `${d > 0 ? '+' : '-'}${Math.floor(Math.abs(d) / 60)}${Math.abs(d) % 60 ? `:${String(Math.abs(d) % 60).padStart(2, '0')}` : ''}h`;
}

const localZone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; } };

function ClockCard({ zone, onRemove }: { zone: string; onRemove?: () => void }) {
  const { t, prefs } = usePrefs();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(id); }, []);
  const { city, region } = zoneLabel(zone); const dst = dstInfo(zone, now); const here = localZone();
  const w = wallClock(now, zone);
  const date = new Intl.DateTimeFormat(intlTag(prefs.locale), { timeZone: zone, weekday: 'short', month: 'short', day: 'numeric' }).format(now);
  return (
    <li className="panel clock-card">
      <div className="panel-body">
        <h3>{city} {onRemove && <button type="button" className="panel-tool" onClick={onRemove} aria-label={`${t('clock.remove')}: ${city}`}>✕</button>}</h3>
        <p className="muted small">{region} <code dir="ltr">{zone}</code></p>
        <p className="clock-big"><Clock zone={zone} ms={prefs.clockMs} label={city} /></p>
        <p className="small">{date} · <span dir="ltr">UTC{fmtOffset(offsetMinutes(now, zone))}</span> · {t('clock.diff')} <span dir="ltr">{zoneDiff(now, here, zone)}</span></p>
        <p className="muted small">{dst.observesDst ? (dst.inDst ? t('clock.dstOn') : t('clock.dstOff')) : t('clock.noDst')}{w.h < 6 || w.h >= 22 ? ` · ${t('clock.night')}` : ''}</p>
      </div>
    </li>
  );
}

/** World clocks + time-difference converter (REV.06 Q238–Q244). All IANA zones known to the browser. */
export function ClockPage() {
  const { t, prefs, set } = usePrefs();
  const zones = useMemo(() => zoneOptions(), []);
  const [q, setQ] = useState('');
  const here = localZone();
  const add = (z: string) => { if (isValidZone(z) && !prefs.clocks.includes(z) && z !== here) set({ clocks: [...prefs.clocks, z].slice(0, 12) }); setQ(''); };
  const matches = q.trim() ? zones.filter((z) => z.toLowerCase().replace(/_/g, ' ').includes(q.trim().toLowerCase())).slice(0, 8) : [];
  // converter
  const nowLocal = (() => { const w = wallClock(Date.now(), here); const p = (n: number) => String(n).padStart(2, '0'); return `${w.y}-${p(w.mo)}-${p(w.d)}T${p(w.h)}:${p(w.mi)}`; })();
  const [cv, setCv] = useState({ when: nowLocal, from: here });
  const r = localToInstant(cv.when, cv.from);
  const targets = [...new Set([here, 'UTC', ...prefs.clocks])];
  const fmt = (ms: number, z: string) => new Intl.DateTimeFormat(intlTag(prefs.locale), { timeZone: z, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', weekday: 'short' }).format(ms);
  return (
    <div className="page">
      <PageHeader title={t('clock.title')} lead={t('clock.lead')} />
      <Panel title={t('clock.world')} id="ck-world">
        <div className="row">
          <label className="field grow"><span>{t('clock.add')}</span>
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tokyo, New York, Addis Ababa…" list="zone-list" onKeyDown={(e) => { if (e.key === 'Enter' && matches[0]) add(matches.find((m) => m.toLowerCase() === q.toLowerCase()) ?? matches[0]); }} />
          </label>
          <label className="check"><input type="checkbox" checked={prefs.clockMs} onChange={(e) => set({ clockMs: e.target.checked })} /> {t('clock.ms')}</label>
        </div>
        {matches.length > 0 && <ul className="zone-suggest">{matches.map((z) => <li key={z}><button type="button" className="btn-mini" onClick={() => add(z)}>{zoneLabel(z).city} <span className="muted">{z}</span></button></li>)}</ul>}
        {q.trim() && !matches.length && <p className="muted small" role="status">{t('clock.noZone')}</p>}
        <p className="muted small">{t('clock.msNote')} {t('clock.zoneCount').replace('{n}', String(zones.length))}</p>
        <ul className="clock-grid">
          <ClockCard zone={here} />
          {prefs.clocks.map((z) => <ClockCard key={z} zone={z} onRemove={() => set({ clocks: prefs.clocks.filter((x) => x !== z) })} />)}
        </ul>
      </Panel>
      <Panel title={t('clock.converter')} id="ck-conv">
        <div className="row">
          <label className="field"><span>{t('clock.when')}</span><input type="datetime-local" value={cv.when} onChange={(e) => setCv({ ...cv, when: e.target.value })} /></label>
          <label className="field grow"><span>{t('clock.from')}</span>
            <select value={cv.from} onChange={(e) => setCv({ ...cv, from: e.target.value })}>{zones.map((z) => <option key={z} value={z}>{z}</option>)}</select></label>
        </div>
        {'error' in r ? <Notice tone="warn">{t(`clock.err.${r.code}` as MessageKey)}</Notice> : (
          <>
            {r.overlap && <Notice>{t('clock.overlap')}</Notice>}
            <table className="data-table">
              <thead><tr><th scope="col">{t('clock.zone')}</th><th scope="col">{t('clock.localTime')}</th><th scope="col">UTC</th></tr></thead>
              <tbody>{targets.map((z) => <tr key={z}><th scope="row">{zoneLabel(z).city} <span className="muted small">{z}</span></th><td>{fmt(r.t, z)}</td><td dir="ltr">{fmtOffset(offsetMinutes(r.t, z))}</td></tr>)}</tbody>
            </table>
          </>
        )}
      </Panel>
      <datalist id="zone-list">{zones.map((z) => <option key={z} value={z} />)}</datalist>
    </div>
  );
}

/** Public translation progress (REV.06 Q235) with the list of missing UI keys per language. */
export function TranslationsPage() {
  const { t } = usePrefs();
  return (
    <div className="page">
      <PageHeader title={t('tr.title')} lead={t('tr.lead')} />
      <table className="data-table tr-table">
        <thead><tr><th scope="col">{t('settings.language')}</th><th scope="col">{t('tr.state')}</th><th scope="col">{t('tr.progress')}</th></tr></thead>
        <tbody>{LOCALES.map((l) => {
          const s = translationStatus(l); const pct = Math.round((s.translated / s.total) * 100);
          return (
            <tr key={l}>
              <th scope="row"><span aria-hidden="true">{LOCALE_FLAG[l]}</span> <span lang={l} dir="auto">{MESSAGES[l]['meta.langName']}</span> <span className="muted small">{englishName(l)} · <code>{l}</code></span></th>
              <td>{t(`lang.state.${LOCALE_REVIEW[l]}` as MessageKey)}</td>
              <td>
                <meter min={0} max={100} value={pct} aria-label={`${pct}%`} /> <span dir="ltr">{s.translated} / {s.total} ({pct}%)</span>
                {s.missing.length > 0 && <details><summary className="small">{t('tr.missing')} ({s.missing.length})</summary><ul className="tr-missing small">{s.missing.map((k) => <li key={k}><code>{k}</code></li>)}</ul></details>}
              </td>
            </tr>
          );
        })}</tbody>
      </table>
      <p className="muted small">{t('tr.note')}</p>
    </div>
  );
}

const CACHE_GROUPS: { prefix: string; label: MessageKey }[] = [
  { prefix: 'rasco-shell-', label: 'diag.cache.shell' }, { prefix: 'rasco-media-', label: 'diag.cache.media' },
  { prefix: 'rasco-sound-', label: 'diag.cache.sound' }, { prefix: 'rasco-saved-', label: 'diag.cache.saved' },
];
const mb = (b: number) => `${(b / 1048576).toFixed(b < 1048576 ? 2 : 1)} MB`;

async function cacheStats() {
  if (!('caches' in window)) return null;
  const names = await caches.keys();
  return Promise.all(CACHE_GROUPS.map(async (g) => {
    let entries = 0, bytes = 0;
    for (const n of names.filter((x) => x.startsWith(g.prefix))) {
      const c = await caches.open(n); const keys = await c.keys(); entries += keys.length;
      for (const k of keys) { const r = await c.match(k); const len = Number(r?.headers.get('content-length')); bytes += len > 0 ? len : (await r?.clone().blob())?.size ?? 0; }
    }
    return { ...g, entries, bytes, names: names.filter((x) => x.startsWith(g.prefix)) };
  }));
}

export const MEDIA_LIMIT_KEY = 'rasco.cache.mediaMax';

/** Diagnostics and storage (REV.06 Q223/Q224/Q227/Q248/Q252). Values are measured in this browser only, nothing is sent. */
export function DiagnosticsPage() {
  const { t } = usePrefs();
  const [fps, setFps] = useState(0);
  const [hz, setHz] = useState(0);
  const [est, setEst] = useState<{ usage?: number; quota?: number } | null>(null);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [stats, setStats] = useState<Awaited<ReturnType<typeof cacheStats>>>(null);
  const [limit, setLimit] = useState(() => Number(localStorage.getItem(MEDIA_LIMIT_KEY)) || 60);
  const [msg, setMsg] = useState('');
  useEffect(() => {
    let id = 0, n = 0, start = performance.now(), last = start; const deltas: number[] = [];
    const tick = (ts: number) => {
      n++; deltas.push(ts - last); last = ts;
      if (ts - start >= 1000) { setFps(Math.round((n * 1000) / (ts - start))); setHz(estimateHz(deltas.splice(0))); n = 0; start = ts; }
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, []);
  const refresh = async () => {
    try { setEst(await navigator.storage?.estimate?.() ?? null); setPersisted(await navigator.storage?.persisted?.() ?? null); } catch { /* unsupported */ }
    setStats(await cacheStats().catch(() => null));
  };
  useEffect(() => { void refresh(); }, []);
  const nav = performance.getEntriesByType?.('navigation')[0] as PerformanceNavigationTiming | undefined;
  const bench = lastBenchmark();
  const sw = 'serviceWorker' in navigator ? (navigator.serviceWorker.controller ? t('diag.swActive') : t('diag.swNone')) : t('diag.unsupported');
  const applyLimit = (n: number) => {
    setLimit(n); localStorage.setItem(MEDIA_LIMIT_KEY, String(n));
    navigator.serviceWorker?.controller?.postMessage({ type: 'SET_LIMITS', media: n });
  };
  return (
    <div className="page">
      <PageHeader title={t('diag.title')} lead={t('diag.lead')} />
      <Panel title={t('diag.perf')} id="dg-perf">
        <dl className="kv">
          <dt>FPS</dt><dd dir="ltr">{fps}</dd>
          <dt>{t('diag.refresh')}</dt><dd dir="ltr">{hz ? `${hz} Hz` : '—'}</dd>
          <dt>{t('diag.load')}</dt><dd dir="ltr">{nav && nav.loadEventEnd > 0 ? `${Math.round(nav.domContentLoadedEventEnd)} ms (DOM) / ${Math.round(nav.loadEventEnd)} ms (load)` : '—'}</dd>
          <dt>{t('diag.bench')}</dt><dd dir="ltr">{bench ? `${bench.fps} fps · ${bench.hz} Hz · jank ${Math.round(bench.jank * 100)}% · ${bench.cores ?? '?'} cores · ${bench.memory ?? '?'} GB → ${bench.suggestion}` : '—'}</dd>
          <dt>{t('app.version')}</dt><dd dir="ltr">{BUILD_VERSION} ({BUILD_TIME})</dd>
          <dt>{t('diag.sw')}</dt><dd>{SINGLE ? t('diag.single') : sw}</dd>
          <dt>{t('diag.net')}</dt><dd>{navigator.onLine ? t('status.ready') : t('status.offline')}</dd>
        </dl>
        <p className="muted small">{t('diag.perfNote')}</p>
      </Panel>
      <Panel title={t('diag.storage')} id="dg-storage">
        <p>{est?.quota ? <>{t('diag.used')}: <span dir="ltr">{mb(est.usage ?? 0)} / {mb(est.quota)}</span></> : t('diag.unsupported')}
          {persisted !== null && <> · {persisted ? t('diag.persisted') : t('diag.notPersisted')}</>}</p>
        {persisted === false && <button type="button" className="btn-mini" onClick={async () => { const ok = await navigator.storage?.persist?.(); setPersisted(!!ok); setMsg(ok ? t('diag.persisted') : t('diag.persistDenied')); }}>{t('diag.persist')}</button>}
        {stats ? (
          <table className="data-table">
            <thead><tr><th scope="col">{t('diag.category')}</th><th scope="col">{t('diag.entries')}</th><th scope="col">{t('diag.size')}</th><th scope="col" /></tr></thead>
            <tbody>{stats.map((s) => <tr key={s.prefix}><th scope="row">{t(s.label)}</th><td dir="ltr">{s.entries}</td><td dir="ltr">{mb(s.bytes)}</td>
              <td><button type="button" className="btn-mini" disabled={!s.entries} onClick={async () => { for (const n of s.names) await caches.delete(n); setMsg(t('diag.deleted')); void refresh(); }}>{t('diag.delete')}</button></td></tr>)}</tbody>
          </table>
        ) : <p className="muted">{t('diag.unsupported')}</p>}
        <label className="field"><span>{t('diag.mediaLimit')}</span>
          <select value={limit} onChange={(e) => applyLimit(Number(e.target.value))}>{[20, 60, 150, 400].map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
        <p className="muted small">{t('diag.storageNote')}</p>
        {msg && <p role="status">{msg}</p>}
      </Panel>
    </div>
  );
}
