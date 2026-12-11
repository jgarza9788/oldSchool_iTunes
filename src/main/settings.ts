import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { sanitizeSettings, type Settings } from '../core/settings';

export { DEFAULT_SETTINGS, sanitizeSettings, type Settings } from '../core/settings';

const COVER_FILE = /^[a-f0-9]{32}\.jpg$/;
const JPEG_PREFIX = 'data:image/jpeg;base64,';

const isMissing = (e: unknown): boolean => (e as NodeJS.ErrnoException).code === 'ENOENT';
const coverName = (dataUrl: string): string => `${createHash('sha256').update(dataUrl).digest('hex').slice(0, 32)}.jpg`;

/** Atomic write (temp + rename) with owner-only permissions. */
async function writeAtomic(file: string, data: string | Buffer): Promise<void> {
  const tmp = `${file}.${process.pid}.tmp`;
  await fs.writeFile(tmp, data, { mode: 0o600 });
  await fs.rename(tmp, file);
}

/**
 * `settings.json` (which holds access tokens) plus one file per replaced cover in `covers/` beside it, so that
 * everyday saves stay small. Callers still see covers as data URLs on `Settings.covers`.
 */
export class SettingsStore {
  private readonly coverDir: string;
  /** Loads and saves run one at a time. */
  private chain: Promise<unknown> = Promise.resolve();
  private loaded = false;
  /** Set when the file exists but could not be read: saving then would destroy it. */
  private unreadable = false;
  private covers: Record<string, string> = {};
  /** Cover files the settings on disk refer to. Only these are ever deleted. */
  private files = new Set<string>();
  /** Referenced covers that could not be read this time; their entries are kept. */
  private pending: Record<string, string> = {};

  constructor(private readonly file: string) {
    this.coverDir = path.join(path.dirname(file), 'covers');
  }

  load(): Promise<Settings> {
    return this.queued(() => this.read());
  }

  /** `covers` left out of `settings` means "unchanged". */
  save(settings: unknown): Promise<Settings> {
    return this.queued(() => this.write(settings));
  }

  private queued<T>(job: () => Promise<T>): Promise<T> {
    const run = this.chain.then(job, job);
    this.chain = run.catch(() => undefined);
    return run;
  }

  private async read(): Promise<Settings> {
    let text: string | undefined;
    try {
      text = await fs.readFile(this.file, 'utf8');
      this.unreadable = false;
    } catch (e) {
      this.unreadable = !isMissing(e);
    }
    let raw: unknown = null;
    if (text !== undefined) {
      try {
        raw = JSON.parse(text);
      } catch {
        // Keep the damaged file for recovery before anything can overwrite it.
        await fs.copyFile(this.file, `${this.file}.corrupt-${Date.now()}`);
      }
    }
    const settings = sanitizeSettings(raw);
    const index = (raw as { coverFiles?: unknown } | null)?.coverFiles;
    this.files = new Set();
    this.pending = {};
    const external: Record<string, string> = {};
    if (index && typeof index === 'object') {
      for (const [key, name] of Object.entries(index)) {
        if (typeof name !== 'string' || !COVER_FILE.test(name)) continue;
        try {
          external[key] = JPEG_PREFIX + (await fs.readFile(path.join(this.coverDir, name))).toString('base64');
          this.files.add(name);
        } catch (e) {
          if (!isMissing(e)) this.pending[key] = name;
        }
      }
    }
    // `settings.covers` holds covers stored inline by older versions; they move out on the next save.
    settings.covers = sanitizeSettings({ covers: { ...settings.covers, ...external } }).covers;
    this.covers = settings.covers;
    this.loaded = true;
    return settings;
  }

  private async write(input: unknown): Promise<Settings> {
    if (!this.loaded) await this.read();
    if (this.unreadable) throw new Error('The settings file could not be read, so it was left untouched. Restart the app.');
    const raw = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
    const clean = sanitizeSettings({ ...raw, covers: raw.covers ?? this.covers });
    await fs.mkdir(path.dirname(this.file), { recursive: true });

    const index: Record<string, string> = {};
    for (const [key, name] of Object.entries(this.pending)) if (!(key in clean.covers)) index[key] = name;
    for (const [key, dataUrl] of Object.entries(clean.covers)) {
      const name = coverName(dataUrl);
      if (!this.files.has(name)) {
        await fs.mkdir(this.coverDir, { recursive: true });
        await writeAtomic(path.join(this.coverDir, name), Buffer.from(dataUrl.slice(JPEG_PREFIX.length), 'base64'));
        this.files.add(name);
      }
      index[key] = name;
    }

    const { covers, ...rest } = clean;
    await writeAtomic(this.file, JSON.stringify({ ...rest, coverFiles: index }, null, 2));
    this.covers = covers;

    // Delete replaced covers only once the settings no longer point at them.
    const used = new Set(Object.values(index));
    for (const name of [...this.files]) {
      if (used.has(name)) continue;
      this.files.delete(name);
      await fs.rm(path.join(this.coverDir, name), { force: true }).catch(() => undefined);
    }
    return clean;
  }
}
