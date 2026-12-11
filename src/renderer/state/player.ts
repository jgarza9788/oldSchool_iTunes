import { signal } from '@preact/signals';
import { buildLikesMix, buildSmartMix, coverSize, PlaybackQueue, pushRecent, recordFinish, recordSkip, skipScore, type Playlist, type RepeatMode, type Seed, type Settings, type Track } from '../../core';
import { Engine } from '../engine';
import { notify } from './nav';
import { instances, requireSource, artUrl, createPlaylistFrom } from './library';
import { settings, update } from './settings';
import { getBridge } from '../bridge';

const bridge = getBridge();

/* ------------------------------------------------------------------ player */

export const player = {
  track: signal<Track | undefined>(undefined),
  playing: signal(false),
  position: signal(0),
  duration: signal(0),
  queue: signal<Track[]>([]),
  index: signal(-1),
  shuffle: signal(false),
  repeat: signal<RepeatMode>('off'),
  volume: signal(0.8),
  mini: signal(false),
  loading: signal(false),
};

export const queue = new PlaybackQueue();
let errorSkips = 0;
/** The pending skip after an unplayable track; cancelled when any track is started. */
let errorSkipTimer: number | undefined;

export const audioPlaying = (): boolean => engine.isPlaying();
/** Spectrum bars (0..1, low to high frequency) for the control-bar visualizer. */
export const audioSpectrum = (count: number): number[] => engine.spectrum(count);

const engine = new Engine({
  time: (p, d) => {
    player.position.value = p;
    player.duration.value = d;
    if (p > 0) {
      player.loading.value = false;
      errorSkips = 0;
    }
  },
  state: (playing) => (player.playing.value = playing),
  ended: () => {
    const done = player.track.peek();
    if (done && skipScore(settings.peek().taste, done) > 0) update((s) => recordFinish(s.taste, done));
    const t = queue.next(true);
    syncQueue();
    if (t) startTrack(t);
    else {
      player.playing.value = false;
      player.position.value = 0;
    }
  },
  error: (msg) => {
    player.loading.value = false;
    const t = player.track.peek();
    notify(`${t ? `"${t.title}": ` : ''}${msg}`, 'error');
    // Skip unplayable tracks, but give up after a few in a row so a dead server doesn't spin.
    if (++errorSkips <= 3 && queue.next(false)) {
      syncQueue();
      const n = queue.current;
      window.clearTimeout(errorSkipTimer);
      if (n) errorSkipTimer = window.setTimeout(() => startTrack(n), 800);
    } else player.playing.value = false;
  },
});

function syncQueue(): void {
  const shown = player.queue.peek();
  // only publish a new array when the songs changed, not when just the position moved
  if (shown.length !== queue.tracks.length || queue.tracks.some((t, i) => t !== shown[i])) player.queue.value = queue.tracks.slice();
  player.index.value = queue.currentIndex;
}

function startTrack(t: Track): void {
  window.clearTimeout(errorSkipTimer);
  const source = instances.get(t.src);
  player.track.value = t;
  player.position.value = 0;
  player.duration.value = t.durationSec;
  player.loading.value = true;
  try {
    if (!source) throw new Error('Server not available');
    engine.load(source.streamUrl(t), t.durationSec);
  } catch (e) {
    notify((e as Error).message, 'error');
    player.loading.value = false;
  }
  update((s) => pushRecent(s, t));
  updateMediaSession(t);
}

export function playTracks(tracks: Track[], start = 0, opts: { shuffle?: boolean } = {}): void {
  if (tracks.length === 0) {
    notify('Nothing to play', 'error');
    return;
  }
  if (opts.shuffle !== undefined && opts.shuffle !== queue.shuffle) {
    queue.setShuffle(opts.shuffle);
    player.shuffle.value = opts.shuffle;
    update((s) => (s.shuffle = opts.shuffle as boolean));
  }
  const first = queue.set(tracks, start);
  syncQueue();
  if (first) startTrack(first);
}

export function enqueue(tracks: Track[], next = false): void {
  if (tracks.length === 0) return;
  const wasEmpty = queue.length === 0;
  if (next) queue.playNext(tracks);
  else queue.enqueue(tracks);
  syncQueue();
  if (wasEmpty && queue.current) startTrack(queue.current);
  notify(next ? 'Playing next' : `Added ${tracks.length === 1 ? 'song' : `${tracks.length} songs`} to Up Next`);
}

export function jumpTo(i: number): void {
  const t = queue.jump(i);
  syncQueue();
  if (t) startTrack(t);
}

export function removeFromQueue(i: number): void {
  queue.remove(i);
  syncQueue();
}

export function togglePlay(): void {
  if (!player.track.peek()) {
    const q = queue.current;
    if (q) startTrack(q);
    return;
  }
  if (player.playing.peek()) engine.pause();
  else engine.play();
}

/** Skipped early (not an error skip, not the end of the song): Smart DJ remembers it. */
function noteSkip(): void {
  const cur = player.track.peek();
  if (!cur) return;
  const dur = player.duration.peek() || cur.durationSec || 60;
  if (player.position.peek() < Math.min(30, dur * 0.5)) update((s) => recordSkip(s.taste, cur));
}

export function nextTrack(): void {
  noteSkip();
  const t = queue.next(false);
  syncQueue();
  if (t) startTrack(t);
}

