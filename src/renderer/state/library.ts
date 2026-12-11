import { signal, computed } from '@preact/signals';
import { coverSize, createSource, MAX_COVERS, newId, trimUrl, type MusicSource, type Playlist, type SourceConfig, type Track } from '../../core';
import { DEMO_CONFIG, getBridge } from '../bridge';
import { notify } from './nav';
import { settings, save, update, covers } from './settings';

const bridge = getBridge();

/* ------------------------------------------------------------------ sources */

export const instances = new Map<string, MusicSource>();
const cache = new Map<string, Promise<unknown>>();

export const getSource = (id: string): MusicSource | undefined => instances.get(id);
export const activeConfig = computed<SourceConfig | undefined>(() => {
  const s = settings.value;
  return s.sources.find((x) => x.id === s.activeSourceId) ?? s.sources[0];
});

/** Memoize an expensive library query per source. */
export function cached<T>(key: string, fn: () => Promise<T>): Promise<T> {
  let p = cache.get(key) as Promise<T> | undefined;
  if (!p) {
    p = fn();
    cache.set(key, p);
    p.catch(() => cache.delete(key));
  }
  return p;
}

/** Bumped when playlists change, so the sidebar fetches them again. */
export const playlistsRev = signal(0);

/** Forget memoized queries whose key starts with `prefix` (e.g. after changing a playlist). */
export function invalidate(prefix: string): void {
  if (prefix.startsWith('playlists')) playlistsRev.value++;
  for (const k of [...cache.keys()]) if (k.startsWith(prefix)) cache.delete(k);
}

export function buildInstances(): void {
  for (const cfg of settings.peek().sources) {
    if (!instances.has(cfg.id)) instances.set(cfg.id, createSource(cfg, bridge.http));
  }
}

/** Optimistic like state keyed by `src:id`; overrides `Track.liked` (which only reflects when the track was fetched). */
export const likes = signal<Record<string, boolean>>({});
const likeKey = (t: Pick<Track, 'src' | 'id'>): string => `${t.src}:${t.id}`;
export const isLiked = (t: Track): boolean => likes.value[likeKey(t)] ?? t.liked ?? false;

export async function toggleLike(t: Track): Promise<void> {
  const next = !isLiked(t);
  const k = likeKey(t);
  likes.value = { ...likes.value, [k]: next };
  try {
    await requireSource(t.src).setFavorite(t.id, next);
  } catch (e) {
    likes.value = { ...likes.value, [k]: !next };
    notify(`Could not ${next ? 'like' : 'unlike'} "${t.title}": ${(e as Error).message}`, 'error');
  }
}

export function requireSource(id: string): MusicSource {
  const s = instances.get(id);
  if (!s) throw new Error('That server is no longer configured');
  return s;
}

export function artUrl(srcId: string, imageId: string | undefined, size: number, kind: 'primary' | 'backdrop' = 'primary'): string | undefined {
  // A cover the listener replaced locally wins (reading the signal here re-renders art when it changes).
  if (imageId && kind === 'primary') {
    const own = covers.value[coverKey(srcId, imageId)];
    if (own) return own;
  }
  return instances.get(srcId)?.imageUrl(imageId, coverSize(size), kind);
}

/* ------------------------------------------------------------------ local cover art */

const coverKey = (srcId: string, imageId: string): string => `${srcId}:${imageId}`;
export const hasOwnCover = (srcId: string, imageId: string | undefined): boolean => !!imageId && !!covers.value[coverKey(srcId, imageId)];

/** Replace a cover on this computer only (the server is not touched). `dataUrl` is a small JPEG. */
export function setCover(srcId: string, imageId: string, dataUrl: string): void {
  update((s) => {
    const k = coverKey(srcId, imageId);
    delete s.covers[k]; // re-insert so the oldest overrides are the ones that fall off
    s.covers[k] = dataUrl;
    const keys = Object.keys(s.covers);
    for (const old of keys.slice(0, Math.max(0, keys.length - MAX_COVERS))) delete s.covers[old];
  });
}

export function clearCover(srcId: string, imageId: string): void {
  update((s) => {
    delete s.covers[coverKey(srcId, imageId)];
  });
}

