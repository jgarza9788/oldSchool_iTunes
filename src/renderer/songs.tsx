/** The song table, its context menu and the "new playlist" sheet. */
import type { JSX } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { formatTime, type Track, type TrackSortKey } from '../core';
import { memo } from './memo';
import {
  addToPlaylist,
  cached,
  createPlaylistFrom,
  enqueue,
  go,
  isLiked,
  menu,
  newPlaylist,
  player,
  playGenius,
  playTracks,
  requireSource,
  statusText,
  toggleLike,
} from './state';
import { dragProps, Icon, LikeButton, useAsync } from './ui';

/** "42 songs, 2.6 hours", as the bar at the bottom puts it. */
export function summary(tracks: Track[]): string {
  const sec = tracks.reduce((n, t) => n + t.durationSec, 0);
  const time = sec < 3600 ? `${(sec / 60).toFixed(1)} minutes` : sec < 86400 ? `${(sec / 3600).toFixed(1)} hours` : `${(sec / 86400).toFixed(1)} days`;
  return `${tracks.length} song${tracks.length === 1 ? '' : 's'}, ${time}`;
}

/** Say `text` in the status bar for as long as the caller is on screen. */
export function useStatus(text: string): void {
  useEffect(() => {
    statusText.value = text;
    return () => {
      statusText.value = '';
    };
  }, [text]);
}

type SortProps = { by?: TrackSortKey; desc?: boolean; onSort(key: TrackSortKey): void };

export function SongTable(props: {
  tracks: Track[];
  /** Number rows by track number (album pages), instead of by position. */
  numbered?: boolean;
  /** Hide the artist and album columns (a single album). */
  compact?: boolean;
  sort?: SortProps;
  empty?: string;
}): JSX.Element {
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  const anchor = useRef(0);
  const cur = player.track.value;
  const playing = player.playing.value;
  const tracks = props.tracks;
  // a different list (not just more of the same one) starts with nothing selected
  const head0 = tracks[0]?.id;
  useEffect(() => setSelected(new Set()), [head0, props.sort?.by, props.sort?.desc]);

  if (tracks.length === 0) return <div class="status">{props.empty ?? 'No songs'}</div>;

  const picked = (i: number): Track[] => (selected.has(i) ? tracks.filter((_, n) => selected.has(n)) : [tracks[i] as Track]);

  const select = (i: number, e: MouseEvent): void => {
    if (e.shiftKey) {
      const [a, b] = [Math.min(anchor.current, i), Math.max(anchor.current, i)];
      setSelected(new Set(Array.from({ length: b - a + 1 }, (_, n) => a + n)));
      return;
    }
    anchor.current = i;
    if (e.ctrlKey || e.metaKey) {
      const next = new Set(selected);
      if (!next.delete(i)) next.add(i);
      setSelected(next);
    } else setSelected(new Set([i]));
  };

  const openMenu = (i: number, e: MouseEvent): void => {
    e.preventDefault();
    if (!selected.has(i)) setSelected(new Set([i]));
    menu.value = { x: e.clientX, y: e.clientY, tracks: picked(i), list: tracks, index: i };
  };

  const head = (key: TrackSortKey, label: string, cls: string): JSX.Element => {
    const on = props.sort?.by === key;
    return (
      <button class={`th ${cls} ${on ? 'on' : ''}`} disabled={!props.sort} aria-sort={on ? (props.sort?.desc ? 'descending' : 'ascending') : 'none'} onClick={() => props.sort?.onSort(key)}>
        {label}
        {on && <span class="arrow">{props.sort?.desc ? '▼' : '▲'}</span>}
      </button>
    );
  };

  return (
    <div class={`table ${props.compact ? 'compact' : ''}`} role="grid">
      <div class="tr thead">
        <div class="th c-num" />
        {head('title', 'Name', 'c-title')}
        {head('time', 'Time', 'c-time')}
        {!props.compact && head('artist', 'Artist', 'c-artist')}
        {!props.compact && head('album', 'Album', 'c-album')}
        <div class="th c-love">♥</div>
      </div>
      {tracks.map((t, i) => (
        <Row
          key={`${t.id}-${i}`}
          t={t}
          i={i}
          num={props.numbered ? (t.trackNo ?? i + 1) : i + 1}
          compact={!!props.compact}
          current={cur?.id === t.id && cur.src === t.src}
          audible={cur?.id === t.id && cur.src === t.src && playing}
          selected={selected.has(i)}
          loved={isLiked(t)}
          tracks={tracks}
          picked={picked}
          select={select}
          openMenu={openMenu}
        />
      ))}
    </div>
  );
}

/** Memoized, so starting a song redraws only the rows that changed. */
const Row = memo(function Row(p: {
  t: Track;
  i: number;
  num: number;
  compact: boolean;
  current: boolean;
  audible: boolean;
  selected: boolean;
  loved: boolean;
  tracks: Track[];
  picked(i: number): Track[];
  select(i: number, e: MouseEvent): void;
  openMenu(i: number, e: MouseEvent): void;
}): JSX.Element {
  const { t, i } = p;
  const play = (): void => playTracks(p.tracks, i);
  return (
    <div
      role="row"
      tabIndex={0}
      class={`tr row ${p.current ? 'playing' : ''} ${p.selected ? 'sel' : ''}`}
      {...dragProps(() => p.picked(i))}
      onClick={(e) => p.select(i, e)}
      onDblClick={play}
      onKeyDown={(e) => e.key === 'Enter' && play()}
      onContextMenu={(e) => p.openMenu(i, e)}
    >
      <div class="td c-num">{p.current ? <Icon name={p.audible ? 'volume' : 'quiet'} size={13} /> : p.num}</div>
      <div class="td c-title">{t.title}</div>
      <div class="td c-time">{formatTime(t.durationSec)}</div>
      {!p.compact && <div class="td c-artist">{t.artist}</div>}
      {!p.compact && <div class="td c-album">{t.album}</div>}
      <div class="td c-love">
        <LikeButton track={t} />
      </div>
    </div>
  );
});

