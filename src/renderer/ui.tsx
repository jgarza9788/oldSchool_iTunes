import type { ComponentChildren, JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Track } from '../core';
import { coverFromFile } from './covers';
import { artUrl, clearCover, hasOwnCover, isLiked, notify, setCover, toggleLike } from './state';

/* ---------------------------------------------------------------- icons */

const PATHS: Record<string, string> = {
  play: 'M8 5v14l11-7z',
  pause: 'M6 5h4v14H6zM14 5h4v14h-4z',
  next: 'M3 6l8.5 6L3 18zM12 6l8.5 6L12 18z',
  prev: 'M21 6l-8.5 6 8.5 6zM12 6l-8.5 6 8.5 6z',
  shuffle: 'M10.6 9.2L5.4 4 4 5.4l5.2 5.2 1.4-1.4zM14.5 4l2.05 2.05L4 18.6 5.4 20 17.95 7.45 20 9.5V4h-5.5zM14.8 13.4l-1.4 1.4 3.15 3.15L14.5 20H20v-5.5l-2.05 2.05-3.15-3.15z',
  repeat: 'M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4z',
  volume: 'M3 9v6h4l5 5V4L7 9H3zm13.5 3A4.5 4.5 0 0 0 14 8v8a4.5 4.5 0 0 0 2.5-4z',
  quiet: 'M7 9v6h4l5 5V4l-5 5H7z',
  list: 'M3 13h2v-2H3v2zm0 4h2v-2H3v2zm0-8h2V7H3v2zm4 4h14v-2H7v2zm0 4h14v-2H7v2zM7 7v2h14V7H7z',
  grid: 'M3 3h5v5H3zm7 0h5v5h-5zm7 0h4v5h-4zM3 10h5v5H3zm7 0h5v5h-5zm7 0h4v5h-4zM3 17h5v4H3zm7 0h5v4h-5zm7 0h4v4h-4z',
  coverflow: 'M8 5h8v14H8zM2 7l4 1.5v7L2 17zM22 7l-4 1.5v7l4 1.5z',
  browse: 'M12 5C7 5 2.7 8.1 1 12c1.7 3.9 6 7 11 7s9.3-3.1 11-7c-1.7-3.9-6-7-11-7zm0 11a4 4 0 1 1 0-8 4 4 0 0 1 0 8zm0-6a2 2 0 1 0 0 4 2 2 0 0 0 0-4z',
  plus: 'M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z',
  close: 'M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z',
  back: 'M15.4 7.4L14 6l-6 6 6 6 1.4-1.4L10.8 12z',
  forward: 'M8.6 16.6L10 18l6-6-6-6-1.4 1.4 4.6 4.6z',
  heart: 'M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z',
  'heart-o': 'M16.5 3c-1.74 0-3.41.81-4.5 2.09C10.91 3.81 9.24 3 7.5 3 4.42 3 2 5.42 2 8.5c0 3.78 3.4 6.86 8.55 11.54L12 21.35l1.45-1.32C18.6 15.36 22 12.28 22 8.5 22 5.42 19.58 3 16.5 3zm-4.4 15.55l-.1.1-.1-.1C7.14 14.24 4 11.39 4 8.5 4 6.5 5.5 5 7.5 5c1.54 0 3.04.99 3.57 2.36h1.87C13.46 5.99 14.96 5 16.5 5c2 0 3.5 1.5 3.5 3.5 0 2.89-3.14 5.74-7.9 10.05z',
  search: 'M15.5 14h-.79l-.28-.27A6.47 6.47 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z',
  note: 'M12 3v10.55A4 4 0 1 0 14 17V7h4V3h-6z',
  playlist: 'M15 6H3v2h12V6zm0 4H3v2h12v-2zM3 16h8v-2H3v2zM17 6v8.18A3 3 0 1 0 19 17V8h3V6h-5z',
  clock: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm1 11H7v-2h4V6h2v7z',
  recent: 'M4 4h16v4H4zm0 6h16v10H4zm7 2v2H9v2h2v2h2v-2h2v-2h-2v-2z',
  genius: 'M12 2l2.2 7.8L22 12l-7.8 2.2L12 22l-2.2-7.8L2 12l7.8-2.2z',
  gear: 'M19.4 13c.04-.32.06-.66.06-1s-.02-.68-.07-1l2.11-1.65a.5.5 0 0 0 .12-.64l-2-3.46a.5.5 0 0 0-.61-.22l-2.49 1a7.3 7.3 0 0 0-1.69-.98l-.38-2.65A.49.49 0 0 0 14 2h-4a.49.49 0 0 0-.49.42l-.38 2.65c-.61.25-1.17.59-1.69.98l-2.49-1a.5.5 0 0 0-.61.22l-2 3.46a.49.49 0 0 0 .12.64L4.57 11c-.05.32-.07.66-.07 1s.02.68.07 1l-2.11 1.65a.5.5 0 0 0-.12.64l2 3.46c.12.22.39.3.61.22l2.49-1c.52.4 1.08.73 1.69.98l.38 2.65c.04.24.25.42.49.42h4c.25 0 .46-.18.49-.42l.38-2.65a7.3 7.3 0 0 0 1.69-.98l2.49 1c.23.08.49 0 .61-.22l2-3.46a.5.5 0 0 0-.12-.64zM12 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7z',
  mini: 'M3 5h18v14H3V5zm2 2v10h14V7H5zm6 5h7v4h-7z',
  expand: 'M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z',
  queue: 'M4 6h16v2H4zm0 5h10v2H4zm0 5h10v2H4zm12-5l5 3.5-5 3.5z',
};

