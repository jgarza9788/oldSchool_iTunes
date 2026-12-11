import { mkdtemp, readFile, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { MAX_RECENT, pushRecent } from '../src/core/settings';
import { DEFAULT_SETTINGS, sanitizeSettings, SettingsStore } from '../src/main/settings';

describe('settings', () => {
  it('sanitizes garbage to defaults', () => {
    expect(sanitizeSettings(undefined)).toEqual(DEFAULT_SETTINGS);
    const s = sanitizeSettings({ sources: [1, { id: 'x', url: 'u', kind: 'evil' }], skin: '99', appearance: 'neon', view: 'x', volume: 9, repeat: 'x', songSort: { by: 'nope', desc: 'yes' }, recent: [null, 3, { id: 'a' }] });
    expect(s).toEqual(DEFAULT_SETTINGS);
  });

  it('keeps valid values', () => {
    const s = sanitizeSettings({
      sources: [{ id: 'a', kind: 'jellyfin', name: 'J', url: 'http://x', username: 'u', token: 't' }],
      activeSourceId: 'a',
      skin: '10',
      appearance: 'dark',
      view: 'coverflow',
      volume: 0.3,
      shuffle: true,
      repeat: 'all',
      songSort: { by: 'time', desc: true },
      recent: [{ src: 'a', id: '1', title: 'T', artist: 'A', album: 'B', durationSec: 10, albumId: 'al', liked: true, evil: 1 }],
    });
    expect(s.sources).toHaveLength(1);
    expect(s).toMatchObject({ activeSourceId: 'a', skin: '10', appearance: 'dark', view: 'coverflow', volume: 0.3, shuffle: true, repeat: 'all', songSort: { by: 'time', desc: true } });
    expect(s.recent).toEqual([{ src: 'a', id: '1', title: 'T', artist: 'A', album: 'B', durationSec: 10, albumId: 'al' }]);
  });

  it('remembers recently played songs newest first, without duplicates', () => {
    const t = (id: string) => ({ src: 'a', id, title: id, artist: '', album: '', durationSec: 1, liked: true });
    const s = { recent: [] as ReturnType<typeof t>[] };
    for (let i = 0; i < MAX_RECENT + 5; i++) pushRecent(s, t(String(i)));
    pushRecent(s, t('10'));
    expect(s.recent).toHaveLength(MAX_RECENT);
    expect(s.recent[0]).toEqual({ src: 'a', id: '10', title: '10', artist: '', album: '', durationSec: 1 });
    expect(s.recent.filter((x) => x.id === '10')).toHaveLength(1);
  });

  it('writes atomically with owner-only permissions and round-trips', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'tunes-'));
    const file = path.join(dir, 'sub', 'settings.json');
    const store = new SettingsStore(file);
    expect(await store.load()).toEqual(DEFAULT_SETTINGS);
    await store.save({ ...DEFAULT_SETTINGS, skin: '4' });
    expect((await store.load()).skin).toBe('4');
    expect(JSON.parse(await readFile(file, 'utf8')).skin).toBe('4');
    if (process.platform !== 'win32') expect((await stat(file)).mode & 0o777).toBe(0o600);
  });

  it('recovers from a corrupt file', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'tunes-'));
    const file = path.join(dir, 'settings.json');
    await (await import('node:fs/promises')).writeFile(file, '{ not json');
    expect(await new SettingsStore(file).load()).toEqual(DEFAULT_SETTINGS);
  });
});

import { sanitizeSettings as sanitizeStrict } from '../src/core/settings';
import { describe as d2, expect as e2, it as i2 } from 'vitest';

d2('sanitizeSettings sources', () => {
  i2('drops non-http(s) urls and unknown fields', () => {
    const s = sanitizeStrict({
      sources: [
        { id: 'a', kind: 'jellyfin', name: 'A', url: 'file:///etc/passwd', username: 'u' },
        { id: 'b', kind: 'navidrome', name: 'B', url: 'http://10.0.0.2:4533', username: 'u', evil: { x: 1 }, token: 5 },
      ],
    });
    e2(s.sources).toHaveLength(1);
    e2(s.sources[0]).toEqual({ id: 'b', kind: 'navidrome', name: 'B', url: 'http://10.0.0.2:4533', username: 'u' });
  });
});
