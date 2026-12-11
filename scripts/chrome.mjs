// Finds a Chrome / Chromium / Edge to drive. Set CHROME to choose one yourself.
import { existsSync } from 'node:fs';

const candidates = [
  `${process.env.ProgramFiles}\\Google\\Chrome\\Application\\chrome.exe`,
  `${process.env['ProgramFiles(x86)']}\\Microsoft\\Edge\\Application\\msedge.exe`,
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
];

export const chrome = process.env.CHROME ?? candidates.find((p) => existsSync(p)) ?? 'google-chrome';
