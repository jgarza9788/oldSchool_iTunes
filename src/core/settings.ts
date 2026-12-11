import { emptyTaste, loadTaste, type Taste } from './taste';
import type { SourceConfig, Track, TrackSort, TrackSortKey } from './types';

/** The iTunes versions the app can look like (11 covers the 11 / 12 flat design). */
export const SKIN_IDS = ['4', '7', '10', '11'] as const;
export type SkinId = (typeof SKIN_IDS)[number];

export const APPEARANCES = ['light', 'dark', 'system'] as const;
export type Appearance = (typeof APPEARANCES)[number];

export const LIBRARY_VIEWS = ['list', 'grid', 'coverflow'] as const;
export type LibraryView = (typeof LIBRARY_VIEWS)[number];

const TRACK_SORT_KEYS: readonly TrackSortKey[] = ['title', 'artist', 'album', 'time'];

export const MAX_RECENT = 50;

/** Locally replaced cover art (`src:imageId` -> JPEG data URL). Kept small: all of it is held in memory. */
export const MAX_COVERS = 60;
export const MAX_COVER_CHARS = 150_000;
const COVER_RE = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/;

export interface Settings {
  version: 1;
  sources: SourceConfig[];
  activeSourceId?: string;
  skin: SkinId;
  /** Light or dark version of the skin; `system` follows the OS. */
  appearance: Appearance;
  /** How the Music library is shown (versions without that view fall back to the list). */
  view: LibraryView;
  songSort: TrackSort;
  /** Recently played songs, newest first. */
  recent: Track[];
  volume: number;
  shuffle: boolean;
  repeat: 'off' | 'all' | 'one';
  covers: Record<string, string>;
  taste: Taste;
}

export const DEFAULT_SETTINGS: Settings = {
  version: 1,
  sources: [],
  skin: '7',
  appearance: 'light',
  view: 'list',
  songSort: { by: 'title' },
  recent: [],
  volume: 0.8,
  shuffle: false,
  repeat: 'off',
  covers: {},
  taste: emptyTaste(),
};

const oneOf = <T extends string>(list: readonly T[], v: unknown, fallback: T): T => ((list as readonly unknown[]).includes(v) ? (v as T) : fallback);

/** Validate persisted JSON; never trust the file shape. */
export function sanitizeSettings(raw: unknown): Settings {
  const s: Settings = { ...DEFAULT_SETTINGS, sources: [], songSort: { by: 'title' }, recent: [], covers: {}, taste: emptyTaste() };
  if (!raw || typeof raw !== 'object') return s;
  const r = raw as Record<string, unknown>;
  if (Array.isArray(r.sources)) {
    s.sources = r.sources.map(sanitizeSource).filter((x): x is SourceConfig => x !== null);
  }
  if (typeof r.activeSourceId === 'string') s.activeSourceId = r.activeSourceId;
  s.skin = oneOf(SKIN_IDS, r.skin, DEFAULT_SETTINGS.skin);
  s.appearance = oneOf(APPEARANCES, r.appearance, DEFAULT_SETTINGS.appearance);
  s.view = oneOf(LIBRARY_VIEWS, r.view, DEFAULT_SETTINGS.view);
  const sort = (r.songSort && typeof r.songSort === 'object' ? r.songSort : {}) as Record<string, unknown>;
  s.songSort = { by: oneOf(TRACK_SORT_KEYS, sort.by, 'title') };
  if (sort.desc === true) s.songSort.desc = true;
  if (Array.isArray(r.recent)) {
    s.recent = r.recent.slice(0, MAX_RECENT).map(sanitizeTrack).filter((x): x is Track => x !== null);
  }
  if (typeof r.volume === 'number' && r.volume >= 0 && r.volume <= 1) s.volume = r.volume;
  if (typeof r.shuffle === 'boolean') s.shuffle = r.shuffle;
  if (r.repeat === 'off' || r.repeat === 'all' || r.repeat === 'one') s.repeat = r.repeat;
  s.covers = loadCovers(r.covers);
  s.taste = loadTaste(r.taste);
  return s;
}

