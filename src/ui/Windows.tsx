// In-site windows with tabs (Q049): any page of the site can be opened in its own window on top of the main screen, several
// at once, each with tabs. Every tab is a frame of this same site, so a page behaves exactly as usual (narrow windows use
// the layout for narrow screens). Desktop widths only; on phones and in the one-file build the buttons are not offered.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type KeyboardEvent as RKey, type PointerEvent as RPointer, type ReactNode } from 'react';
import { usePrefs } from '../app/prefs';
import { hrefFor, useRouter } from '../app/router';
import { EMBEDDED, type FrameMessage, type HostMessage } from '../app/embed';
import { SINGLE } from '../config/build';

export interface WinTab { id: string; path: string; title: string; back: boolean; forward: boolean; /** address the frame was opened with; the frame is not reloaded when `path` changes */ start: string }
export interface Win { id: string; x: number; y: number; w: number; h: number; z: number; min: boolean; max: boolean; tabs: WinTab[]; active: string }
export const MAX_WINDOWS = 6;
export const MAX_TABS = 8;
export const MIN_W = 340;
export const MIN_H = 240;
const KEY = 'rasco.windows.v1';
const newId = () => Math.random().toString(36).slice(2, 9);
export const makeTab = (path: string, title = ''): WinTab => ({ id: newId(), path, start: path, title, back: false, forward: false });

/** keeps a window inside the screen: at least the title bar stays reachable */
export function clampWin(w: Pick<Win, 'x' | 'y' | 'w' | 'h'>, vw: number, vh: number) {
  const width = Math.min(Math.max(MIN_W, w.w), Math.max(MIN_W, vw)); const height = Math.min(Math.max(MIN_H, w.h), Math.max(MIN_H, vh));
  return { w: width, h: height, x: Math.min(Math.max(80 - width, w.x), vw - 80), y: Math.min(Math.max(0, w.y), Math.max(0, vh - 44)) };
}
export const topZ = (l: Win[]) => l.reduce((m, w) => Math.max(m, w.z), 0) + 1;
export function openWindow(list: Win[], path: string, vw: number, vh: number): Win[] {
  if (list.length >= MAX_WINDOWS) { // no room: a new tab in the front window
    const front = [...list].sort((a, b) => b.z - a.z)[0];
    return openTab(list, front.id, path);
  }
  const n = list.length; const w = Math.min(760, Math.round(vw * 0.62)); const h = Math.min(620, Math.round(vh * 0.72)); const tab = makeTab(path);
  const pos = clampWin({ x: Math.round((vw - w) / 2) + (n % 5) * 32 - 48, y: 56 + (n % 5) * 32, w, h }, vw, vh);
  return [...list, { id: newId(), ...pos, z: topZ(list), min: false, max: false, tabs: [tab], active: tab.id }];
}
export function openTab(list: Win[], id: string, path: string): Win[] {
  return list.map((w) => { if (w.id !== id || w.tabs.length >= MAX_TABS) return w; const tab = makeTab(path); return { ...w, min: false, z: topZ(list), tabs: [...w.tabs, tab], active: tab.id }; });
}
export function closeTab(list: Win[], id: string, tabId: string): Win[] {
  return list.flatMap((w) => {
    if (w.id !== id) return [w];
    const i = w.tabs.findIndex((x) => x.id === tabId); const tabs = w.tabs.filter((x) => x.id !== tabId);
    if (!tabs.length) return [];
    return [{ ...w, tabs, active: w.active === tabId ? tabs[Math.min(Math.max(0, i), tabs.length - 1)].id : w.active }];
  });
}
/** stored windows of this browser session; anything unusable is dropped */
export function restore(text: string | null, vw: number, vh: number): Win[] {
  try {
    const l = JSON.parse(text ?? '[]') as Win[];
    if (!Array.isArray(l)) return [];
    return l.slice(0, MAX_WINDOWS).flatMap((w) => {
      const tabs = (Array.isArray(w.tabs) ? w.tabs : []).filter((t) => typeof t.path === 'string' && /^\/(?!\/)/.test(t.path)).slice(0, MAX_TABS).map((t) => ({ ...makeTab(t.path, String(t.title ?? '')), id: /^[a-z0-9]+$/.test(t.id) ? t.id : newId() }));
      if (!tabs.length || ![w.x, w.y, w.w, w.h].every(Number.isFinite)) return [];
      return [{ id: newId(), ...clampWin(w, vw, vh), z: Number(w.z) || 1, min: !!w.min, max: !!w.max, tabs, active: tabs.some((t) => t.id === w.active) ? w.active : tabs[0].id }];
    });
  } catch { return []; }
}

