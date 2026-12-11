import { DEFAULT_SETTINGS, type Http, type Settings, type SourceConfig } from '../core';

/** What the preload script exposes (see src/main/preload.ts). */
export interface Bridge {
  platform: string;
  loadSettings(): Promise<Settings>;
  /** Leave `covers` out when they have not changed. */
  saveSettings(s: Omit<Settings, 'covers'> & Partial<Pick<Settings, 'covers'>>): Promise<void>;
  http: Http;
  setMini(on: boolean): Promise<void>;
  minimize(): Promise<void>;
  toggleMaximize(): Promise<boolean>;
  close(): Promise<void>;
  isMaximized(): Promise<boolean>;
  /** Returns the unsubscribe function. */
  onMaximized(cb: (maximized: boolean) => void): () => void;
}

declare global {
  interface Window {
    tunes?: Bridge;
  }
}

export const isElectron = typeof window !== 'undefined' && !!window.tunes;

const DEMO_CONFIG: SourceConfig = { id: 'demo', kind: 'demo', name: 'Demo library', url: 'demo://local', username: 'demo' };

/**
 * In Electron this is the real IPC bridge. In a plain browser (used for design screenshots and
 * quick UI iteration) it falls back to in-memory settings seeded with the offline demo library.
 */
export function getBridge(): Bridge {
  if (window.tunes) return window.tunes;
  let mem: Settings = { ...DEFAULT_SETTINGS, sources: [DEMO_CONFIG], activeSourceId: 'demo' };
  return {
    platform: 'browser',
    loadSettings: async () => mem,
    saveSettings: async (s) => {
      mem = { ...s, covers: s.covers ?? mem.covers };
    },
    http: async () => {
      throw new Error('Network access needs the desktop app');
    },
    setMini: async () => {},
    minimize: async () => {},
    toggleMaximize: async () => false,
    close: async () => {},
    isMaximized: async () => false,
    onMaximized: () => () => {},
  };
}

export { DEMO_CONFIG };
