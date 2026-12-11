import type { JSX } from 'preact';
import { useEffect } from 'preact/hooks';
import { MiniPlayer, showSidebar, Sidebar, StatusBar, Toolbar, TopTabs } from './chrome';
import { NowPlaying } from './nowplaying';
import { Preferences } from './preferences';
import { skin } from './skins';
import { ContextMenu, NewPlaylistSheet } from './songs';
import { activeConfig, go, menu, newPlaylist, nextTrack, player, prevTrack, ready, route, setMini, toast, togglePlay, type Route } from './state';
import { AlbumGrid, AlbumPage, ArtistsView, Library, Loved, PlaylistPage, RecentlyAdded, RecentlyPlayed, SearchView, Welcome } from './views';

function View({ r }: { r: Route }): JSX.Element {
  const cfg = activeConfig.value;
  if (r.name === 'preferences') return <Preferences tab={r.tab} />;
  if (!cfg) return <Welcome />;
  switch (r.name) {
    case 'songs':
      return <Library key={cfg.id} srcId={cfg.id} />;
    case 'albums':
      return <AlbumGrid key={cfg.id} srcId={cfg.id} />;
    case 'artists':
      return <ArtistsView key={cfg.id} srcId={cfg.id} />;
    case 'artist':
      return <ArtistsView key={r.src} srcId={r.src} id={r.id} />;
    case 'album':
      return <AlbumPage key={`${r.src}:${r.id}`} src={r.src} id={r.id} />;
    case 'playlist':
      return <PlaylistPage key={`${r.src}:${r.id}`} src={r.src} id={r.id} />;
    case 'recent-added':
      return <RecentlyAdded key={cfg.id} srcId={cfg.id} />;
    case 'recent-played':
      return <RecentlyPlayed srcId={cfg.id} />;
    case 'loved':
      return <Loved key={cfg.id} srcId={cfg.id} />;
    case 'search':
      return <SearchView q={r.q} />;
    case 'nowplaying':
      return <NowPlaying />;
  }
}

export function App(): JSX.Element {
  useGlobalKeys();
  if (!ready.value) return <div class="boot" />;
  return (
    <>
      {player.mini.value ? <MiniPlayer /> : <Window />}
      <ContextMenu />
      <NewPlaylistSheet />
      {toast.value && <div class={`toast ${toast.value.kind}`}>{toast.value.msg}</div>}
    </>
  );
}

function Window(): JSX.Element {
  const sk = skin.value;
  return (
    <div class="shell">
      <Toolbar />
      {sk.nav === 'tabs' && <TopTabs />}
      <div class="body">
        {showSidebar() && <Sidebar />}
        <main class="main">
          <View r={route.value} />
        </main>
      </div>
      {sk.nav === 'sidebar' && <StatusBar />}
    </div>
  );
}

function useGlobalKeys(): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.defaultPrevented) return; // a focused control has already handled it
      const el = e.target as HTMLElement | null;
      const typing = !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT');
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key === ',') {
        e.preventDefault();
        void setMini(false);
        go({ name: 'preferences', tab: 'general' });
      } else if (menu.peek() || newPlaylist.peek()) {
        return;
      } else if (e.code === 'Space' && !typing && el?.tagName !== 'BUTTON') {
        e.preventDefault();
        togglePlay();
      } else if (mod && !typing && e.key === 'ArrowRight') nextTrack();
      else if (mod && !typing && e.key === 'ArrowLeft') prevTrack();
      else if (e.key === 'Escape' && player.mini.peek()) void setMini(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
