import { useEffect, useRef } from 'react';
import { usePrefs } from '../app/prefs';

/**
 * Site-only custom cursor (REV.02 Q39): a mouse-shaped pointer whose left / right half lights up while the left /
 * right button is held (both when both are held). Pure DOM overlay — no OS changes, no cursor files. It never calls
 * preventDefault, so the standard context menu, text selection and links behave normally. Button state is derived from
 * PointerEvent.buttons on every event and reset on pointerup/cancel, blur, visibility change and contextmenu, so a
 * glow cannot get stuck. Disabled for touch/pen (coarse pointers), in Lite mode and when the user turns it off.
 */
export function CustomCursor() {
  const { prefs } = usePrefs();
  const ref = useRef<HTMLDivElement>(null);
  const enabled = prefs.cursor && prefs.perf !== 'lite';

  useEffect(() => {
    const fine = window.matchMedia?.('(pointer: fine)').matches ?? false;
    const root = document.documentElement;
    if (!enabled || !fine) { root.classList.remove('rc-cursor'); return; }
    root.classList.add('rc-cursor');
    const el = ref.current!;
    let raf = 0, x = -100, y = -100;
    const paint = () => { raf = 0; el.style.transform = `translate(${x - 3}px, ${y - 2}px)`; };
    const setButtons = (b: number) => { el.dataset.l = b & 1 ? '1' : '0'; el.dataset.r = b & 2 ? '1' : '0'; };
    const move = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') { el.dataset.visible = '0'; return; }
      x = e.clientX; y = e.clientY; el.dataset.visible = '1';
      setButtons(e.buttons);
      root.style.setProperty('--mx', `${Math.round((x / window.innerWidth) * 100)}%`);
      if (!raf) raf = requestAnimationFrame(paint);
    };
    const reset = () => setButtons(0);
    const leave = () => { el.dataset.visible = '0'; reset(); };
    // contextmenu: the menu swallows the pointerup, so clear the right glow shortly after it opens
    const ctx = () => window.setTimeout(reset, 120);
    window.addEventListener('pointermove', move, { passive: true });
    window.addEventListener('pointerdown', move, { passive: true });
    window.addEventListener('pointerup', move, { passive: true });
    window.addEventListener('pointercancel', reset);
    window.addEventListener('contextmenu', ctx);
    window.addEventListener('blur', reset);
    document.addEventListener('visibilitychange', reset);
    document.documentElement.addEventListener('pointerleave', leave);
    return () => {
      root.classList.remove('rc-cursor');
      cancelAnimationFrame(raf);
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerdown', move); window.removeEventListener('pointerup', move);
      window.removeEventListener('pointercancel', reset); window.removeEventListener('contextmenu', ctx); window.removeEventListener('blur', reset);
      document.removeEventListener('visibilitychange', reset); document.documentElement.removeEventListener('pointerleave', leave);
    };
  }, [enabled]);

  if (!enabled) return null;
  return (
    <div ref={ref} className="rc-pointer" aria-hidden="true" data-visible="0" data-l="0" data-r="0">
      <svg viewBox="0 0 26 34">
        {/* original pointer: arrow tip plus a small mouse whose left / right button half lights up */}
        <path className="body" d="M1 1 L1 19 L5.5 14.8 L8.6 21.5 L11.4 20.2 L8.4 13.6 L14 13.6 Z" />
        <rect className="body" x="13" y="17" width="11" height="16" rx="5.5" />
        <path className="btn-l" d="M18.5 17.8 L18.5 24 L13.8 24 L13.8 22.6 A4.7 4.7 0 0 1 18.5 17.8 Z" />
        <path className="btn-r" d="M18.5 17.8 L18.5 24 L23.2 24 L23.2 22.6 A4.7 4.7 0 0 0 18.5 17.8 Z" />
        <line x1="18.5" y1="17.5" x2="18.5" y2="24" stroke="currentColor" strokeWidth="0.8" opacity=".5" />
      </svg>
    </div>
  );
}
