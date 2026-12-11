// Renders the UI (offline demo library) in every iTunes version to PNGs with headless Chrome.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chrome } from './chrome.mjs';

const page = pathToFileURL(path.resolve('dist/renderer/index.html')).href;
const out = path.resolve('screenshots');
mkdirSync(out, { recursive: true });

const common = [
  ['songs', 'play=al1-0#/songs'],
  ['album', 'play=al1-0#/album/demo/al0-0'],
  ['artist', '#/artist/demo/ar0'],
  ['playlist', '#/playlist/demo/pl-road-trip'],
  ['nowplaying', 'play=al0-0#/nowplaying'],
  ['preferences', '#/preferences/general'],
];
const perSkin = {
  4: [],
  7: [['grid', 'view=grid&play=al1-0#/songs'], ['coverflow', 'view=coverflow&play=al1-0#/songs']],
  10: [['grid', 'view=grid#/songs'], ['coverflow', 'view=coverflow&play=al1-0#/songs']],
  11: [['albums', 'play=al1-0#/albums'], ['recent', '#/recent-played']],
};

const profile = mkdtempSync(path.join(os.tmpdir(), 'tunes-shot-'));
let failed = 0;
for (const theme of ['light', 'dark']) for (const [skin, extra] of Object.entries(perSkin)) {
  for (const [name, suffix] of [...common, ...extra]) {
    const [query, hash] = suffix.split('#');
    const url = `${page}?skin=${skin}&theme=${theme}${query ? `&${query}` : ''}#${hash}`;
    try {
      execFileSync(
        chrome,
        [
          '--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars', '--force-prefers-reduced-motion', `--user-data-dir=${profile}`,
          '--window-size=1280,800', '--virtual-time-budget=5000', `--screenshot=${path.join(out, `itunes${skin}${theme === 'dark' ? '-dark' : ''}-${name}.png`)}`,
          url,
        ],
        { stdio: 'pipe', timeout: 60000 },
      );
      console.log('ok  ', skin, theme, name);
    } catch (e) {
      failed++;
      console.log('FAIL', skin, theme, name, String(e.stderr ?? e.message).split('\n')[0]);
    }
  }
}
rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
process.exit(failed ? 1 : 0);
