import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { usePrefs } from '../app/prefs';

// RASCO Media Player (REV.04 Q112–Q122): retro-styled player for self-hosted video/audio (OST, dev audio, music —
// Q121), linked to the five themes by CSS tokens (Q113). Never autoplays (Q122), speed 0.25–2x (Q117), quality is the
// source's own (Q115), no subtitles (Q116). External streams (Q114) are linked, not embedded, so no third-party
// script runs on the site. "Continue in mini player" keeps playback while browsing (Q118).
export interface MediaItem { src: string; kind: 'video' | 'audio'; title: string; poster?: string; type?: string }

let mini: (MediaItem & { time: number }) | null = null;
const subs = new Set<() => void>();
const setMini = (m: typeof mini) => { mini = m; subs.forEach((f) => f()); };
const useMini = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => mini);

export const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

function Player({ item, startAt = 0, compact = false, onMini, onClose }: { item: MediaItem; startAt?: number; compact?: boolean; onMini?: (t: number) => void; onClose?: () => void }) {
  const { t, prefs } = usePrefs();
  const ref = useRef<HTMLVideoElement & HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(startAt);
  const [dur, setDur] = useState(0);
  const [rate, setRate] = useState(1);
  const startMuted = !prefs.sound || prefs.perf === 'lite'; // 08 §7: respect mute / Lite initially; the user may unmute
  const [muted, setMuted] = useState(startMuted);
  useEffect(() => { const el = ref.current; if (el) el.volume = Math.min(1, prefs.volume * prefs.mediaVolume); }, [prefs.volume, prefs.mediaVolume]);
  useEffect(() => { const el = ref.current; if (el) el.playbackRate = rate; }, [rate]);
  useEffect(() => { const el = ref.current; if (el && startAt) el.currentTime = startAt; }, [startAt]);
  const El = item.kind === 'video' ? 'video' : 'audio';
  const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  return (
    <div className={`rmp${compact ? ' rmp-mini' : ''}`} role="group" aria-label={`${t('media.player')}: ${item.title}`}>
      <div className="rmp-title"><span className="rmp-brand">RASCO Media Player</span><span className="rmp-name" dir="auto">{item.title}</span>{onClose && <button type="button" className="panel-tool" onClick={onClose} aria-label={t('media.closeMini')}>✕</button>}</div>
      <El ref={ref} src={item.src} poster={item.kind === 'video' ? item.poster : undefined} preload="metadata" muted={muted} playsInline
        onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)} onLoadedMetadata={(e) => setDur(e.currentTarget.duration || 0)} />
      <div className="rmp-ctl">
        <button type="button" className="btn-mini" onClick={() => (playing ? ref.current?.pause() : void ref.current?.play())}>{playing ? t('media.pause') : t('media.play')}</button>
        <input type="range" min={0} max={dur || 0} step={0.1} value={time} aria-label="seek" onChange={(e) => { if (ref.current) ref.current.currentTime = Number(e.target.value); }} />
        <span className="rmp-time" dir="ltr">{fmt(time)} / {fmt(dur)}</span>
        <button type="button" className="btn-mini" aria-pressed={muted} onClick={() => setMuted((m) => !m)}>{muted ? '🔇' : '🔊'}</button>
        <label className="sr-only" htmlFor={`spd-${item.src}`}>{t('media.speed')}</label>
        <select id={`spd-${item.src}`} value={rate} onChange={(e) => setRate(Number(e.target.value))} title={t('media.speed')}>{SPEEDS.map((s) => <option key={s} value={s}>{s}x</option>)}</select>
        {item.kind === 'video' && <button type="button" className="btn-mini" onClick={() => ref.current?.requestFullscreen?.()}>{t('media.fullscreen')}</button>}
        {onMini && <button type="button" className="btn-mini" onClick={() => { ref.current?.pause(); onMini(ref.current?.currentTime ?? 0); }}>{t('media.mini')}</button>}
      </div>
    </div>
  );
}

export function MediaPlayer({ item }: { item: MediaItem }) {
  return <Player item={item} onMini={(time) => setMini({ ...item, time })} />;
}

/** Shell-level host so the mini player survives page changes (Q118). */
export function MiniPlayerHost() {
  const m = useMini();
  if (!m) return null;
  return <div className="rmp-host"><Player item={m} startAt={m.time} compact onClose={() => setMini(null)} /></div>;
}
