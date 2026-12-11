import { mkdtemp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { applyUpdate, DEFAULT_SETTINGS } from '../src/core/settings';
import { SettingsStore } from '../src/main/settings';

const jpeg = (text: string): string => `data:image/jpeg;base64,${Buffer.from(text).toString('base64')}`;

describe('SettingsStore files', () => {
  let dir: string;
  let file: string;
  const coverFiles = (): Promise<string[]> => readdir(path.join(dir, 'covers')).catch(() => []);
  const onDisk = async (): Promise<Record<string, unknown>> => JSON.parse(await readFile(file, 'utf8'));

  beforeEach(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'tunes-'));
    file = path.join(dir, 'settings.json');
  });

  it('keeps covers beside settings.json and round-trips them', async () => {
    await new SettingsStore(file).save({ ...DEFAULT_SETTINGS, covers: { 'a:1': jpeg('one') } });
    expect(await onDisk()).not.toHaveProperty('covers');
    expect(await coverFiles()).toHaveLength(1);
    expect((await new SettingsStore(file).load()).covers).toEqual({ 'a:1': jpeg('one') });
  });

  it('moves inline covers from an older file out on the next save', async () => {
    await writeFile(file, JSON.stringify({ ...DEFAULT_SETTINGS, covers: { 'a:1': jpeg('old') } }));
    const store = new SettingsStore(file);
    const loaded = await store.load();
    expect(loaded.covers).toEqual({ 'a:1': jpeg('old') });
    await store.save(loaded);
    expect(await onDisk()).not.toHaveProperty('covers');
    expect((await new SettingsStore(file).load()).covers).toEqual({ 'a:1': jpeg('old') });
  });

  it('treats a save without covers as unchanged, and deletes replaced ones', async () => {
    const store = new SettingsStore(file);
    await store.save({ ...DEFAULT_SETTINGS, covers: { 'a:1': jpeg('one') } });
    const { covers: _, ...rest } = DEFAULT_SETTINGS;
    await store.save({ ...rest, skin: '4' });
    expect((await new SettingsStore(file).load()).covers).toEqual({ 'a:1': jpeg('one') });

    await store.save({ ...DEFAULT_SETTINGS, covers: { 'a:1': jpeg('two') } });
    expect(await coverFiles()).toHaveLength(1);
    await store.save({ ...DEFAULT_SETTINGS, covers: {} });
    expect(await coverFiles()).toHaveLength(0);
  });

  it('backs up a corrupt file and leaves cover files alone', async () => {
    await new SettingsStore(file).save({ ...DEFAULT_SETTINGS, covers: { 'a:1': jpeg('one') } });
    await writeFile(file, '{ half a fi');
    const store = new SettingsStore(file);
    await store.save(await store.load());
    const backup = (await readdir(dir)).find((n) => n.includes('.corrupt-'));
    expect(await readFile(path.join(dir, backup as string), 'utf8')).toBe('{ half a fi');
    expect(await coverFiles()).toHaveLength(1);
  });

  it('refuses to overwrite a file it could not read', async () => {
    await mkdir(file); // reading a directory fails with something other than "not found"
    const store = new SettingsStore(file);
    await store.load();
    await expect(store.save(DEFAULT_SETTINGS)).rejects.toThrow('left untouched');
  });

  it('handles overlapping saves', async () => {
    const store = new SettingsStore(file);
    await Promise.all([0.1, 0.2, 0.3].map((volume) => store.save({ ...DEFAULT_SETTINGS, volume })));
    expect((await store.load()).volume).toBe(0.3);
  });
});

describe('applyUpdate', () => {
  it('keeps untouched branches identical and never mutates the previous settings', () => {
    const prev = applyUpdate(DEFAULT_SETTINGS, (s) => void (s.covers['a:1'] = jpeg('one')));
    const next = applyUpdate(prev, (s) => void (s.volume = 0.1));
    expect(next.volume).toBe(0.1);
    expect(next.covers).toBe(prev.covers);
    expect(next.recent).toBe(prev.recent);
    expect(next.sources).toBe(prev.sources);

    const played = applyUpdate(next, (s) => void s.recent.push({ src: 'a', id: '1', title: 't', artist: '', album: '', durationSec: 1 }));
    expect(played.recent).not.toBe(next.recent);
    expect(next.recent).toHaveLength(0);
  });
});