interface Api { available: boolean; open: (path: string) => void }
const Ctx = createContext<Api>({ available: false, open: () => {} });
export const useWindows = () => useContext(Ctx);
const view = () => ({ vw: window.innerWidth, vh: window.innerHeight });
const WIDE = '(min-width: 900px)';

export function WindowsProvider({ children }: { children: ReactNode }) {
  const [wide, setWide] = useState(() => !SINGLE && !EMBEDDED && window.matchMedia(WIDE).matches);
  const [list, setList] = useState<Win[]>(() => { try { return EMBEDDED || SINGLE ? [] : restore(sessionStorage.getItem(KEY), view().vw, view().vh); } catch { return []; } });
  useEffect(() => {
    if (SINGLE || EMBEDDED) return;
    const mq = window.matchMedia(WIDE); const on = () => { setWide(mq.matches); setList((l) => l.map((w) => ({ ...w, ...clampWin(w, view().vw, view().vh) }))); };
    mq.addEventListener('change', on); window.addEventListener('resize', on);
    return () => { mq.removeEventListener('change', on); window.removeEventListener('resize', on); };
  }, []);
  useEffect(() => { if (!EMBEDDED && !SINGLE) try { sessionStorage.setItem(KEY, JSON.stringify(list)); } catch { /* storage full */ } }, [list]);
  const open = useCallback((path: string) => {
    setList((l) => openWindow(l, path, view().vw, view().vh));
    window.setTimeout(() => document.querySelector<HTMLElement>('.win.front .win-tab.on [role="tab"]')?.focus({ preventScroll: true }), 60);
  }, []);
  // Alt+click on a link inside the site opens it in a window
  useEffect(() => {
    if (!wide) return;
    const on = (e: MouseEvent) => {
      if (!e.altKey || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const a = (e.target as Element | null)?.closest?.('a[data-path]'); const to = a?.getAttribute('data-path');
      if (to) { e.preventDefault(); e.stopPropagation(); open(to); }
    };
    document.addEventListener('click', on, true);
    return () => document.removeEventListener('click', on, true);
  }, [wide, open]);
  const api = useMemo(() => ({ available: wide, open }), [wide, open]);
  return <Ctx.Provider value={api}>{children}{wide && list.length > 0 && <Layer list={list} setList={setList} />}</Ctx.Provider>;
}

function Layer({ list, setList }: { list: Win[]; setList: (f: (l: Win[]) => Win[]) => void }) {
  const { t } = usePrefs();
  const { navigate } = useRouter();
  const [moving, setMoving] = useState(false); // frames must not swallow the pointer while a window is moved or resized
  const frames = useRef(new Map<string, HTMLIFrameElement>());
  const patch = useCallback((id: string, p: Partial<Win>) => setList((l) => l.map((w) => (w.id === id ? { ...w, ...p } : w))), [setList]);
  const raise = useCallback((id: string) => setList((l) => (l.find((w) => w.id === id)?.z === topZ(l) - 1 ? l : l.map((w) => (w.id === id ? { ...w, z: topZ(l) } : w)))), [setList]);
  useEffect(() => {
    const on = (e: MessageEvent) => {
      if (e.origin !== window.location.origin) return;
      const tabId = [...frames.current.entries()].find(([, f]) => f.contentWindow === e.source)?.[0]; const m = e.data as FrameMessage;
      if (!tabId || !m) return;
      if (m.type === 'rasco-frame' && typeof m.path === 'string') setList((l) => l.map((w) => ({ ...w, tabs: w.tabs.map((x) => (x.id === tabId ? { ...x, path: m.path, title: String(m.title).replace(/ — (RASCO Navigator|TEAM RASCO)$/, ''), back: !!m.back, forward: !!m.forward } : x)) })));
      if (m.type === 'rasco-frame-focus') setList((l) => { const w = l.find((x) => x.tabs.some((y) => y.id === tabId)); return !w || w.z === topZ(l) - 1 ? l : l.map((x) => (x.id === w.id ? { ...x, z: topZ(l) } : x)); });
    };
    window.addEventListener('message', on);
    return () => window.removeEventListener('message', on);
  }, [setList]);
  const go = (tab: WinTab, dir: 'back' | 'forward') => frames.current.get(tab.id)?.contentWindow?.postMessage({ type: 'rasco-go', dir } satisfies HostMessage, window.location.origin);

  const track = (e: RPointer<HTMLElement>, w: Win, mode: 'move' | 'size') => {
    if (e.button !== 0 || w.max) return;
    e.preventDefault(); raise(w.id); setMoving(true);
    const x0 = e.clientX, y0 = e.clientY;
    const move = (m: PointerEvent) => {
      const dx = m.clientX - x0, dy = m.clientY - y0;
      patch(w.id, clampWin(mode === 'move' ? { ...w, x: w.x + dx, y: w.y + dy } : { ...w, w: w.w + dx, h: w.h + dy }, view().vw, view().vh));
    };
    const up = () => { setMoving(false); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
  };
  const keys = (e: RKey<HTMLElement>, w: Win) => {
    const d = ({ ArrowLeft: [-20, 0], ArrowRight: [20, 0], ArrowUp: [0, -20], ArrowDown: [0, 20] } as Record<string, [number, number]>)[e.key];
    if (!d || w.max) return;
    e.preventDefault();
    patch(w.id, clampWin(e.shiftKey ? { ...w, w: w.w + d[0], h: w.h + d[1] } : { ...w, x: w.x + d[0], y: w.y + d[1] }, view().vw, view().vh));
  };
  const front = topZ(list) - 1;
  const minimised = list.filter((w) => w.min);
  return (
    <div className={`win-layer${moving ? ' moving' : ''}`}>
      {list.map((w) => {
        const cur = w.tabs.find((x) => x.id === w.active) ?? w.tabs[0]; const name = cur.title || cur.path;
        return (
          <section key={w.id} className={`win${w.max ? ' max' : ''}${w.z === front ? ' front' : ''}`} role="dialog" aria-label={`${t('win.window')}: ${name}`} hidden={w.min}
            style={w.max ? { zIndex: w.z } : { left: w.x, top: w.y, width: w.w, height: w.h, zIndex: w.z }} onPointerDownCapture={() => raise(w.id)}>
            <div className="win-bar" onPointerDown={(e) => { if (!(e.target as Element).closest('button, [role="tab"]')) track(e, w, 'move'); }} onDoubleClick={(e) => { if (!(e.target as Element).closest('button, [role="tab"]')) patch(w.id, { max: !w.max }); }}>
              <button type="button" className="win-grip" aria-label={t('win.move')} title={t('win.move')} onKeyDown={(e) => keys(e, w)} onPointerDown={(e) => track(e, w, 'move')}>⠿</button>
              <div className="win-tabs" role="tablist" aria-label={t('win.tabs')}>
                {w.tabs.map((x) => (
                  <span key={x.id} className={`win-tab${x.id === cur.id ? ' on' : ''}`}>
                    <button type="button" role="tab" aria-selected={x.id === cur.id} onClick={() => patch(w.id, { active: x.id })} title={x.title || x.path}>{x.title || x.path}</button>
                    <button type="button" className="win-tab-x" aria-label={`${t('win.closeTab')}: ${x.title || x.path}`} onClick={() => setList((l) => closeTab(l, w.id, x.id))}>×</button>
                  </span>
                ))}
                <button type="button" className="win-tool" disabled={w.tabs.length >= MAX_TABS} aria-label={t('win.newTab')} title={t('win.newTab')} onClick={() => setList((l) => openTab(l, w.id, '/'))}>＋</button>
              </div>
              <span className="win-tools">
                <button type="button" className="win-tool" aria-label={t('win.minimise')} title={t('win.minimise')} onClick={() => patch(w.id, { min: true })}>_</button>
                <button type="button" className="win-tool" aria-label={w.max ? t('win.restore') : t('win.maximise')} title={w.max ? t('win.restore') : t('win.maximise')} onClick={() => patch(w.id, { max: !w.max })}>{w.max ? '❐' : '□'}</button>
                <button type="button" className="win-tool win-x" aria-label={t('win.close')} title={t('win.close')} onClick={() => setList((l) => l.filter((x) => x.id !== w.id))}>✕</button>
              </span>
            </div>
            <div className="win-nav">
              <button type="button" className="win-tool" disabled={!cur.back} aria-label={t('toolbar.back')} title={t('toolbar.back')} onClick={() => go(cur, 'back')}>◀</button>
              <button type="button" className="win-tool" disabled={!cur.forward} aria-label={t('toolbar.forward')} title={t('toolbar.forward')} onClick={() => go(cur, 'forward')}>▶</button>
              <span className="win-path" dir="ltr">{cur.path}</span>
              <button type="button" className="win-tool wide" onClick={() => { navigate(cur.path); setList((l) => closeTab(l, w.id, cur.id)); }}>{t('win.toMain')}</button>
            </div>
            <div className="win-body">
              {w.tabs.map((x) => <iframe key={x.id} name={`rasco-window-${x.id}`} title={x.title || x.path} src={hrefFor(x.start)} hidden={x.id !== cur.id} ref={(el) => { if (el) frames.current.set(x.id, el); else frames.current.delete(x.id); }} />)}
            </div>
            {!w.max && <span className="win-size" aria-hidden="true" onPointerDown={(e) => track(e, w, 'size')} />}
          </section>
        );
      })}
      {minimised.length > 0 && (
        <ul className="win-dock" aria-label={t('win.minimised')}>{minimised.map((w) => { const c = w.tabs.find((x) => x.id === w.active) ?? w.tabs[0]; return (
          <li key={w.id}><button type="button" onClick={() => setList((l) => l.map((x) => (x.id === w.id ? { ...x, min: false, z: topZ(l) } : x)))}>{c.title || c.path}{w.tabs.length > 1 ? `（${w.tabs.length}）` : ''}</button></li>
        ); })}</ul>
      )}
    </div>
  );
}

/** runs inside a frame: tells the main screen where the page is */
export function FrameReporter({ path, back, forward }: { path: string; back: boolean; forward: boolean }) {
  useEffect(() => {
    if (!EMBEDDED) return;
    const send = () => window.parent.postMessage({ type: 'rasco-frame', path, title: document.title, back, forward } satisfies FrameMessage, window.location.origin);
    send();
    const el = document.querySelector('title'); const mo = new MutationObserver(send);
    if (el) mo.observe(el, { childList: true, characterData: true, subtree: true });
    const focus = () => window.parent.postMessage({ type: 'rasco-frame-focus' } satisfies FrameMessage, window.location.origin);
    window.addEventListener('pointerdown', focus, true); window.addEventListener('focus', focus);
    return () => { mo.disconnect(); window.removeEventListener('pointerdown', focus, true); window.removeEventListener('focus', focus); };
  }, [path, back, forward]);
  return null;
}
