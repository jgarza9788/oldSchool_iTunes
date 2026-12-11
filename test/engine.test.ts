import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Engine } from '../src/renderer/engine';

/** Just enough of an <audio> element: `play()` stays pending until the test settles it. */
class FakeAudio {
  static all: FakeAudio[] = [];
  src = '';
  crossOrigin = '';
  preload = '';
  volume = 1;
  paused = true;
  ended = false;
  error: { code: number } | null = null;
  rejects: ((e: Error) => void)[] = [];
  private listeners = new Map<string, () => void>();
  constructor() {
    FakeAudio.all.push(this);
  }
  addEventListener(type: string, fn: () => void): void {
    this.listeners.set(type, fn);
  }
  fire(type: string): void {
    this.listeners.get(type)?.();
  }
  play(): Promise<void> {
    return new Promise((_, reject) => this.rejects.push(reject));
  }
  pause(): void {}
  load(): void {}
  removeAttribute(): void {}
}

const named = (name: string): Error => Object.assign(new Error(name), { name });
const settled = (): Promise<unknown> => new Promise((r) => setTimeout(r, 0));

describe('engine errors', () => {
  const events = { time: vi.fn(), state: vi.fn(), ended: vi.fn(), error: vi.fn() };
  let engine: Engine;
  const current = (): FakeAudio => FakeAudio.all.at(-1) as FakeAudio;

  beforeEach(() => {
    FakeAudio.all = [];
    vi.resetAllMocks();
    vi.stubGlobal('Audio', FakeAudio);
    vi.stubGlobal('MediaError', { MEDIA_ERR_NETWORK: 2, MEDIA_ERR_SRC_NOT_SUPPORTED: 4 });
    engine = new Engine(events);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('ignores a play() interrupted by the next track', async () => {
    engine.load('http://x/1', 100);
    engine.load('http://x/2', 100);
    current().rejects[0]?.(named('AbortError'));
    await settled();
    expect(events.error).not.toHaveBeenCalled();
  });

  it('reports a failed load once, not again from the play() rejection', async () => {
    engine.load('http://x/1', 100);
    const first = current();
    first.error = { code: 4 };
    first.fire('error'); // first failure: retried without the analyser
    first.rejects[0]?.(named('NotSupportedError'));
    await settled();
    expect(events.error).not.toHaveBeenCalled();

    const retry = current();
    expect(retry).not.toBe(first);
    retry.error = { code: 4 };
    retry.fire('error');
    retry.rejects[0]?.(named('NotSupportedError'));
    await settled();
    expect(events.error).toHaveBeenCalledTimes(1);
  });

  it('still reports other play() failures', async () => {
    engine.load('http://x/1', 100);
    current().rejects[0]?.(named('NotAllowedError'));
    await settled();
    expect(events.error).toHaveBeenCalledWith('NotAllowedError');
  });
});
