import { describe, expect, it } from 'vitest';
import { hashFor, parseHash, type Route } from '../src/renderer/route';

describe('routing', () => {
  const routes: Route[] = [
    { name: 'songs' },
    { name: 'albums' },
    { name: 'artists' },
    { name: 'recent-added' },
    { name: 'recent-played' },
    { name: 'loved' },
    { name: 'nowplaying' },
    { name: 'preferences', tab: 'servers' },
    { name: 'playlist', src: 'nd1', id: 'pl 1' },
    { name: 'artist', src: 'jf 1', id: 'a/b?c' },
    { name: 'album', src: 'nd1', id: 'al-9' },
    { name: 'search', q: 'sigur rós & more' },
  ];

  it('round-trips every route, including ids with special characters', () => {
    for (const r of routes) expect(parseHash(hashFor(r))).toEqual(r);
  });

  it('falls back to the song list on junk or incomplete hashes', () => {
    for (const h of ['', '#', '#/nope', '#/artist/onlysrc', '#/album', '#/%']) {
      expect(parseHash(h)).toEqual({ name: 'songs' });
    }
    expect(parseHash('#/preferences/zzz')).toEqual({ name: 'preferences', tab: 'general' });
    expect(parseHash('#/search')).toEqual({ name: 'search', q: '' });
  });
});
