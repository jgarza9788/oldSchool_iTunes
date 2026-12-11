// UI smoke test: drives the built renderer in headless Chrome over the DevTools protocol,
// clicks through real interactions against the offline demo library and fails on any console error.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chrome } from './chrome.mjs';
import { pathToFileURL } from 'node:url';

const profile = mkdtempSync(path.join(os.tmpdir(), 'tunes-smoke-'));
const port = 9333 + Math.floor(Math.random() * 500);
const page = pathToFileURL(path.resolve('dist/renderer/index.html')).href;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const proc = spawn(chrome, ['--headless=new', '--no-sandbox', '--disable-gpu', `--remote-debugging-port=${port}`, '--window-size=1280,800', `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
const cleanup = () => proc.kill('SIGKILL');
process.on('exit', cleanup);

let target;
for (let i = 0; i < 50 && !target; i++) {
  try {
    const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
    target = list.find((t) => t.type === 'page');
  } catch {
    /* chrome still starting */
  }
  if (!target) await sleep(200);
}
if (!target) {
  console.error('Could not reach Chrome DevTools');
  process.exit(2);
}

const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let nextId = 1;
const pending = new Map();
const problems = [];
ws.onmessage = (m) => {
  const msg = JSON.parse(m.data);
  if (msg.id && pending.has(msg.id)) {
    pending.get(msg.id)(msg);
    pending.delete(msg.id);
  } else if (msg.method === 'Runtime.exceptionThrown') {
    problems.push(`exception: ${msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text}`);
  } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
    problems.push(`console.error: ${msg.params.args.map((a) => a.value ?? a.description).join(' ')}`);
  } else if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') {
    problems.push(`log: ${msg.params.entry.text} ${msg.params.entry.url ?? ''}`);
  }
};
const send = (method, params = {}) =>
  new Promise((resolve) => {
    const id = nextId++;
    pending.set(id, resolve);
    ws.send(JSON.stringify({ id, method, params }));
  });
const ev = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description ?? 'eval failed');
  return r.result.result.value;
};

await send('Runtime.enable');
await send('Log.enable');
await send('Page.enable');

const failures = [];
let passed = 0;
const check = (name, cond, extra = '') => {
  if (cond) passed++;
  else failures.push(`${name} ${extra}`);
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + extra}`);
};
const nav = async (hash) => {
  await ev(`location.hash = ${JSON.stringify(hash)}`);
  await sleep(450);
};
const text = (sel) => ev(`document.querySelector(${JSON.stringify(sel)})?.textContent ?? null`);
const count = (sel) => ev(`document.querySelectorAll(${JSON.stringify(sel)}).length`);
const click = (sel, i = 0) => ev(`(document.querySelectorAll(${JSON.stringify(sel)})[${i}])?.click() ?? 'missing'`);