export function Icon({ name, size = 16 }: { name: keyof typeof PATHS | string; size?: number }): JSX.Element {
  return (
    <svg class="icon" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d={PATHS[name] ?? ''} fill="currentColor" />
    </svg>
  );
}

export function LikeButton({ track, size = 13 }: { track: Track; size?: number }): JSX.Element {
  const on = isLiked(track);
  return (
    <button
      class={`like ${on ? 'on' : ''}`}
      title={on ? 'Remove love' : 'Love'}
      aria-pressed={on}
      onClick={(e) => {
        e.stopPropagation();
        void toggleLike(track);
      }}
      onDblClick={(e) => e.stopPropagation()}
    >
      <Icon name={on ? 'heart' : 'heart-o'} size={size} />
    </button>
  );
}

/* ---------------------------------------------------------------- hooks */

export interface Async<T> {
  data?: T;
  error?: string;
  loading: boolean;
  reload(): void;
}

const sameDeps = (a: unknown[], b: unknown[]): boolean => a.length === b.length && a.every((v, i) => Object.is(v, b[i]));

/**
 * Run `fn` whenever `deps` change; replies for older deps are ignored. By default the previous result stays on
 * screen while the next loads; pass `keepPrevious: false` where showing it under the new selection would mislead.
 */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[], { keepPrevious = true } = {}): Async<T> {
  const [state, setState] = useState<{ data?: T; error?: string; loading: boolean; deps: unknown[] }>({ loading: true, deps });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    setState((s) => ({ data: keepPrevious || sameDeps(s.deps, deps) ? s.data : undefined, loading: true, deps }));
    // the executor turns a synchronous throw (e.g. a removed server) into a rejection too
    new Promise<T>((resolve) => resolve(fn())).then(
      (data) => alive && setState({ data, loading: false, deps }),
      (e: Error) => alive && setState({ error: e.message || String(e), loading: false, deps }),
    );
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);
  const current: { data?: T; error?: string; loading: boolean } = keepPrevious || sameDeps(state.deps, deps) ? state : { loading: true };
  return { data: current.data, error: current.error, loading: current.loading, reload: () => setTick((t) => t + 1) };
}

export function Await<T>({ state, children }: { state: Async<T>; children: (data: T) => ComponentChildren }): JSX.Element {
  if (state.error) {
    return (
      <div class="status error">
        <div>{state.error}</div>
        <button class="btn" onClick={state.reload}>
          Try Again
        </button>
      </div>
    );
  }
  if (state.data === undefined) return <div class="status">Loading…</div>;
  return <>{children(state.data)}</>;
}

/* ---------------------------------------------------------------- art */

export function hueOf(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h % 360;
}

export function Art(props: { src: string; id?: string; size?: number; label: string; class?: string; onClick?: () => void }): JSX.Element {
  const url = artUrl(props.src, props.id, props.size ?? 300);
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [url]);
  if (!url || failed) {
    return (
      <div class={`art art-ph ${props.class ?? ''}`} style={{ '--h': hueOf(props.label) } as JSX.CSSProperties} onClick={props.onClick}>
        <span>{props.label.trim().charAt(0).toUpperCase()}</span>
      </div>
    );
  }
  return <img class={`art ${props.class ?? ''}`} src={url} alt="" loading="lazy" decoding="async" draggable={false} onError={() => setFailed(true)} onClick={props.onClick} />;
}

/** Replace a cover on this computer (the server is not changed), or put the original back. */
export function ArtworkButtons({ src, id }: { src: string; id: string | undefined }): JSX.Element | null {
  const input = useRef<HTMLInputElement>(null);
  if (!id) return null;
  return (
    <>
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        onChange={async (e) => {
          const el = e.target as HTMLInputElement;
          const file = el.files?.[0];
          el.value = '';
          if (!file) return;
          try {
            setCover(src, id, await coverFromFile(file));
            notify('Artwork changed on this computer');
          } catch (err) {
            notify((err as Error).message, 'error');
          }
        }}
      />
      <button class="btn" title="Use your own image (stays on this computer)" onClick={() => input.current?.click()}>
        Change Artwork…
      </button>
      {hasOwnCover(src, id) && (
        <button class="btn" onClick={() => clearCover(src, id)}>
          Reset Artwork
        </button>
      )}
    </>
  );
}

/* ---------------------------------------------------------------- drag and drop */

/** Songs being dragged right now (a drag can't carry objects between handlers, so it is kept here). */
let dragged: Track[] = [];

export function dragProps(tracks: () => Track[]): JSX.HTMLAttributes<HTMLDivElement> {
  return {
    draggable: true,
    onDragStart: (e) => {
      dragged = tracks();
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = 'copy';
        e.dataTransfer.setData('text/plain', dragged.map((t) => `${t.title} - ${t.artist}`).join('\n'));
      }
    },
    onDragEnd: () => {
      dragged = [];
    },
  } as JSX.HTMLAttributes<HTMLDivElement>;
}

/** Make an element accept dragged songs. `over` is true while one hovers above it. */
export function useDropZone(onDrop: (tracks: Track[]) => void): { over: boolean; props: JSX.HTMLAttributes<HTMLDivElement> } {
  const [over, setOver] = useState(false);
  return {
    over,
    props: {
      onDragOver: (e) => {
        if (dragged.length === 0) return;
        e.preventDefault();
        setOver(true);
      },
      onDragLeave: () => setOver(false),
      onDrop: (e) => {
        e.preventDefault();
        setOver(false);
        const tracks = dragged;
        dragged = [];
        if (tracks.length > 0) onDrop(tracks);
      },
    } as JSX.HTMLAttributes<HTMLDivElement>,
  };
}