export function prevTrack(): void {
  if (player.position.peek() > 3) {
    engine.seek(0);
    return;
  }
  const t = queue.previous();
  syncQueue();
  if (t) startTrack(t);
}

export function seek(sec: number): void {
  engine.seek(sec);
  player.position.value = sec;
}

/** Live while the slider moves; `saveVolume` stores it once on release. */
export function setVolume(v: number): void {
  engine.setVolume(v);
  player.volume.value = v;
}

export function saveVolume(): void {
  update((s) => (s.volume = player.volume.peek()));
}

export function toggleShuffle(): void {
  queue.setShuffle(!queue.shuffle);
  player.shuffle.value = queue.shuffle;
  syncQueue();
  update((s) => (s.shuffle = queue.shuffle));
}

export function cycleRepeat(): void {
  player.repeat.value = queue.cycleRepeat();
  update((s) => (s.repeat = queue.repeat));
}

export async function setMini(on: boolean): Promise<void> {
  player.mini.value = on;
  await bridge.setMini(on).catch(() => undefined);
}

function updateMediaSession(t: Track): void {
  if (!('mediaSession' in navigator)) return;
  const art = artUrl(t.src, t.imageId, 512);
  navigator.mediaSession.metadata = new MediaMetadata({
    title: t.title,
    artist: t.artist,
    album: t.album,
    artwork: art && /^https?:/.test(art) ? [{ src: art, sizes: `${coverSize(512)}x${coverSize(512)}` }] : [],
  });
}

export function initMediaSession(): void {
  if (!('mediaSession' in navigator)) return;
  const ms = navigator.mediaSession;
  ms.setActionHandler('play', () => engine.play());
  ms.setActionHandler('pause', () => engine.pause());
  ms.setActionHandler('previoustrack', prevTrack);
  ms.setActionHandler('nexttrack', nextTrack);
  ms.setActionHandler('seekto', (d) => d.seekTime !== undefined && seek(d.seekTime));
}

/* ------------------------------------------------------------------ play helpers */

export async function playAlbum(src: string, id: string, opts: { shuffle?: boolean } = {}): Promise<void> {
  try {
    const { tracks } = await requireSource(src).getAlbum(id);
    playTracks(tracks, 0, opts);
  } catch (e) {
    notify((e as Error).message, 'error');
  }
}

export async function playArtist(src: string, id: string, opts: { shuffle?: boolean } = {}): Promise<void> {
  try {
    const s = requireSource(src);
    const { artist, albums } = await s.getArtist(id);
    let tracks: Track[] = [];
    try {
      tracks = await s.getTopTracks(artist, 50);
    } catch {
      /* fall back to albums */
    }
    if (tracks.length < 5) {
      const parts = await Promise.all(albums.slice(0, 6).map((a) => s.getAlbum(a.id).then((r) => r.tracks)));
      tracks = parts.flat();
    }
    playTracks(tracks, 0, { shuffle: opts.shuffle ?? false });
  } catch (e) {
    notify((e as Error).message, 'error');
  }
}

export async function playPlaylist(src: string, id: string, opts: { shuffle?: boolean } = {}): Promise<void> {
  try {
    const { tracks } = await requireSource(src).getPlaylist(id);
    playTracks(tracks, 0, { shuffle: opts.shuffle ?? false });
  } catch (e) {
    notify((e as Error).message, 'error');
  }
}

/* ------------------------------------------------------------------ genius */

/** A mix of songs that go with the seed. */
export async function playGenius(seed: Seed, seedTrack?: Track): Promise<void> {
  try {
    notify(`Genius: building a mix from ${seed.title}…`);
    const tracks = await buildSmartMix(requireSource(seed.src), seed, { limit: 40, seedTrack, taste: settings.peek().taste });
    if (tracks.length === 0) return notify('This server returned no songs for that mix', 'error');
    playTracks(tracks, 0);
  } catch (e) {
    notify((e as Error).message, 'error');
  }
}

/** Genius seeded from the songs you have loved. */
export async function playLovedMix(src: string): Promise<void> {
  try {
    const source = requireSource(src);
    const liked = await source.getLikedTracks(200);
    if (liked.length === 0) return notify('Love a few songs first (the heart next to a song), then try again', 'error');
    notify('Genius: building a mix from your loved songs…');
    playTracks(await buildLikesMix(source, liked, { limit: 40, taste: settings.peek().taste }), 0);
  } catch (e) {
    notify((e as Error).message, 'error');
  }
}

/* ------------------------------------------------------------------ queue to playlist */

/** "What's coming up" (and what has played) as a new playlist, on the server of the current song. */
export async function saveQueueAsPlaylist(name: string): Promise<Playlist | undefined> {
  const tracks = player.queue.peek();
  const src = player.track.peek()?.src ?? tracks[0]?.src;
  if (!src || tracks.length === 0) {
    notify('The queue is empty', 'error');
    return undefined;
  }
  return createPlaylistFrom(src, name, tracks);
}

/* ------------------------------------------------------------------ restore */

export function restorePlayer(s: Settings): void {
  engine.setVolume(s.volume);
  player.volume.value = s.volume;
  queue.shuffle = s.shuffle;
  queue.repeat = s.repeat;
  player.shuffle.value = s.shuffle;
  player.repeat.value = s.repeat;
}

export function pausePlayback(): void {
  engine.pause();
}
