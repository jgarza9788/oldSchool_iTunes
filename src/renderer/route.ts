/** Hash routing: pure functions (no DOM access) so they can be unit-tested. */

const PLAIN = ['songs', 'albums', 'artists', 'recent-added', 'recent-played', 'loved', 'nowplaying'] as const;
export const PREF_TABS = ['general', 'servers', 'privacy'] as const;
export type PrefTab = (typeof PREF_TABS)[number];

export type Route =
  | { name: (typeof PLAIN)[number] }
  | { name: 'artist' | 'album' | 'playlist'; src: string; id: string }
  | { name: 'search'; q: string }
  | { name: 'preferences'; tab: PrefTab };

const enc = encodeURIComponent;

export function hashFor(r: Route): string {
  switch (r.name) {
    case 'artist':
    case 'album':
    case 'playlist':
      return `#/${r.name}/${enc(r.src)}/${enc(r.id)}`;
    case 'search':
      return `#/search/${enc(r.q)}`;
    case 'preferences':
      return `#/preferences/${r.tab}`;
    default:
      return `#/${r.name}`;
  }
}

const decode = (s: string): string => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

export function parseHash(hash: string): Route {
  const [a, b, c] = hash.replace(/^#\/?/, '').split('/').map(decode);
  switch (a) {
    case 'artist':
    case 'album':
    case 'playlist':
      return b && c ? { name: a, src: b, id: c } : { name: 'songs' };
    case 'search':
      return { name: 'search', q: b ?? '' };
    case 'preferences':
      return { name: 'preferences', tab: PREF_TABS.find((t) => t === b) ?? 'general' };
    default:
      return { name: PLAIN.find((p) => p === a) ?? 'songs' };
  }
}