const dbl = (sel, i = 0) => ev(`document.querySelectorAll(${JSON.stringify(sel)})[${i}].dispatchEvent(new MouseEvent('dblclick',{bubbles:true}))`);
const context = (sel, i = 0) => ev(`document.querySelectorAll(${JSON.stringify(sel)})[${i}].dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:600,clientY:300}))`);
const type = (sel, value) => ev(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); el.value = ${JSON.stringify(value)}; el.dispatchEvent(new Event('input', { bubbles: true })); })()`);
const menuItem = (label) => ev(`[...document.querySelectorAll('.menu button')].find((b) => b.textContent.startsWith(${JSON.stringify(label)}))?.click() ?? 'missing'`);
const key = (init) => ev(`document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...${JSON.stringify(init)} }))`);
const skin = () => ev(`document.documentElement.dataset.skin`);
const rows = '.main .row';

await send('Page.navigate', { url: page + '#/songs' });
await sleep(1500);

check('app boots in iTunes 7', (await count('.shell')) === 1 && (await skin()) === '7');
check('source list shows the library and playlists', (await count('.sidebar .nav-item')) >= 10);
check('song list loads', (await count(rows)) > 100, `rows=${await count(rows)}`);
check('status bar counts songs', /songs/.test((await text('.status-text')) ?? ''));

// playing
const third = await text(`${rows}:nth-child(4) .c-title`);
await dbl(rows, 2);
await sleep(500);
check('double-click plays that song', (await text('.lcd-title')) === third, `${await text('.lcd-title')} vs ${third}`);
const pos1 = await text('.scrubber .elapsed');
await sleep(1600);
check('playback position advances', pos1 !== (await text('.scrubber .elapsed')));
await click('.transport .next');
await sleep(400);
const after = await text('.lcd-title');
check('next moves on', (await count('.row.playing')) === 1 && (await text('.row.playing .c-title')) === after);
await key({ code: 'Space', key: ' ' });
await sleep(200);
check('space pauses', (await ev(`document.querySelector('.round.play').title`)) === 'Play');
await key({ code: 'Space', key: ' ' });
await click('.statusbar .shuffle');
await click('.statusbar .repeat');
await sleep(200);
check('shuffle and repeat toggle', (await count('.statusbar .tool.on')) === 2);
await click('.statusbar .shuffle');

// sorting
const names = () => ev(`[...document.querySelectorAll('.main .row .c-title')].slice(0, 5).map((e) => e.textContent).join('|')`);
const asc = await names();
await click('.thead .th.c-title');
await sleep(500);
check('Name header flips the order', (await names()) !== asc && /▼/.test((await text('.th.on')) ?? ''));
await click('.thead .th.c-time');
await sleep(500);
const times = await ev(`[...document.querySelectorAll('.main .row .c-time')].slice(0, 12).map((e) => { const [m, s] = e.textContent.split(':').map(Number); return m * 60 + s; })`);
check('sorting by time orders by length', times.every((d, i) => i === 0 || d >= times[i - 1]), JSON.stringify(times));

// context menu, love, playlists
await context(rows, 0);
await sleep(200);
check('right-click opens the song menu', (await count('.menu')) === 1);
await menuItem('Love');
await sleep(300);
check('Love marks the song', (await count('.row .like.on')) === 1);
await context(rows, 1);
await sleep(100);
await menuItem('Add to Playlist');
await sleep(300);
await menuItem('New Playlist');
await sleep(300);
await type('.sheet input', 'Smoke Mix');
await sleep(150);
await click('.sheet .btn.primary');
await sleep(800);
check('new playlist opens with the song in it', (await text('.page-info h1')) === 'Smoke Mix' && (await count(rows)) === 1);
check('and appears in the source list', await ev(`[...document.querySelectorAll('.nav-label')].some((e) => e.textContent === 'Smoke Mix')`));

await nav('#/loved');
check('Loved lists the loved song', (await count(rows)) === 1);
await nav('#/recent-played');
check('Recently Played has history', (await count(rows)) >= 2);
await nav('#/recent-added');
check('Recently Added shows albums', (await count('.album-cell')) > 10);

// albums and artists
await nav('#/albums');
check('album grid renders', (await count('.album-cell')) >= 20);
await click('.album-art');
await sleep(500);
check('clicking an album opens its page', (await count('.page-head')) === 1 && (await count(rows)) >= 8);
await nav('#/artist/demo/ar0');
check('artist view: list plus albums', (await count('.artist-list li')) === 14 && (await count('.disc')) === 3);

// search
await type('.search input', 'aurora');
await sleep(900);
check('typing searches', (await ev('location.hash')) === '#/search/aurora' && (await count('.album-cell')) === 3);

// views
await nav('#/songs');
await click('.views button', 1);
await sleep(500);
check('grid view', (await count('.album-grid')) === 1);
await click('.views button', 2);
await sleep(600);
check('Cover Flow view', (await count('.flow-cover')) > 5);
const caption = await text('.flow-caption strong');
await ev(`document.querySelector('.flow').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true,cancelable:true}))`);
await sleep(500);
check('arrow keys move through Cover Flow', (await text('.flow-caption strong')) !== caption);
await click('.views button', 0);
await sleep(400);

// now playing
await nav('#/nowplaying');
check('Up Next shows the queue', (await count('.np-queue li')) > 3);
await ev(`[...document.querySelectorAll('.np-actions .btn')].find((b) => b.textContent === 'Visualizer').click()`);
await sleep(300);
check('visualizer opens', (await count('canvas.np-viz')) === 1);

// switching versions from Preferences
await key({ key: ',', ctrlKey: true });
await sleep(400);
check('Ctrl+, opens Preferences with four versions', (await count('.skin-card')) === 4);
const pick = async (v) => {
  await nav('#/preferences/general');
  await click(`.skin-card[data-version="${v}"]`);
  await sleep(300);
};
await pick('4');
await nav('#/songs');
check('iTunes 4: column browser, no view switcher', (await skin()) === '4' && (await count('.column')) === 2 && (await count('.views')) === 0);
await ev(`[...document.querySelectorAll('.column')[0].querySelectorAll('button')].find((b) => b.textContent === 'Delta Kite').click()`);
await sleep(600);
const filtered = await ev(`[...document.querySelectorAll('.main .row .c-artist')].every((e) => e.textContent === 'Delta Kite')`);
check('picking an artist filters albums and songs', filtered && (await ev(`document.querySelectorAll('.column')[1].querySelectorAll('li').length`)) === 4);
await click('.toolbar .browse');
await sleep(300);
check('the eye button hides the browser', (await count('.column')) === 0);

await pick('10');
check('iTunes 10: upright window buttons', (await skin()) === '10' && (await count('.lights.vertical')) === 1 && (await count('.titlebar')) === 0);
await pick('11');
await nav('#/albums');
check('iTunes 11: tabs instead of a source list', (await count('.tabs a')) === 5 && (await count('.sidebar')) === 0);
await click('.album-art', 1);
await sleep(600);
check('albums open in place', (await count('.expanded .row')) >= 8);
const sameRow = await ev(`(() => { const c = [...document.querySelectorAll('.album-cell')]; return Math.abs(c[0].offsetTop - c[3].offsetTop) < 2 && document.querySelector('.expanded').offsetTop > c[1].offsetTop; })()`);
check('the open panel sits under its row', sameRow);
check('the choice is saved', (await ev(`window.__settings.value.skin`)) === '11');

// dark mode, in every version
const theme = () => ev(`document.documentElement.dataset.theme`);
const luma = (sel) => ev(`(() => { const [r, g, b] = getComputedStyle(document.querySelector(${JSON.stringify(sel)})).backgroundColor.match(/[\\d.]+/g).map(Number); return (r + g + b) / 3; })()`);
await nav('#/preferences/general');
await click('[data-appearance="dark"]');
await sleep(300);
check('Appearance: Dark switches the theme and is saved', (await theme()) === 'dark' && (await ev(`window.__settings.value.appearance`)) === 'dark');
for (const v of ['4', '7', '10', '11']) {
  await pick(v);
  await nav('#/songs');
  check(`iTunes ${v} dark: dark content`, (await theme()) === 'dark' && (await luma('.main')) < 70, `luma=${await luma('.main')}`);
}
await nav('#/preferences/general');
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
await click('[data-appearance="system"]');
await sleep(300);
const sysLight = await theme();
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });
await sleep(300);
check('Match System follows the OS', sysLight === 'light' && (await theme()) === 'dark', `${sysLight} -> ${await theme()}`);
await send('Emulation.setEmulatedMedia', { features: [] });
await click('[data-appearance="light"]');
await sleep(300);
check('back to Light', (await theme()) === 'light' && (await luma('.main')) > 200);

// mini player at its real window size
mkdirSync('screenshots', { recursive: true });
for (const v of ['4', '7', '10', '11']) {
  await send('Emulation.clearDeviceMetricsOverride');
  await pick(v);
  await click('.to-mini');
  await send('Emulation.setDeviceMetricsOverride', { width: 360, height: 150, deviceScaleFactor: 1, mobile: false });
  await sleep(400);
  const fit = await ev(`(() => { const c = document.querySelector('.mini-controls').getBoundingClientRect(); return { bottom: c.bottom, right: c.right, w: innerWidth, h: innerHeight }; })()`);
  check(`iTunes ${v} mini player fits its window`, fit.bottom <= fit.h && fit.right <= fit.w, JSON.stringify(fit));
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(`screenshots/itunes${v}-mini.png`, Buffer.from(shot.result.data, 'base64'));
  await key({ key: 'Escape' });
  await sleep(300);
}

check('no console errors or exceptions', problems.length === 0, problems.slice(0, 5).join('\n'));
console.log(`\n${passed} passed, ${failures.length} failed`);
ws.close();
cleanup();
process.exit(failures.length ? 1 : 0);
