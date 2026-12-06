// Original interface sounds, synthesised at runtime with the Web Audio API (no audio files, no third-party samples).
// Muted by default; the AudioContext is created only after a user gesture (autoplay policy compliant).

export type SoundName = 'click' | 'navigate' | 'open' | 'close' | 'startup' | 'toggle';

const PATTERNS: Record<SoundName, Array<[freq: number, start: number, dur: number, type: OscillatorType]>> = {
  click: [[880, 0, 0.05, 'triangle']],
  toggle: [[660, 0, 0.05, 'triangle'], [990, 0.05, 0.06, 'triangle']],
  navigate: [[523.25, 0, 0.08, 'sine'], [783.99, 0.06, 0.1, 'sine']],
  open: [[392, 0, 0.07, 'sine'], [587.33, 0.05, 0.09, 'sine']],
  close: [[587.33, 0, 0.07, 'sine'], [392, 0.05, 0.09, 'sine']],
  // four-note rising chime written for RASCO Navigator
  startup: [[392, 0, 0.35, 'sine'], [523.25, 0.12, 0.35, 'sine'], [659.25, 0.24, 0.4, 'sine'], [987.77, 0.38, 0.6, 'triangle']],
};

let ctx: AudioContext | null = null;

export function playSound(name: SoundName, enabled: boolean, volume: number) {
  if (!enabled || volume <= 0) return;
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx ??= new AC();
    if (ctx.state === 'suspended') void ctx.resume();
    const t0 = ctx.currentTime + 0.01;
    const master = ctx.createGain();
    master.gain.value = Math.min(1, volume) * 0.18;
    master.connect(ctx.destination);
    for (const [f, s, d, type] of PATTERNS[name]) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = type; o.frequency.value = f;
      g.gain.setValueAtTime(0, t0 + s);
      g.gain.linearRampToValueAtTime(1, t0 + s + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + s + d);
      o.connect(g).connect(master);
      o.start(t0 + s); o.stop(t0 + s + d + 0.02);
    }
  } catch { /* audio unavailable: silent */ }
}
