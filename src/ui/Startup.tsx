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
 * Startup sequence (REV.02 Q25/Q26/Q57–59): about 5 s. The transparent TEAM RASCO emblem forms from the theme's
 * material, the wordmark is revealed, a light sweep crosses the logo, synchronised with the startup sound S01.
 * It cannot be skipped (owner decision 2026-12-20): no button, no key, no click. Reduced motion keeps the same
 * screen without movement. It is not a fake loading bar: the site is already loaded behind it.
 */
export const STARTUP_MS = 5000;
export function Startup({ onDone }: { onDone: () => void }) {
  const { t, prefs } = usePrefs();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.focus();
    playSound('startup', prefs.sound, prefs.volume);
    const id = window.setTimeout(onDone, STARTUP_MS);
    // swallow keys so nothing behind the screen reacts while it is shown
    const key = (e: KeyboardEvent) => { if (e.key !== 'Tab') e.preventDefault(); };
    window.addEventListener('keydown', key, true);
    return () => { window.clearTimeout(id); window.removeEventListener('keydown', key, true); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const greet = t(greetingKey(new Date().getHours()));
  return (
    <div ref={box} tabIndex={-1} className="startup" role="dialog" aria-modal="true" aria-label={t('startup.label')} aria-busy="true" data-theme-material={prefs.theme}>
      <div className="startup-inner">
        <div className="startup-forge" aria-hidden="true"><span /><span /><span /><span /></div>
        <div className="startup-mark" role="img" aria-label="TEAM RASCO">
          <span className="startup-ring" aria-hidden="true" />
          <img className="startup-emblem" src={asset('/icons/rasco-emblem-light.png')} alt="" width={374} height={477} />
          <img className="startup-word" src={asset('/icons/rasco-wordmark-light.png')} alt="" width={803} height={239} />
          <span className="startup-sweep" aria-hidden="true" />
        </div>
        <p className="startup-greet">{greet}</p>
        <p className="startup-welcome">{t('startup.welcome')}</p>
        <p className="startup-slogan" lang="en">MAKE WORLDS. MOVE PEOPLE.</p>
        <div className="startup-bar" aria-hidden="true"><span /></div>
      </div>
    </div>
  );
}
