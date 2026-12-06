import { asset } from '../config/build';
import { useEffect, useRef } from 'react';
import { usePrefs } from '../app/prefs';
import { playSound } from '../app/sound';
import type { MessageKey } from '../i18n';

/** Greeting from the device's local time. */
export function greetingKey(hour: number): MessageKey {
  if (hour >= 5 && hour < 11) return 'greet.morning';
  if (hour >= 11 && hour < 17) return 'greet.day';
  if (hour >= 17 && hour < 23) return 'greet.evening';
  return 'greet.night';
}

/**
 * Brief startup screen (≈2.4 s, 1.2 s with reduced motion). It is not a fake loading bar: the site is already usable
 * behind it. Skippable by button, click, Esc/Enter/Space. Sound plays only if the user enabled sound earlier AND the
 * browser allows it (no autoplay workaround).
 */
export function Startup({ onDone }: { onDone: () => void }) {
  const { t, prefs, reducedMotion } = usePrefs();
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    btn.current?.focus();
    playSound('startup', prefs.sound, prefs.volume);
    const id = window.setTimeout(onDone, reducedMotion ? 1200 : 2400);
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onDone(); } };
    window.addEventListener('keydown', key);
    return () => { window.clearTimeout(id); window.removeEventListener('keydown', key); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const greet = t(greetingKey(new Date().getHours()));
  return (
    <div className="startup" role="dialog" aria-modal="true" aria-label={t('startup.label')} onClick={onDone}>
      <div className="startup-inner">
        <img className="startup-logo" src={asset("/brand/rasco-primary-square.jpg")} alt="TEAM RASCO" width={1536} height={1536} />
        <p className="startup-greet">{greet}</p>
        <p className="startup-welcome">{t('startup.welcome')}</p>
        <p className="startup-slogan" lang="en">MAKE WORLDS. MOVE PEOPLE.</p>
        <div className="startup-bar" aria-hidden="true"><span /></div>
      </div>
      <button ref={btn} type="button" className="startup-skip" onClick={(e) => { e.stopPropagation(); onDone(); }}>{t('startup.skip')}</button>
    </div>
  );
}
