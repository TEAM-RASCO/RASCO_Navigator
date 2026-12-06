import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import './styles/tokens.css';
import './styles/app.css';

// PWA install prompt: keep the event for the Downloads page's install button.
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  (window as unknown as { __rascoInstall?: Event }).__rascoInstall = e;
  window.dispatchEvent(new CustomEvent('rasco:installable', { detail: e }));
});

// Service worker (production build only). A waiting worker is surfaced in the status bar; the page reloads once the
// new version takes control, so cached shells never stay stale silently.
if ('serviceWorker' in navigator && import.meta.env.PROD && import.meta.env.VITE_SINGLE !== '1') {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL }).then((reg) => {
      const announce = (w: ServiceWorker | null) => { if (w && navigator.serviceWorker.controller) window.dispatchEvent(new CustomEvent('rasco:sw-update', { detail: w })); };
      announce(reg.waiting);
      reg.addEventListener('updatefound', () => {
        const w = reg.installing;
        w?.addEventListener('statechange', () => { if (w.state === 'installed') announce(w); });
      });
      // Q216/Q226: look for a new version on reconnect and every hour; it is applied only after the user agrees
      window.addEventListener('online', () => { void reg.update().catch(() => {}); });
      window.setInterval(() => { if (navigator.onLine) void reg.update().catch(() => {}); }, 3_600_000);
      // Q223: tell the worker the user's media cache limit
      const lim = Number(localStorage.getItem('rasco.cache.mediaMax'));
      if (lim > 0) navigator.serviceWorker.ready.then((r) => r.active?.postMessage({ type: 'SET_LIMITS', media: lim })).catch(() => {});
    }).catch(() => { /* SW unsupported or blocked: site still works online */ });
    // reload only when an existing controller is replaced (user accepted an update), never on the first install
    const hadController = !!navigator.serviceWorker.controller;
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController && !reloaded) { reloaded = true; window.location.reload(); } });
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
