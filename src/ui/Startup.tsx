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
 * Startup sequence (REV.02 Q25/Q26/Q57–59, provisional interpretation in 08 §7): about 5 s, the logo forms from the
 * current theme's material, synchronised with the startup sound S01. No skip button (Q58), but reduced motion / Lite
 * shorten it to a static 1.2 s screen and the "never" setting turns it off (Q62). Esc/Enter still close it so keyboard
 * and screen-reader users are never trapped (accessibility takes priority over Q58). It is not a fake loading bar:
 * the site is already usable behind it.
 */
export const STARTUP_MS = 5000;
export function Startup({ onDone }: { onDone: () => void }) {
  const { t, prefs, reducedMotion } = usePrefs();
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    btn.current?.focus();
    playSound('startup', prefs.sound, prefs.volume);
    const id = window.setTimeout(onDone, reducedMotion ? 1200 : STARTUP_MS);
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onDone(); } };
    window.addEventListener('keydown', key);
    return () => { window.clearTimeout(id); window.removeEventListener('keydown', key); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const greet = t(greetingKey(new Date().getHours()));
  return (
    <div className="startup" role="dialog" aria-modal="true" aria-label={t('startup.label')} data-theme-material={prefs.theme}>
      <div className="startup-inner">
        <div className="startup-forge" aria-hidden="true"><span /><span /><span /><span /></div>
        <img className="startup-logo" src={asset("/brand/rasco-primary-square.jpg")} alt="TEAM RASCO" width={1536} height={1536} />
        <p className="startup-greet">{greet}</p>
        <p className="startup-welcome">{t('startup.welcome')}</p>
        <p className="startup-slogan" lang="en">MAKE WORLDS. MOVE PEOPLE.</p>
        <div className="startup-bar" aria-hidden="true"><span /></div>
      </div>
      <button ref={btn} type="button" className="sr-only" onClick={onDone}>{t('startup.skip')}</button>
    </div>
  );
}
