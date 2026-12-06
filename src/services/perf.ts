// REV.06 Q245–Q248, Q252: performance mode suggestion and simple live diagnostics.
// The benchmark is short (≈1 s), runs once on the first visit and can be re-run from Settings; its values are
// reference values from requestAnimationFrame timing, not a guarantee.
import type { PerfMode } from '../app/prefs';

export interface BenchResult { fps: number; hz: number; jank: number; cores: number | null; memory: number | null; at: string; suggestion: PerfMode }
export const BENCH_KEY = 'rasco.perf.bench';

/** pure decision used by runBenchmark (unit tested) */
export function suggestMode(r: { fps: number; hz: number; jank: number; cores: number | null; memory: number | null }): PerfMode {
  const ratio = r.hz > 0 ? r.fps / r.hz : 0;
  if (ratio < 0.6 || r.jank > 0.25 || (r.cores !== null && r.cores <= 2) || (r.memory !== null && r.memory <= 2)) return 'lite';
  if (ratio >= 0.9 && r.jank < 0.05 && (r.cores ?? 0) >= 8 && (r.memory === null || r.memory >= 8)) return 'ultra';
  return 'standard';
}

/** estimated display refresh rate from frame deltas (Q248): median, snapped to common rates */
export function estimateHz(deltas: number[]): number {
  if (!deltas.length) return 0;
  const s = [...deltas].sort((a, b) => a - b); const med = s[Math.floor(s.length / 2)];
  const raw = 1000 / med;
  const common = [30, 48, 50, 60, 72, 75, 90, 100, 120, 144, 165, 240];
  const near = common.reduce((b, c) => (Math.abs(c - raw) < Math.abs(b - raw) ? c : b), common[0]);
  return Math.abs(near - raw) / near < 0.08 ? near : Math.round(raw);
}

const frames = (ms: number, work = 0) => new Promise<number[]>((resolve) => {
  const ts: number[] = []; const end = performance.now() + ms;
  const step = (t: number) => {
    ts.push(t);
    if (work) { const until = performance.now() + work; let x = 0; while (performance.now() < until) x += Math.sqrt(x + 1); void x; }
    if (t < end) requestAnimationFrame(step); else resolve(ts.slice(1).map((v, i) => v - ts[i]));
  };
  requestAnimationFrame(step);
});

export async function runBenchmark(): Promise<BenchResult> {
  const idle = await frames(400);
  const hz = estimateHz(idle);
  const load = await frames(700, 4); // a small fixed per-frame workload, similar to the site's effects
  const total = load.reduce((a, b) => a + b, 0) || 1;
  const fps = Math.round((load.length / total) * 1000);
  const budget = hz ? 1000 / hz : 16.7;
  const jank = load.length ? load.filter((d) => d > budget * 1.6).length / load.length : 1;
  const nav = navigator as Navigator & { deviceMemory?: number };
  const r = { fps, hz, jank: Math.round(jank * 100) / 100, cores: nav.hardwareConcurrency || null, memory: nav.deviceMemory ?? null };
  const res = { ...r, at: new Date().toISOString(), suggestion: suggestMode(r) };
  try { localStorage.setItem(BENCH_KEY, JSON.stringify(res)); } catch { /* ignore */ }
  return res;
}

export function lastBenchmark(): BenchResult | null {
  try { const v = JSON.parse(localStorage.getItem(BENCH_KEY) ?? 'null'); return v && typeof v.fps === 'number' ? v : null; } catch { return null; }
}