/** Put `t` at the top of the recently played list. */
export function pushRecent(s: Pick<Settings, 'recent'>, t: Track): void {
  const { liked: _liked, ...keep } = t; // like state goes stale; the server is the authority
  s.recent = [keep, ...s.recent.filter((x) => x.id !== t.id || x.src !== t.src)].slice(0, MAX_RECENT);
}

/** True when two plain containers hold the very same entries (by reference), in the same order. */
function sameEntries(a: object, b: object): boolean {
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  return ka.length === kb.length && ka.every((k, i) => k === kb[i] && Object.is((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}

/** `next` unless nothing in it changed, in which case `prev`, so that unchanged branches keep their identity. */
const settle = <T extends object>(prev: T, next: T): T => (sameEntries(prev, next) ? prev : next);

/**
 * Apply `fn` to a copy of the settings. Only containers are copied (never cover images or the items inside lists),
 * and a branch `fn` did not touch is returned as the same object, so views watching it do not re-render.
 * `fn` may add, remove and replace entries, but must not mutate a source or track object in place.
 */
export function applyUpdate(prev: Settings, fn: (draft: Settings) => void): Settings {
  const next: Settings = {
    ...prev,
    sources: prev.sources.slice(),
    recent: prev.recent.slice(),
    covers: { ...prev.covers },
    taste: { skips: { ...prev.taste.skips } },
    songSort: { ...prev.songSort },
  };
  fn(next);
  next.sources = settle(prev.sources, next.sources);
  next.recent = settle(prev.recent, next.recent);
  next.covers = settle(prev.covers, next.covers);
  next.taste = sameEntries(prev.taste.skips, next.taste.skips) ? prev.taste : next.taste;
  next.songSort = settle(prev.songSort, next.songSort);
  return next;
}

function loadCovers(raw: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [k, v] of Object.entries(raw)) {
    if (Object.keys(out).length >= MAX_COVERS) break;
    if (k.length <= 600 && typeof v === 'string' && v.length <= MAX_COVER_CHARS && COVER_RE.test(v)) out[k] = v;
  }
  return out;
}

const str = (v: unknown, max = 512): string | undefined => (typeof v === 'string' && v.length <= max ? v : undefined);

function sanitizeTrack(x: unknown): Track | null {
  if (!x || typeof x !== 'object') return null;
  const r = x as Record<string, unknown>;
  const src = str(r.src, 128);
  const id = str(r.id);
  const title = str(r.title);
  if (!src || !id || title === undefined) return null;
  const out: Track = { src, id, title, artist: str(r.artist) ?? '', album: str(r.album) ?? '', durationSec: typeof r.durationSec === 'number' && r.durationSec >= 0 ? r.durationSec : 0 };
  for (const k of ['artistId', 'albumId', 'imageId', 'container'] as const) {
    const v = str(r[k]);
    if (v) out[k] = v;
  }
  for (const k of ['trackNo', 'discNo'] as const) {
    if (typeof r[k] === 'number') out[k] = r[k] as number;
  }
  return out;
}

/** Keep only known fields with the right types; the URL must be http(s) (or the offline demo). */
function sanitizeSource(x: unknown): SourceConfig | null {
  if (!x || typeof x !== 'object') return null;
  const r = x as Record<string, unknown>;
  const kind = r.kind;
  if (kind !== 'jellyfin' && kind !== 'navidrome' && kind !== 'demo') return null;
  const id = str(r.id, 128);
  const url = str(r.url, 2048);
  if (!id || !url) return null;
  if (kind === 'demo' ? url !== 'demo://local' : !/^https?:\/\/[^\s/]+/i.test(url)) return null;
  const out: SourceConfig = { id, kind, url, name: str(r.name, 200) ?? '', username: str(r.username, 200) ?? '' };
  if (r.allowSelfSigned === true) out.allowSelfSigned = true;
  for (const k of ['token', 'userId', 'salt', 'subsonicToken'] as const) {
    const v = str(r[k], 1024);
    if (v) out[k] = v;
  }
  return out;
}
