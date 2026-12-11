import { signal } from '@preact/signals';
import type { Track } from '../../core';
import { hashFor, parseHash, type Route } from '../route';

export { hashFor, parseHash, type Route } from '../route';

/* ------------------------------------------------------------------ routing */

export const route = signal<Route>(parseHash(location.hash));
const applyHash = (): void => {
  route.value = parseHash(location.hash);
  menu.value = null;
};
window.addEventListener('hashchange', applyHash);
export const go = (r: Route): void => {
  location.hash = hashFor(r);
};

/* ------------------------------------------------------------------ window-wide UI */

export const toast = signal<{ msg: string; kind: 'info' | 'error' } | null>(null);
let toastTimer: number | undefined;

export function notify(msg: string, kind: 'info' | 'error' = 'info'): void {
  toast.value = { msg, kind };
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (toast.value = null), kind === 'error' ? 6000 : 3000);
}

/** The song context menu, when open. */
export const menu = signal<{ x: number; y: number; tracks: Track[]; list: Track[]; index: number } | null>(null);
/** The "new playlist" sheet, when open (the songs it will hold). */
export const newPlaylist = signal<{ src: string; tracks: Track[] } | null>(null);
/** The Artist / Album column browser (versions that have one). */
export const browser = signal(true);
/** What the bar at the bottom says about the list on screen. */
export const statusText = signal('');
