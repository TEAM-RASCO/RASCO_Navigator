import { useCallback, useEffect, useState } from 'react';
import { localStore } from '../app/prefs';

// Panel layout per device (REV.02 Q24/Q46/Q47/Q48/Q51): order, closed, collapsed and wide panels. Free-form pixel
// positioning is replaced by an ordered snapping grid (every panel snaps to the grid by construction), which also
// keeps keyboard and touch operation simple. Stored only in this browser.
export interface PanelState { order: string[]; hidden: string[]; collapsed: string[]; wide: string[] }
export const LAYOUT_KEY = 'rasco.layout.v1';

export function normalizeLayout(raw: unknown, ids: string[]): PanelState {
  const r = (raw ?? {}) as Partial<PanelState>;
  const only = (a: unknown) => (Array.isArray(a) ? a.filter((x): x is string => typeof x === 'string' && ids.includes(x)) : []);
  const order = only(r.order);
  for (const id of ids) if (!order.includes(id)) order.push(id);
  return { order: [...new Set(order)], hidden: only(r.hidden), collapsed: only(r.collapsed), wide: only(r.wide) };
}

export function move(order: string[], id: string, delta: number): string[] {
  const i = order.indexOf(id), j = i + delta;
  if (i < 0 || j < 0 || j >= order.length) return order;
  const o = [...order]; [o[i], o[j]] = [o[j], o[i]]; return o;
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
    reset: useCallback(() => setState(normalizeLayout(null, ids)), [ids]),
  };
}

/** clears every stored panel layout (settings page "reset layout", Q51) */
export function resetAllLayouts() {
  const st = localStore();
  if (!st) return;
  for (let i = st.length - 1; i >= 0; i--) { const k = st.key(i); if (k?.startsWith(LAYOUT_KEY)) st.removeItem(k); }
}