/* ---------------------------------------------------------------- context menu */

export function ContextMenu(): JSX.Element | null {
  const m = menu.value;
  const ref = useRef<HTMLDivElement>(null);
  const [sub, setSub] = useState(false);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const open = m !== null;

  useEffect(() => {
    setSub(false);
    if (!open) return;
    const close = (e: Event): void => {
      if (e.type === 'keydown' && (e as KeyboardEvent).key !== 'Escape') return;
      if (e.type === 'mousedown' && ref.current?.contains(e.target as Node)) return;
      menu.value = null;
    };
    for (const type of ['mousedown', 'keydown', 'resize']) window.addEventListener(type, close);
    return () => {
      for (const type of ['mousedown', 'keydown', 'resize']) window.removeEventListener(type, close);
    };
  }, [open]);

  // keep the menu inside the window
  useLayoutEffect(() => {
    const box = ref.current;
    if (!m || !box) return;
    setPos({ x: Math.max(4, Math.min(m.x, window.innerWidth - box.offsetWidth - 4)), y: Math.max(4, Math.min(m.y, window.innerHeight - box.offsetHeight - 4)) });
  }, [m, sub]);

  if (!m) return null;
  const first = m.tracks[0] as Track;
  const one = m.tracks.length === 1;
  const item = (label: string, run: () => void): JSX.Element => (
    <button
      role="menuitem"
      onClick={() => {
        menu.value = null;
        run();
      }}
    >
      {label}
    </button>
  );
  const loved = isLiked(first);

  return (
    <div ref={ref} class="menu" role="menu" style={{ left: `${pos.x}px`, top: `${pos.y}px` }}>
      {item(one ? `Play “${first.title}”` : `Play ${m.tracks.length} Songs`, () => (one ? playTracks(m.list, m.index) : playTracks(m.tracks, 0)))}
      {item('Play Next', () => enqueue(m.tracks, true))}
      {item('Add to Up Next', () => enqueue(m.tracks))}
      <hr />
      {item('Start Genius', () => void playGenius({ kind: 'track', src: first.src, id: first.id, title: first.title, imageId: first.imageId }, first))}
      {item(loved ? 'Remove Love' : 'Love', () => m.tracks.filter((t) => isLiked(t) === loved).forEach((t) => void toggleLike(t)))}
      <hr />
      <button role="menuitem" class="has-sub" aria-expanded={sub} onClick={() => setSub(!sub)}>
        Add to Playlist <span>{sub ? '▾' : '▸'}</span>
      </button>
      {sub && <PlaylistChoices tracks={m.tracks} />}
      {one && (first.albumId || first.artistId) && <hr />}
      {one && first.albumId && item('Go to Album', () => go({ name: 'album', src: first.src, id: first.albumId as string }))}
      {one && first.artistId && item('Go to Artist', () => go({ name: 'artist', src: first.src, id: first.artistId as string }))}
    </div>
  );
}

function PlaylistChoices({ tracks }: { tracks: Track[] }): JSX.Element {
  const src = tracks[0]?.src ?? '';
  const lists = useAsync(() => cached(`playlists:${src}`, () => requireSource(src).getPlaylists()), [src]);
  return (
    <div class="submenu">
      <button
        role="menuitem"
        onClick={() => {
          menu.value = null;
          newPlaylist.value = { src, tracks };
        }}
      >
        New Playlist…
      </button>
      {lists.error && <div class="menu-note">{lists.error}</div>}
      {!lists.error && !lists.data && <div class="menu-note">Loading…</div>}
      {lists.data?.map((p) => (
        <button
          role="menuitem"
          key={p.id}
          onClick={() => {
            menu.value = null;
            void addToPlaylist(p, tracks);
          }}
        >
          {p.name}
        </button>
      ))}
    </div>
  );
}

/* ---------------------------------------------------------------- new playlist */

export function NewPlaylistSheet(): JSX.Element | null {
  const req = newPlaylist.value;
  if (!req) return null;
  return <Sheet src={req.src} tracks={req.tracks} />;
}

function Sheet({ src, tracks }: { src: string; tracks: Track[] }): JSX.Element {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const close = (): void => {
    newPlaylist.value = null;
  };
  useEffect(() => input.current?.focus(), []);
  return (
    <div class="sheet-back" onKeyDown={(e) => e.key === 'Escape' && close()}>
      <form
        class="sheet"
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy || !name.trim()) return;
          setBusy(true);
          const made = await createPlaylistFrom(src, name, tracks);
          setBusy(false);
          if (made) {
            close();
            go({ name: 'playlist', src: made.src, id: made.id });
          }
        }}
      >
        <label>
          {tracks.length ? `New playlist with ${tracks.length} song${tracks.length === 1 ? '' : 's'}` : 'New playlist'}
          <input ref={input} value={name} placeholder="untitled playlist" onInput={(e) => setName((e.target as HTMLInputElement).value)} />
        </label>
        <div class="sheet-buttons">
          <button type="button" class="btn" onClick={close}>
            Cancel
          </button>
          <button type="submit" class="btn primary" disabled={busy || !name.trim()}>
            Create
          </button>
        </div>
      </form>
    </div>
  );
}