export interface NewSourceInput {
  kind: 'jellyfin' | 'navidrome';
  name: string;
  url: string;
  username: string;
  password: string;
  allowSelfSigned: boolean;
}

export async function addSource(input: NewSourceInput): Promise<void> {
  let url = input.url.trim();
  if (!url) throw new Error('Enter the server address');
  if (!/^https?:\/\//i.test(url)) url = `http://${url}`;
  url = trimUrl(url);
  try {
    new URL(url);
  } catch {
    throw new Error('That does not look like a valid server address');
  }
  if (!input.username.trim()) throw new Error('Enter a username');
  const host = new URL(url).host;
  const config: SourceConfig = {
    id: newId(),
    kind: input.kind,
    name: input.name.trim() || `${input.kind === 'jellyfin' ? 'Jellyfin' : 'Navidrome'} (${host})`,
    url,
    username: input.username.trim(),
    allowSelfSigned: input.allowSelfSigned,
  };
  // Save first: the main process only trusts self-signed certs for hosts present in saved settings.
  const previous = settings.peek();
  await save({ ...previous, sources: [...previous.sources, config] });
  try {
    const inst = createSource(config, bridge.http);
    const signedIn = await inst.connect(input.password);
    instances.set(signedIn.id, inst);
    update((s) => {
      s.sources.push(signedIn);
      s.activeSourceId = s.activeSourceId ?? signedIn.id;
    });
    cache.clear();
  } catch (e) {
    await save(previous);
    throw e;
  }
}

export async function reconnectSource(id: string, password: string): Promise<void> {
  const cfg = settings.peek().sources.find((s) => s.id === id);
  if (!cfg) return;
  const inst = createSource(cfg, bridge.http);
  const signedIn = await inst.connect(password);
  instances.set(id, inst);
  update((s) => {
    const i = s.sources.findIndex((x) => x.id === id);
    if (i >= 0) s.sources[i] = signedIn;
  });
  cache.clear();
}

export function addDemoSource(): void {
  if (settings.peek().sources.some((s) => s.kind === 'demo')) return;
  update((s) => {
    s.sources.push(DEMO_CONFIG);
    s.activeSourceId = s.activeSourceId ?? DEMO_CONFIG.id;
  });
  buildInstances();
}

export function removeSource(id: string): void {
  instances.delete(id);
  cache.clear();
  update((s) => {
    s.sources = s.sources.filter((x) => x.id !== id);
    s.recent = s.recent.filter((t) => t.src !== id);
    if (s.activeSourceId === id) s.activeSourceId = s.sources[0]?.id;
  });
}

export function setActiveSource(id: string): void {
  update((s) => (s.activeSourceId = id));
}

/* ------------------------------------------------------------------ playlists */

export const songs = (n: number): string => `${n} song${n === 1 ? '' : 's'}`;

/** Only tracks from `src` can go into a playlist on `src`. */
function ownTracks(src: string, tracks: Track[]): Track[] {
  const own = tracks.filter((t) => t.src === src);
  if (own.length < tracks.length) notify(`${songs(tracks.length - own.length)} from another server left out`, 'error');
  return own;
}

export async function createPlaylistFrom(src: string, name: string, tracks: Track[]): Promise<Playlist | undefined> {
  const title = name.trim();
  if (!title) {
    notify('Give the playlist a name', 'error');
    return undefined;
  }
  try {
    const own = ownTracks(src, tracks);
    const made = await requireSource(src).createPlaylist(title, own.map((t) => t.id));
    invalidate(`playlists:${src}`);
    notify(`Saved "${title}" (${songs(own.length)})`);
    return made;
  } catch (e) {
    notify(`Could not save the playlist: ${(e as Error).message}`, 'error');
    return undefined;
  }
}

export async function addToPlaylist(playlist: Playlist, tracks: Track[]): Promise<boolean> {
  try {
    const own = ownTracks(playlist.src, tracks);
    if (own.length === 0) return false;
    await requireSource(playlist.src).addToPlaylist(playlist.id, own.map((t) => t.id));
    invalidate(`playlists:${playlist.src}`);
    notify(`Added ${songs(own.length)} to "${playlist.name}"`);
    return true;
  } catch (e) {
    notify(`Could not add to "${playlist.name}": ${(e as Error).message}`, 'error');
    return false;
  }
}
