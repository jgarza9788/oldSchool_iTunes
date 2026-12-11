/** The window around the music: title bar, toolbar with its display, source list or tabs, status bar, mini player. */
import type { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { formatTime, type LibraryView, type Playlist } from '../core';
import { getBridge } from './bridge';
import { skin } from './skins';
import {
  activeConfig,
  addToPlaylist,
  browser,
  cached,
  cycleRepeat,
  go,
  hashFor,
  libraryView,
  newPlaylist,
  nextTrack,
  player,
  playlistsRev,
  prevTrack,
  requireSource,
  route,
  saveVolume,
  seek,
  setActiveSource,
  setMini,
  setView,
  setVolume,
  sources,
  statusText,
  togglePlay,
  toggleShuffle,
  type Route,
} from './state';
import { Art, Icon, useAsync, useDropZone } from './ui';

/** Our own close / minimize / zoom buttons, drawn the Mac way since the OS window frame is gone. */
export function TrafficLights(): JSX.Element {
  const win = getBridge();
  return (
    <div class={`lights ${skin.value.vertical ? 'vertical' : ''}`}>
      <button class="light close" title="Close" aria-label="Close" onClick={() => void win.close()}>
        ×
      </button>
      <button class="light min" title="Minimize" aria-label="Minimize" onClick={() => void win.minimize()}>
        −
      </button>
      <button class="light zoom" title="Zoom" aria-label="Zoom" onClick={() => void (player.mini.peek() ? setMini(false) : win.toggleMaximize())}>
        +
      </button>
    </div>
  );
}

function Transport(): JSX.Element {
  const playing = player.playing.value;
  return (
    <div class="transport">
      <button class="round prev" title="Previous" onClick={prevTrack}>
        <Icon name="prev" size={13} />
      </button>
      <button class="round play" title={playing ? 'Pause' : 'Play'} onClick={togglePlay}>
        <Icon name={playing ? 'pause' : 'play'} size={18} />
      </button>
      <button class="round next" title="Next" onClick={nextTrack}>
        <Icon name="next" size={13} />
      </button>
    </div>
  );
}

function Volume(): JSX.Element {
  const v = player.volume.value;
  return (
    <div class="volume">
      <Icon name="quiet" size={11} />
      <input
        type="range"
        min={0}
        max={1}
        step={0.01}
        value={v}
        style={{ '--pct': `${v * 100}%` } as JSX.CSSProperties}
        aria-label="Volume"
        onInput={(e) => setVolume(Number((e.target as HTMLInputElement).value))}
        onChange={saveVolume}
      />
      <Icon name="volume" size={12} />
    </div>
  );
}

function Scrubber(): JSX.Element {
  const pos = player.position.value;
  const dur = player.duration.value;
  const [scrub, setScrub] = useState<number | null>(null);
  const shown = scrub ?? pos;
  const pct = dur > 0 ? Math.min(100, (shown / dur) * 100) : 0;
  return (
    <div class="scrubber">
      <span class="time elapsed">{formatTime(shown)}</span>
      <input
        type="range"
        min={0}
        max={Math.max(1, dur)}
        step={0.5}
        value={shown}
        style={{ '--pct': `${pct}%` } as JSX.CSSProperties}
        aria-label="Seek"
        onInput={(e) => setScrub(Number((e.target as HTMLInputElement).value))}
        onChange={(e) => {
          seek(Number((e.target as HTMLInputElement).value));
          setScrub(null);
        }}
      />
      <span class="time remaining">-{formatTime(Math.max(0, dur - shown))}</span>
    </div>
  );
}

function ShuffleRepeat(): JSX.Element {
  const repeat = player.repeat.value;
  return (
    <>
      <button class={`tool shuffle ${player.shuffle.value ? 'on' : ''}`} title="Shuffle" aria-pressed={player.shuffle.value} onClick={toggleShuffle}>
        <Icon name="shuffle" size={14} />
      </button>
      <button class={`tool repeat ${repeat !== 'off' ? 'on' : ''}`} title={`Repeat: ${repeat}`} onClick={cycleRepeat}>
        <Icon name="repeat" size={14} />
        {repeat === 'one' && <b>1</b>}
      </button>
    </>
  );
}

/** The display in the middle of the toolbar. */
function Lcd(): JSX.Element {
  const t = player.track.value;
  const open = (): void => go({ name: 'nowplaying' });
  const flat = skin.value.nav === 'tabs';
  return (
    <div class="lcd">
      {!t ? (
        <div class="lcd-idle">
          <Icon name="note" size={30} />
        </div>
      ) : (
        <>
          {flat && <Art src={t.src} id={t.imageId} label={t.album || t.title} size={100} class="lcd-art" onClick={open} />}
          <div class="lcd-main">
            <button class="lcd-title" title="Now Playing" onClick={open}>
              {t.title}
            </button>
            <div class="lcd-sub">
              {t.artist}
              {t.album && ` — ${t.album}`}
            </div>
            <Scrubber />
          </div>
          {flat && (
            <div class="lcd-modes">
              <ShuffleRepeat />
            </div>
          )}
        </>
      )}
    </div>
  );
}

const VIEW_NAMES: Record<LibraryView, string> = { list: 'List', grid: 'Grid', coverflow: 'Cover Flow' };

function ViewTools(): JSX.Element | null {
  const sk = skin.value;
  if (sk.browser) {
    return (
      <button
        class={`tool browse ${browser.value ? 'on' : ''}`}
        title="Browse by artist and album"
        aria-pressed={browser.value}
        onClick={() => {
          browser.value = route.peek().name === 'songs' ? !browser.value : true;
          go({ name: 'songs' });
        }}
      >
        <Icon name="browse" size={18} />
      </button>
    );
  }
  if (sk.views.length < 2) return null;
  const onLibrary = route.value.name === 'songs';
  return (
    <div class="segmented views">
      {sk.views.map((v) => (
        <button
          key={v}
          class={onLibrary && libraryView.value === v ? 'on' : ''}
          title={`${VIEW_NAMES[v]} view`}
          onClick={() => {
            setView(v);
            go({ name: 'songs' });
          }}
        >
          <Icon name={v} size={13} />
        </button>
      ))}
    </div>
  );
}

function SearchField(): JSX.Element {
  const r = route.value;
  const q = r.name === 'search' ? r.q : '';
  const [text, setText] = useState(q);
  useEffect(() => setText(q), [q]);
  // search as you type, without filling the history with every keystroke
  useEffect(() => {
    if (text === q) return;
    const h = window.setTimeout(() => {
      if (route.peek().name !== 'search') {
        if (text) go({ name: 'search', q: text });
        return;
      }
      const next: Route = { name: 'search', q: text };
      history.replaceState(null, '', hashFor(next));
      route.value = next;
    }, 300);
    return () => window.clearTimeout(h);
  }, [text, q]);
  return (
    <form
      class="search"
      onSubmit={(e) => {
        e.preventDefault();
        go({ name: 'search', q: text });
      }}
    >
      <Icon name="search" size={12} />
      <input type="search" placeholder="Search" aria-label="Search" value={text} onInput={(e) => setText((e.target as HTMLInputElement).value)} />
    </form>
  );
}

export function Toolbar(): JSX.Element {
  const sk = skin.value;
  return (
    <>
      {sk.titlebar && (
        <div class="titlebar">
          <TrafficLights />
          <span>iTunes</span>
        </div>
      )}
      <header class="toolbar">
        {!sk.titlebar && <TrafficLights />}
        <Transport />
        <Volume />
        <Lcd />
        <div class="toolbar-right">
          <ViewTools />
          <button class={`tool up-next ${route.value.name === 'nowplaying' ? 'on' : ''}`} title="Up Next" onClick={() => go({ name: 'nowplaying' })}>
            <Icon name="queue" size={15} />
          </button>
          <button class="tool to-mini" title="Mini Player" onClick={() => void setMini(true)}>
            <Icon name="mini" size={15} />
          </button>
          <SearchField />
        </div>
      </header>
    </>
  );
}

/* ---------------------------------------------------------------- navigation */

const PLAYLIST_ROUTES: Route['name'][] = ['playlist', 'recent-added', 'recent-played', 'loved'];

/** Versions with tabs still show a list down the side on the playlist pages. */
export const showSidebar = (): boolean => skin.value.nav === 'sidebar' || PLAYLIST_ROUTES.includes(route.value.name);

export function TopTabs(): JSX.Element {
  const name = route.value.name;
  const tabs: { label: string; to: Route; on: boolean }[] = [
    { label: 'Songs', to: { name: 'songs' }, on: name === 'songs' },
    { label: 'Albums', to: { name: 'albums' }, on: name === 'albums' || name === 'album' },
    { label: 'Artists', to: { name: 'artists' }, on: name === 'artists' || name === 'artist' },
    { label: 'Playlists', to: { name: 'recent-added' }, on: PLAYLIST_ROUTES.includes(name) },
  ];
  return (
    <nav class="tabs">
      {tabs.map((t) => (
        <a key={t.label} class={t.on ? 'on' : ''} href={hashFor(t.to)}>
          {t.label}
        </a>
      ))}
      <a class={`prefs ${name === 'preferences' ? 'on' : ''}`} href="#/preferences/general" title="Preferences (Ctrl+,)">
        <Icon name="gear" size={15} />
      </a>
    </nav>
  );
}

function NavItem({ to, icon, label, on }: { to: Route; icon: string; label: string; on?: boolean }): JSX.Element {
  const here = on ?? route.value.name === to.name;
  return (
    <a class={`nav-item ${here ? 'on' : ''}`} href={hashFor(to)}>
      <span class={`nav-icon i-${icon}`}>
        <Icon name={icon} size={14} />
      </span>
      <span class="nav-label">{label}</span>
    </a>
  );
}

function PlaylistItem({ p }: { p: Playlist }): JSX.Element {
  const r = route.value;
  const on = r.name === 'playlist' && r.id === p.id && r.src === p.src;
  const drop = useDropZone((tracks) => void addToPlaylist(p, tracks));
  return (
    <div {...drop.props} class={`drop ${drop.over ? 'over' : ''}`}>
      <NavItem to={{ name: 'playlist', src: p.src, id: p.id }} icon="playlist" label={p.name} on={on} />
    </div>
  );
}

export function Sidebar(): JSX.Element {
  const cfg = activeConfig.value;
  const rev = playlistsRev.value;
  const lists = useAsync(() => (cfg ? cached(`playlists:${cfg.id}`, () => requireSource(cfg.id).getPlaylists()) : Promise.resolve([] as Playlist[])), [cfg?.id, rev]);
  const t = player.track.value;
  const full = skin.value.nav === 'sidebar';
  const all = sources.value;
  const name = route.value.name;
  return (
    <aside class="sidebar">
      <div class="source-list">
        {full && (
          <>
            <h3>Library</h3>
            <NavItem to={{ name: 'songs' }} icon="note" label="Music" on={name === 'songs'} />
            <NavItem to={{ name: 'albums' }} icon="grid" label="Albums" on={name === 'albums' || name === 'album'} />
            <NavItem to={{ name: 'artists' }} icon="volume" label="Artists" on={name === 'artists' || name === 'artist'} />
          </>
        )}
        <h3>Playlists</h3>
        <NavItem to={{ name: 'recent-added' }} icon="recent" label="Recently Added" />
        <NavItem to={{ name: 'recent-played' }} icon="clock" label="Recently Played" />
        <NavItem to={{ name: 'loved' }} icon="heart" label="Loved" />
        {lists.data?.map((p) => <PlaylistItem key={p.id} p={p} />)}
        {lists.error && <div class="nav-note">{lists.error}</div>}
        {full && (
          <>
            <h3>Shared</h3>
            {all.map((s) => (
              <button
                key={s.id}
                class={`nav-item server ${s.id === cfg?.id ? 'current' : ''}`}
                title={s.id === cfg?.id ? 'Showing this library' : 'Show this library'}
                onClick={() => {
                  setActiveSource(s.id);
                  go({ name: 'songs' });
                }}
              >
                <span class="nav-icon i-server">
                  <Icon name={s.id === cfg?.id ? 'volume' : 'quiet'} size={14} />
                </span>
                <span class="nav-label">{s.name}</span>
              </button>
            ))}
            <NavItem to={{ name: 'preferences', tab: 'general' }} icon="gear" label="Preferences" on={name === 'preferences'} />
          </>
        )}
      </div>
      {full && t && (
        <div class="side-art">
          <button class="side-art-head" onClick={() => go({ name: 'nowplaying' })}>
            Now Playing
          </button>
          <Art src={t.src} id={t.imageId} label={t.album || t.title} size={400} onClick={() => go({ name: 'nowplaying' })} />
        </div>
      )}
    </aside>
  );
}

export function StatusBar(): JSX.Element {
  const cfg = activeConfig.value;
  return (
    <footer class="statusbar">
      <div class="status-left">
        <button
          class="tool add"
          title="New Playlist"
          disabled={!cfg}
          onClick={() => {
            if (cfg) newPlaylist.value = { src: cfg.id, tracks: [] };
          }}
        >
          <Icon name="plus" size={14} />
        </button>
        <ShuffleRepeat />
      </div>
      <div class="status-text">{statusText.value}</div>
      <div class="status-right" />
    </footer>
  );
}

/* ---------------------------------------------------------------- mini player */

export function MiniPlayer(): JSX.Element {
  const t = player.track.value;
  return (
    <div class="mini">
      <div class="mini-top">
        <TrafficLights />
        <button class="tool" title="Back to full window" onClick={() => void setMini(false)}>
          <Icon name="expand" size={13} />
        </button>
      </div>
      <div class="mini-now">
        {t ? <Art src={t.src} id={t.imageId} label={t.album || t.title} size={120} class="mini-art" /> : <div class="art art-ph mini-art" />}
        <div class="lcd">
          <div class="lcd-main">
            <div class="lcd-title">{t?.title ?? 'Nothing playing'}</div>
            <div class="lcd-sub">{t?.artist ?? ''}</div>
            {t && <Scrubber />}
          </div>
        </div>
      </div>
      <div class="mini-controls">
        <Transport />
        <Volume />
      </div>
    </div>
  );
}
