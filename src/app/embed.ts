// In-site windows (src/ui/Windows.tsx) show a page in a frame of the same site. The frame is recognised by its name, which
// stays the same while the visitor moves around inside it.
import { SINGLE } from '../config/build';
export const WINDOW_NAME = /^rasco-window-[a-z0-9]+$/;
export const EMBEDDED = typeof window !== 'undefined' && !SINGLE && WINDOW_NAME.test(window.name) && window.parent !== window && (() => { try { return window.parent.location.origin === window.location.origin; } catch { return false; } })();
/** frame → main screen */
export type FrameMessage = { type: 'rasco-frame'; path: string; title: string; back: boolean; forward: boolean } | { type: 'rasco-frame-focus' };
/** main screen → frame */
export type HostMessage = { type: 'rasco-go'; dir: 'back' | 'forward' };
