import { signal, computed } from '@preact/signals';
import { applyUpdate, DEFAULT_SETTINGS, type Appearance, type LibraryView, type Settings, type SkinId } from '../../core';
import { getBridge } from '../bridge';
import { notify } from './nav';

const bridge = getBridge();

/* ------------------------------------------------------------------ settings */

export const ready = signal(false);
export const settings = signal<Settings>(DEFAULT_SETTINGS);
/** The covers object the main process already has; they are only sent again when it changes. */
let savedCovers: Settings['covers'] | undefined;
export async function save(s: Settings): Promise<void> {
  const { covers, ...rest } = s;
  await bridge.saveSettings(covers === savedCovers ? rest : s);
  savedCovers = covers;
}

let saveTimer: number | undefined;
function persist(): void {
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    void save(settings.peek()).catch((e: Error) => notify(`Could not save settings: ${e.message}`, 'error'));
  }, 400);
}

export function update(fn: (s: Settings) => void): void {
  const prev = settings.peek();
  settings.value = applyUpdate(prev, fn);
  persist();
}

/* Narrow views of the settings: a component that reads one re-renders only when that part changes. */
export const sources = computed(() => settings.value.sources);
export const covers = computed(() => settings.value.covers);
export const skinId = computed(() => settings.value.skin);
export const libraryView = computed(() => settings.value.view);
export const songSort = computed(() => settings.value.songSort);
export const recent = computed(() => settings.value.recent);

/** Take settings just loaded from disk as current (nothing to save back). */
export function adoptSettings(loaded: Settings): void {
  settings.value = loaded;
  savedCovers = loaded.covers;
  applySkin(loaded.skin);
  applyAppearance(loaded.appearance);
}

function applySkin(id: SkinId): void {
  document.documentElement.dataset.skin = id;
}

export function setSkin(id: SkinId): void {
  update((s) => (s.skin = id));
  applySkin(id);
}

const darkQuery = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : undefined;

function applyAppearance(a: Appearance): void {
  const dark = a === 'dark' || (a === 'system' && !!darkQuery?.matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
}
darkQuery?.addEventListener?.('change', () => applyAppearance(settings.peek().appearance));

export function setAppearance(a: Appearance): void {
  update((s) => (s.appearance = a));
  applyAppearance(a);
}

export function setView(v: LibraryView): void {
  update((s) => (s.view = v));
}
