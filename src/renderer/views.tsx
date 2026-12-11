/** What fills the middle of the window: the library in its various views, albums, artists, playlists, search. */
import type { ComponentChildren, JSX } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { formatTime, sortArtists, sortTracks, type Album, type Playlist, type Track, type TrackSort, type TrackSortKey } from '../core';
import { skin } from './skins';
import { SongTable, summary, useStatus } from './songs';
import {
  activeConfig,
  addDemoSource,
  addToPlaylist,
  browser,
  cached,
  go,
  hashFor,
  libraryView,
  playAlbum,
  playArtist,
  playGenius,
  playLovedMix,
  playTracks,
  recent,
  requireSource,
  songSort,
  update,
} from './state';
import { Art, ArtworkButtons, Await, Icon, useAsync, useDropZone } from './ui';

export function Welcome(): JSX.Element {
  return (
    <div class="welcome">
      <h1>Welcome</h1>
      <p>Connect your Jellyfin or Navidrome server to stream your music, or look around with the built-in demo library.</p>
      <div class="buttons">
        <button class="btn primary" onClick={() => go({ name: 'preferences', tab: 'servers' })}>
          Connect a Server
        </button>
        <button class="btn" onClick={addDemoSource}>
          Try the Demo Library
        </button>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- songs */

const PAGE = 200;

/** A list loaded a page at a time; `more` is a no-op while a page is already on the way. */
function usePaged<T>(load: (offset: number, limit: number) => Promise<T[]>, deps: unknown[]) {
  const [state, setState] = useState<{ items: T[]; done: boolean; busy: boolean; error?: string }>({ items: [], done: false, busy: true });
  // Bumped on every reset, so a slow reply for an old sort or server is dropped.
  const generation = useRef(0);
  const busy = useRef(false);
  const count = useRef(0);

  const fetchPage = async (mine: number): Promise<void> => {
    busy.current = true;
    setState((s) => ({ ...s, busy: true }));
    try {
      const next = await load(count.current, PAGE);
      if (mine !== generation.current) return;
      count.current += next.length;
      setState((s) => ({ items: [...s.items, ...next], done: next.length < PAGE, busy: false }));
    } catch (e) {
      if (mine === generation.current) setState((s) => ({ ...s, busy: false, error: (e as Error).message }));
    } finally {
      if (mine === generation.current) busy.current = false;
    }
  };

  useEffect(() => {
    count.current = 0;
    setState({ items: [], done: false, busy: true });
    void fetchPage(++generation.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  const more = (): void => {
    if (!busy.current) void fetchPage(generation.current);
  };
  return { ...state, more };
}

/** Loads the next page when scrolled into view; also a button, in case it never is. */
function More(p: { done: boolean; busy: boolean; error?: string; more(): void; count: number }): JSX.Element | null {
  const ref = useRef<HTMLButtonElement>(null);
  const latest = useRef(p.more);
  latest.current = p.more;
  const idle = !p.done && !p.busy && !p.error;
  useEffect(() => {
    const el = ref.current;
    if (!el || !idle) return;
    const seen = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && latest.current(), { rootMargin: '300px' });
    seen.observe(el);
    return () => seen.disconnect();
  }, [idle, p.count]);
  if (p.error) return <div class="status error">{p.error}</div>;
  if (p.busy) return <div class="status">Loading…</div>;
  if (p.done) return null;
  return (
    <button ref={ref} class="btn more" onClick={p.more}>
      Show More
    </button>
  );
}

function AllSongs({ srcId }: { srcId: string }): JSX.Element {
  const sort = songSort.value;
  const onSort = (by: TrackSortKey): void => update((s) => (s.songSort = s.songSort.by === by && !s.songSort.desc ? { by, desc: true } : { by }));
  const source = requireSource(srcId);
  // Servers that can sort do it themselves (so paging stays correct); otherwise we sort what has loaded so far.
  const p = usePaged((offset, limit) => source.getTracks({ offset, limit, sort: songSort.peek() }), [srcId, sort.by, sort.desc]);
  const rows = useMemo(() => (source.sortsTracksOnServer ? p.items : sortTracks(p.items, sort)), [source, p.items, sort]);
  useStatus(rows.length ? `${summary(rows)}${p.done ? '' : ' so far'}` : '');
  return (
    <>
      {(rows.length > 0 || p.done) && <SongTable tracks={rows} sort={{ ...sort, onSort }} />}
      <More {...p} count={p.items.length} />
    </>
  );
}

/** A fixed list of songs with sortable columns; in its own order until a column is clicked. */
function SortedSongs({ tracks, empty }: { tracks: Track[]; empty?: string }): JSX.Element {
  const [sort, setSort] = useState<TrackSort>();
  const rows = useMemo(() => (sort ? sortTracks(tracks, sort) : tracks), [tracks, sort]);
  useStatus(summary(tracks));
  const onSort = (by: TrackSortKey): void => setSort((s) => (s?.by === by && !s.desc ? { by, desc: true } : { by }));
  return <SongTable tracks={rows} empty={empty} sort={{ by: sort?.by, desc: sort?.desc, onSort }} />;
}

/* ---------------------------------------------------------------- library */

export function Library({ srcId }: { srcId: string }): JSX.Element {
  const sk = skin.value;
  const view = sk.views.includes(libraryView.value) ? libraryView.value : 'list';
  if (view === 'grid') return <AlbumGrid srcId={srcId} />;
  if (view === 'coverflow') return <CoverFlow srcId={srcId} />;
  if (sk.browser && browser.value) return <Browser srcId={srcId} />;
  return (
    <div class="scroll">
      <AllSongs srcId={srcId} />
    </div>
  );
}

function Column(props: { title: string; items: { id: string; label: string }[]; picked?: string; onPick(id?: string): void }): JSX.Element {
  return (
    <div class="column">
      <h4>{props.title}</h4>
      <ul>
        <li>
          <button class={props.picked === undefined ? 'on' : ''} onClick={() => props.onPick(undefined)}>
            All ({props.items.length} {props.title}
            {props.items.length === 1 ? '' : 's'})
          </button>
        </li>
        {props.items.map((x) => (
          <li key={x.id}>
            <button class={x.id === props.picked ? 'on' : ''} onClick={() => props.onPick(x.id)}>
              {x.label}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The most albums one artist's song list will be gathered from. */
const MAX_ARTIST_ALBUMS = 40;

/** iTunes 4: artists and albums side by side above the songs they leave. */
function Browser({ srcId }: { srcId: string }): JSX.Element {
  const [artistId, setArtistId] = useState<string>();
  const [albumId, setAlbumId] = useState<string>();
  const source = requireSource(srcId);
  const artists = useAsync(() => cached(`artists:${srcId}`, () => source.getArtists()), [srcId]);
  const albums = useAsync(
    () => (artistId ? source.getArtist(artistId).then((r) => r.albums) : cached(`albums:${srcId}`, () => source.getAlbums('name', { limit: 500 }))),
    [srcId, artistId],
    { keepPrevious: false },
  );
  const songs = useAsync<Track[]>(
    async () => {
      if (albumId) return (await source.getAlbum(albumId)).tracks;
      if (!artistId) return []; // the whole library, which AllSongs pages through
      const own = (await source.getArtist(artistId)).albums.slice(0, MAX_ARTIST_ALBUMS);
      return (await Promise.all(own.map((a) => source.getAlbum(a.id).then((r) => r.tracks)))).flat();
    },
    [srcId, artistId, albumId],
    { keepPrevious: false },
  );
  const sorted = useMemo(() => sortArtists(artists.data ?? []), [artists.data]);
  return (
    <div class="browser-view">
      <div class="columns">
        <Column
          title="Artist"
          items={sorted.map((a) => ({ id: a.id, label: a.name }))}
          picked={artistId}
          onPick={(id) => {
            setArtistId(id);
            setAlbumId(undefined);
          }}
        />
        <Column title="Album" items={(albums.data ?? []).map((a) => ({ id: a.id, label: a.title }))} picked={albumId} onPick={setAlbumId} />
      </div>
      <div class="scroll">
        {!artistId && !albumId ? <AllSongs srcId={srcId} /> : <Await state={songs}>{(tracks) => <SortedSongs tracks={tracks} />}</Await>}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- albums */

function AlbumCell({ album, open, onClick }: { album: Album; open?: boolean; onClick(): void }): JSX.Element {
  return (
    <div class={`album-cell ${open ? 'open' : ''}`}>
      <button class="album-art" title={album.title} aria-expanded={open} onClick={onClick} onDblClick={() => void playAlbum(album.src, album.id)}>
        <Art src={album.src} id={album.imageId} label={album.title} size={400} />
      </button>
      <button class="album-play" title={`Play ${album.title}`} onClick={() => void playAlbum(album.src, album.id)}>
        <Icon name="play" size={16} />
      </button>
      <div class="album-name">{album.title}</div>
      <div class="album-artist">{album.artist}</div>
    </div>
  );
}

/** The tracks of an album opened in place (iTunes 11). */
function Expanded({ album }: { album: Album }): JSX.Element {
  const st = useAsync(() => requireSource(album.src).getAlbum(album.id), [album.src, album.id], { keepPrevious: false });
  return (
    <div class="expanded">
      <div class="expanded-main">
        <h2>
          <a href={hashFor({ name: 'album', src: album.src, id: album.id })}>{album.title}</a>
        </h2>
        <div class="page-sub">
          {album.artist}
          {album.year ? ` · ${album.year}` : ''}
        </div>
        <Await state={st}>{({ tracks }) => <SongTable tracks={tracks} numbered compact />}</Await>
      </div>
      <Art src={album.src} id={album.imageId} label={album.title} size={600} class="expanded-art" />
    </div>
  );
}

function Albums({ albums }: { albums: Album[] }): JSX.Element {
  const [open, setOpen] = useState<string>();
  const expand = skin.value.expand;
  return (
    <div class="album-grid">
      {albums.flatMap((a) => {
        const isOpen = expand && open === a.id;
        const cell = (
          <AlbumCell
            key={a.id}
            album={a}
            open={isOpen}
            onClick={() => (expand ? setOpen(isOpen ? undefined : a.id) : go({ name: 'album', src: a.src, id: a.id }))}
          />
        );
        // the panel spans the whole row; dense grid flow lets the albums after it fill the rest of the clicked row
        return isOpen ? [cell, <Expanded key={`${a.id}:open`} album={a} />] : [cell];
      })}
    </div>
  );
}

export function AlbumGrid({ srcId }: { srcId: string }): JSX.Element {
  const p = usePaged((offset, limit) => requireSource(srcId).getAlbums('artist', { offset, limit }), [srcId]);
  useStatus(p.items.length ? `${p.items.length} album${p.items.length === 1 ? '' : 's'}` : '');
  return (
    <div class="scroll">
      <Albums albums={p.items} />
      <More {...p} count={p.items.length} />
      {p.done && p.items.length === 0 && <div class="status">No albums</div>}
    </div>
  );
}

export function RecentlyAdded({ srcId }: { srcId: string }): JSX.Element {
  const st = useAsync(() => cached(`new:${srcId}`, () => requireSource(srcId).getNewestAlbums(60)), [srcId]);
  useStatus(st.data ? `${st.data.length} albums` : '');
  return (
    <div class="scroll">
      <PageHead title="Recently Added" />
      <Await state={st}>{(albums) => <Albums albums={albums} />}</Await>
    </div>
  );
}

/* ---------------------------------------------------------------- cover flow */

/** How many covers are drawn each side of the middle one. */
const SIDE = 7;

export function CoverFlow({ srcId }: { srcId: string }): JSX.Element {
  const st = useAsync(() => cached(`flow:${srcId}`, () => requireSource(srcId).getAlbums('artist', { limit: 500 })), [srcId]);
  return <Await state={st}>{(albums) => (albums.length ? <Flow albums={albums} /> : <div class="status">No albums</div>)}</Await>;
}

function Flow({ albums }: { albums: Album[] }): JSX.Element {
  const [at, setAt] = useState(() => Math.min(SIDE, albums.length - 1));
  const index = Math.min(at, albums.length - 1);
  const album = albums[index] as Album;
  const step = (n: number): void => setAt((i) => Math.max(0, Math.min(albums.length - 1, i + n)));
  const wheel = useRef(0);
  const stage = useRef<HTMLDivElement>(null);
  const tracks = useAsync(() => requireSource(album.src).getAlbum(album.id).then((r) => r.tracks), [album.src, album.id]);
  useEffect(() => stage.current?.focus({ preventScroll: true }), []);
  const first = Math.max(0, index - SIDE);

  return (
    <div class="flow-view">
      <div
        ref={stage}
        class="flow"
        tabIndex={0}
        aria-label="Cover Flow"
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
            e.preventDefault();
            step(e.key === 'ArrowLeft' ? -1 : 1);
          } else if (e.key === 'Enter') void playAlbum(album.src, album.id);
        }}
        onWheel={(e) => {
          e.preventDefault();
          wheel.current += e.deltaX || e.deltaY;
          if (Math.abs(wheel.current) < 60) return;
          step(Math.sign(wheel.current));
          wheel.current = 0;
        }}
      >
        <div class="flow-stage">
          {albums.slice(first, index + SIDE + 1).map((a, n) => {
            const d = first + n - index;
            const side = Math.sign(d);
            const x = d === 0 ? 0 : side * (68 + (Math.abs(d) - 1) * 26); // percent of a cover's width
            return (
              <button
                key={a.id}
                class={`flow-cover ${d === 0 ? 'front' : ''}`}
                tabIndex={-1}
                title={a.title}
                style={{ transform: `translateX(${x}%) translateZ(${d === 0 ? 60 : -80}px) rotateY(${-side * 62}deg)`, zIndex: 100 - Math.abs(d) }}
                onClick={() => (d === 0 ? void playAlbum(a.src, a.id) : step(d))}
              >
                <Art src={a.src} id={a.imageId} label={a.title} size={400} />
              </button>
            );
          })}
        </div>
        <div class="flow-caption">
          <strong>{album.title}</strong>
          <span>{album.artist}</span>
        </div>
        <input class="flow-bar" type="range" min={0} max={albums.length - 1} value={index} aria-label="Browse albums" onInput={(e) => setAt(Number((e.target as HTMLInputElement).value))} />
      </div>
      <div class="scroll">
        <Await state={tracks}>{(list) => <SortedSongs tracks={list} />}</Await>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- pages */

function PageHead(props: { title: string; sub?: ComponentChildren; art?: ComponentChildren; back?: boolean; children?: ComponentChildren }): JSX.Element {
  return (
    <header class="page-head">
      {props.back && (
        <button class="tool back" title="Back" onClick={() => history.back()}>
          <Icon name="back" size={18} />
        </button>
      )}
      {props.art}
      <div class="page-info">
        <h1>{props.title}</h1>
        {props.sub && <div class="page-sub">{props.sub}</div>}
        {props.children && <div class="buttons">{props.children}</div>}
      </div>
    </header>
  );
}

function PlayButtons({ tracks }: { tracks: Track[] }): JSX.Element {
  return (
    <>
      <button class="btn primary" disabled={!tracks.length} onClick={() => playTracks(tracks, 0, { shuffle: false })}>
        Play
      </button>
      <button class="btn" disabled={!tracks.length} onClick={() => playTracks(tracks, 0, { shuffle: true })}>
        Shuffle
      </button>
    </>
  );
}

export function AlbumPage({ src, id }: { src: string; id: string }): JSX.Element {
  const st = useAsync(() => requireSource(src).getAlbum(id), [src, id]);
  return (
    <div class="scroll">
      <Await state={st}>{({ album, tracks }) => <AlbumBody album={album} tracks={tracks} />}</Await>
    </div>
  );
}

function AlbumBody({ album, tracks }: { album: Album; tracks: Track[] }): JSX.Element {
  useStatus(summary(tracks));
  const various = new Set(tracks.map((t) => t.artist)).size > 1;
  return (
    <>
      <PageHead
        back
        title={album.title}
        art={<Art src={album.src} id={album.imageId} label={album.title} size={400} class="page-art" />}
        sub={
          <>
            {album.artistId ? <a href={hashFor({ name: 'artist', src: album.src, id: album.artistId })}>{album.artist}</a> : album.artist}
            {album.year ? ` · ${album.year}` : ''} · {formatTime(tracks.reduce((n, t) => n + t.durationSec, 0))}
          </>
        }
      >
        <PlayButtons tracks={tracks} />
        <button class="btn" onClick={() => void playGenius({ kind: 'album', src: album.src, id: album.id, title: album.title, imageId: album.imageId })}>
          Genius
        </button>
        <ArtworkButtons src={album.src} id={album.imageId} />
      </PageHead>
      <SongTable tracks={tracks} numbered compact={!various} />
    </>
  );
}

/** Artists down the left, the chosen one's albums and songs on the right. */
export function ArtistsView({ srcId, id }: { srcId: string; id?: string }): JSX.Element {
  const st = useAsync(() => cached(`artists:${srcId}`, () => requireSource(srcId).getArtists()), [srcId]);
  return (
    <Await state={st}>
      {(all) => {
        const artists = sortArtists(all);
        const current = id ?? artists[0]?.id;
        return (
          <div class="artists-view">
            <ul class="artist-list">
              {artists.map((a) => (
                <li key={a.id}>
                  <a class={a.id === current ? 'on' : ''} href={hashFor({ name: 'artist', src: srcId, id: a.id })}>
                    <Art src={srcId} id={a.imageId} label={a.name} size={80} class="artist-art" />
                    <span>{a.name}</span>
                  </a>
                </li>
              ))}
            </ul>
            <div class="scroll">{current ? <Artist key={current} src={srcId} id={current} /> : <div class="status">No artists</div>}</div>
          </div>
        );
      }}
    </Await>
  );
}

function Artist({ src, id }: { src: string; id: string }): JSX.Element {
  const st = useAsync(async () => {
    const source = requireSource(src);
    const { artist, albums } = await source.getArtist(id);
    const discs = await Promise.all(albums.slice(0, MAX_ARTIST_ALBUMS).map((a) => source.getAlbum(a.id)));
    return { artist, albums, discs };
  }, [src, id]);
  useStatus(st.data ? summary(st.data.discs.flatMap((d) => d.tracks)) : '');
  return (
    <Await state={st}>
      {({ artist, albums, discs }) => (
        <>
          <PageHead title={artist.name} sub={`${albums.length} album${albums.length === 1 ? '' : 's'}`}>
            <button class="btn primary" onClick={() => void playArtist(src, id)}>
              Play
            </button>
            <button class="btn" onClick={() => void playArtist(src, id, { shuffle: true })}>
              Shuffle
            </button>
            <button class="btn" onClick={() => void playGenius({ kind: 'artist', src, id, title: artist.name, imageId: artist.imageId })}>
              Genius
            </button>
            <ArtworkButtons src={src} id={artist.imageId} />
          </PageHead>
          {discs.map(({ album, tracks }) => (
            <section key={album.id} class="disc">
              <button class="disc-art" title={`Open ${album.title}`} onClick={() => go({ name: 'album', src, id: album.id })}>
                <Art src={src} id={album.imageId} label={album.title} size={400} />
              </button>
              <div class="disc-main">
                <h2>{album.title}</h2>
                {album.year && <div class="page-sub">{album.year}</div>}
                <SongTable tracks={tracks} numbered compact />
              </div>
            </section>
          ))}
        </>
      )}
    </Await>
  );
}

export function PlaylistPage({ src, id }: { src: string; id: string }): JSX.Element {
  const st = useAsync(() => requireSource(src).getPlaylist(id), [src, id]);
  return <Await state={st}>{({ playlist, tracks }) => <PlaylistBody playlist={playlist} tracks={tracks} reload={st.reload} />}</Await>;
}

function PlaylistBody({ playlist, tracks, reload }: { playlist: Playlist; tracks: Track[]; reload(): void }): JSX.Element {
  const drop = useDropZone((dropped) => void addToPlaylist(playlist, dropped).then((ok) => ok && reload()));
  const coverId = playlist.imageId ?? `own:${playlist.id}`;
  return (
    <div {...drop.props} class={`scroll drop ${drop.over ? 'over' : ''}`}>
      <PageHead title={playlist.name} art={<Art src={playlist.src} id={coverId} label={playlist.name} size={400} class="page-art" />} sub={summary(tracks)}>
        <PlayButtons tracks={tracks} />
        <ArtworkButtons src={playlist.src} id={coverId} />
      </PageHead>
      <SortedSongs tracks={tracks} empty="This playlist is empty. Drag songs onto its name, or use “Add to Playlist”." />
    </div>
  );
}

export function RecentlyPlayed({ srcId }: { srcId: string }): JSX.Element {
  const tracks = recent.value.filter((t) => t.src === srcId);
  useStatus(summary(tracks));
  return (
    <div class="scroll">
      <PageHead title="Recently Played">
        <PlayButtons tracks={tracks} />
      </PageHead>
      <SongTable tracks={tracks} empty="Nothing played yet" />
    </div>
  );
}

export function Loved({ srcId }: { srcId: string }): JSX.Element {
  const st = useAsync(() => requireSource(srcId).getLikedTracks(500), [srcId]);
  return (
    <div class="scroll">
      <Await state={st}>
        {(tracks) => (
          <>
            <PageHead title="Loved">
              <PlayButtons tracks={tracks} />
              <button class="btn" disabled={!tracks.length} onClick={() => void playLovedMix(srcId)}>
                Genius
              </button>
            </PageHead>
            <SortedSongs tracks={tracks} empty="No loved songs yet. Use the heart next to a song." />
          </>
        )}
      </Await>
    </div>
  );
}

export function SearchView({ q }: { q: string }): JSX.Element {
  const cfg = activeConfig.value;
  const st = useAsync(
    () => (cfg && q.trim() ? requireSource(cfg.id).search(q) : Promise.resolve({ artists: [], albums: [], tracks: [] })),
    [cfg?.id, q],
  );
  if (!q.trim()) return <div class="status">Type in the search field to search your library</div>;
  return (
    <div class="scroll">
      <Await state={st}>
        {(r) =>
          r.artists.length + r.albums.length + r.tracks.length === 0 ? (
            <div class="status">No results for “{q}”</div>
          ) : (
            <>
              {r.artists.length > 0 && (
                <>
                  <h3 class="group">Artists</h3>
                  <div class="chips">
                    {r.artists.map((a) => (
                      <button key={a.id} class="btn" onClick={() => go({ name: 'artist', src: a.src, id: a.id })}>
                        {a.name}
                      </button>
                    ))}
                  </div>
                </>
              )}
              {r.albums.length > 0 && (
                <>
                  <h3 class="group">Albums</h3>
                  <Albums albums={r.albums} />
                </>
              )}
              {r.tracks.length > 0 && (
                <>
                  <h3 class="group">Songs</h3>
                  <SortedSongs tracks={r.tracks} />
                </>
              )}
            </>
          )
        }
      </Await>
    </div>
  );
}
