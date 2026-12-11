import { describe, expect, it } from 'vitest';
import { PlaybackQueue } from '../src/core/queue';
import type { Track } from '../src/core/types';
import { seededRng } from '../src/core/util';

const mk = (n: number): Track[] =>
  Array.from({ length: n }, (_, i) => ({ src: 's', id: `t${i}`, title: `T${i}`, artist: 'A', album: 'B', durationSec: 100 }));

describe('PlaybackQueue', () => {
  it('plays in order, stops at the end, wraps with repeat-all', () => {
    const q = new PlaybackQueue();
    q.set(mk(3), 1);
    expect(q.current!.id).toBe('t1');
    expect(q.next()!.id).toBe('t2');
    expect(q.next()).toBeUndefined();
    q.repeat = 'all';
    expect(q.next()!.id).toBe('t0');
    expect(q.previous()!.id).toBe('t2');
  });

  it('repeat-one only loops on auto-advance', () => {
    const q = new PlaybackQueue();
    q.set(mk(3));
    q.repeat = 'one';
    expect(q.next(true)!.id).toBe('t0');
    expect(q.next(false)!.id).toBe('t1');
  });

  it('shuffle keeps the current track first and is reversible', () => {
    const q = new PlaybackQueue(seededRng(1));
    q.set(mk(10), 4);
    q.setShuffle(true);
    expect(q.current!.id).toBe('t4');
    expect(q.currentIndex).toBe(0);
    expect(new Set(q.tracks.map((t) => t.id)).size).toBe(10);
    q.next();
    const playing = q.current!.id;
    q.setShuffle(false);
    expect(q.tracks.map((t) => t.id)).toEqual(mk(10).map((t) => t.id));
    expect(q.current!.id).toBe(playing);
  });

  it('set() with shuffle on starts on the chosen track', () => {
    const q = new PlaybackQueue(seededRng(7));
    q.shuffle = true;
    q.set(mk(6), 3);
    expect(q.current!.id).toBe('t3');
    expect(q.length).toBe(6);
  });

  it('enqueue / playNext / remove adjust the index correctly', () => {
    const q = new PlaybackQueue();
    q.set(mk(3), 1);
    q.playNext(mk(1).map((t) => ({ ...t, id: 'next' })));
    expect(q.tracks[2]!.id).toBe('next');
    q.enqueue(mk(1).map((t) => ({ ...t, id: 'end' })));
    expect(q.tracks.at(-1)!.id).toBe('end');
    q.remove(0);
    expect(q.current!.id).toBe('t1');
    expect(q.currentIndex).toBe(0);
    q.remove(0);
    expect(q.current!.id).toBe('next');
  });

  it('handles empty queues without throwing', () => {
    const q = new PlaybackQueue();
    expect(q.next()).toBeUndefined();
    expect(q.previous()).toBeUndefined();
    expect(q.set([])).toBeUndefined();
    q.enqueue(mk(2));
    expect(q.current!.id).toBe('t0');
  });
});
