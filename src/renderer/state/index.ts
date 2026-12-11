/** App state. Views import from here; the modules beside it split it by concern. */
export * from './nav';
export * from './settings';
export * from './library';
export * from './player';

import { APPEARANCES, LIBRARY_VIEWS, SKIN_IDS } from '../../core';
import { isElectron, getBridge } from '../bridge';
import { instances, buildInstances, requireSource } from './library';
import { ready, settings, update, adoptSettings, setSkin, setAppearance, setView } from './settings';
import { player, playTracks, seek, initMediaSession, restorePlayer, pausePlayback } from './player';

const bridge = getBridge();

/* ------------------------------------------------------------------ init */

/** A little listening history for the offline/browser preview so "Recently Played" isn't empty. */
async function seedPreview(): Promise<void> {
  const s = instances.get('demo');
  if (!s) return;
  const tracks = await s.getTracks({ limit: 12 });
  update((st) => {
    st.recent = tracks;
  });
}

export async function init(): Promise<void> {
  initMediaSession();
  const loaded = await bridge.loadSettings();
  adoptSettings(loaded);
  buildInstances();
  restorePlayer(loaded);

  if (!isElectron) {
    // preview only (screenshots and UI checks)
    const q = new URLSearchParams(location.search);
    const skin = SKIN_IDS.find((x) => x === q.get('skin'));
    if (skin) setSkin(skin);
    const theme = APPEARANCES.find((x) => x === q.get('theme'));
    if (theme) setAppearance(theme);
    const view = LIBRARY_VIEWS.find((x) => x === q.get('view'));
    if (view) setView(view);
    (window as unknown as { __settings?: unknown }).__settings = settings;
    await seedPreview();
    const playAlbumId = q.get('play');
    if (playAlbumId) {
      const { tracks } = await requireSource('demo').getAlbum(playAlbumId);
      playTracks(tracks, 2);
      seek(Number(q.get('seek') ?? 74));
      if (q.get('paused') === '1') pausePlayback();
    }
    if (q.get('mini') === '1') player.mini.value = true;
  }
  ready.value = true;
}
