import { useCallback, useEffect, useState } from 'react';
import { localStore } from '../app/prefs';

// Panel layout per device (REV.02 Q24/Q46/Q47/Q48/Q51): order, closed, collapsed and wide panels. Free-form pixel
// positioning is replaced by an ordered snapping grid (every panel snaps to the grid by construction), which also
// keeps keyboard and touch operation simple. Stored only in this browser.
export interface PanelState { order: string[]; hidden: string[]; collapsed: string[]; wide: string[]; heights: Record<string, number> }
/** resize snaps the height to this grid (px) */
export const ROW = 40;
export const snapHeight = (px: number) => Math.min(30, Math.max(4, Math.round(px / ROW))) ;
export const LAYOUT_KEY = 'rasco.layout.v1';

export function normalizeLayout(raw: unknown, ids: string[]): PanelState {
  const r = (raw ?? {}) as Partial<PanelState>;
  const only = (a: unknown) => (Array.isArray(a) ? a.filter((x): x is string => typeof x === 'string' && ids.includes(x)) : []);
  const order = only(r.order);
  for (const id of ids) if (!order.includes(id)) order.push(id);
  const heights: Record<string, number> = {};
  if (r.heights && typeof r.heights === 'object') for (const [k, v] of Object.entries(r.heights)) if (ids.includes(k) && Number.isInteger(v) && v >= 4 && v <= 30) heights[k] = v;
  return { order: [...new Set(order)], hidden: only(r.hidden), collapsed: only(r.collapsed), wide: only(r.wide), heights };
}

export function move(order: string[], id: string, delta: number): string[] {
  const i = order.indexOf(id), j = i + delta;
  if (i < 0 || j < 0 || j >= order.length) return order;
  const o = [...order]; [o[i], o[j]] = [o[j], o[i]]; return o;
}

/** drag & drop: put id where target is (snaps into the grid order) */
export function moveTo(order: string[], id: string, target: string): string[] {
  if (id === target || !order.includes(id) || !order.includes(target)) return order;
  const o = order.filter((x) => x !== id); const j = o.indexOf(target);
  const after = order.indexOf(id) < order.indexOf(target);
  o.splice(after ? j + 1 : j, 0, id); return o;
}

const toggle = (a: string[], id: string) => (a.includes(id) ? a.filter((x) => x !== id) : [...a, id]);

export function usePanelLayout(scope: string, ids: string[]) {
  const key = `${LAYOUT_KEY}.${scope}`;
  const [state, setState] = useState<PanelState>(() => {
    try { return normalizeLayout(JSON.parse(localStore()?.getItem(key) ?? 'null'), ids); } catch { return normalizeLayout(null, ids); }
  });
  useEffect(() => { try { localStore()?.setItem(key, JSON.stringify(state)); } catch { /* ignore */ } }, [key, state]);
  return {
    state,
    moveBy: useCallback((id: string, d: number) => setState((s) => ({ ...s, order: move(s.order, id, d) })), []),
    hide: useCallback((id: string) => setState((s) => ({ ...s, hidden: toggle(s.hidden, id) })), []),
    collapse: useCallback((id: string) => setState((s) => ({ ...s, collapsed: toggle(s.collapsed, id) })), []),
    widen: useCallback((id: string) => setState((s) => ({ ...s, wide: toggle(s.wide, id) })), []),
    dropOn: useCallback((id: string, target: string) => setState((s) => ({ ...s, order: moveTo(s.order, id, target) })), []),
    /** rows = height in grid rows (null = automatic); wide = full width */
    resize: useCallback((id: string, rows: number | null, wide: boolean) => setState((s) => {
      const heights = { ...s.heights }; if (rows === null) delete heights[id]; else heights[id] = rows;
      return { ...s, heights, wide: wide ? [...new Set([...s.wide, id])] : s.wide.filter((x) => x !== id) };
    }), []),
    reset: useCallback(() => setState(normalizeLayout(null, ids)), [ids]),
  };
}

/** clears every stored panel layout (settings page "reset layout", Q51) */
export function resetAllLayouts() {
  const st = localStore();
  if (!st) return;
  for (let i = st.length - 1; i >= 0; i--) { const k = st.key(i); if (k?.startsWith(LAYOUT_KEY)) st.removeItem(k); }
}
