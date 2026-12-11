import { net } from 'electron';
import type { HttpResponse } from '../core';
import { redirectTarget } from './redirect';

const MAX_RESPONSE_BYTES = 64 * 1024 * 1024;
const MAX_REDIRECTS = 5;
const TIMEOUT_MS = 20_000;

type Reply = HttpResponse | { location: string };

/**
 * One request, stopping at a redirect. `net.request` rather than `net.fetch`: the latter cannot hand a redirect
 * back (`redirect: 'manual'` just fails with "Redirect was cancelled").
 */
function once(url: string, method: string, headers: Record<string, string>, body: string | undefined): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const req = net.request({ url, method, redirect: 'manual', useSessionCookies: true });
    let settled = false;
    const finish = (done: () => void): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      done();
    };
    const fail = (e: Error): void =>
      finish(() => {
        reject(e);
        req.abort();
      });
    const timer = setTimeout(() => fail(new Error('The server did not respond in time')), TIMEOUT_MS);

    for (const [k, v] of Object.entries(headers)) req.setHeader(k, v);
    req.on('redirect', (_status, _method, location) =>
      finish(() => {
        resolve({ location });
        req.abort(); // we follow by hand, deciding what may go along
      }),
    );
    req.on('response', (res) => {
      const chunks: Buffer[] = [];
      let size = 0;
      res.on('data', (chunk: Buffer) => {
        size += chunk.length;
        if (size > MAX_RESPONSE_BYTES) fail(new Error('Response too large'));
        else chunks.push(chunk);
      });
      res.on('error', (e: Error) => fail(e));
      res.on('end', () => finish(() => resolve({ status: res.statusCode, text: Buffer.concat(chunks).toString('utf8') })));
    });
    req.on('error', fail);
    req.end(body);
  });
}

/** Follow redirects by hand so credentials (Authorization, X-Emby-Token, a password) never leak to another origin. */
export async function request(url: string, method: string, headers: Record<string, string>, body: string | undefined): Promise<HttpResponse> {
  for (let hop = 0; ; hop++) {
    const reply = await once(url, method, headers, body);
    if (!('location' in reply)) return reply;
    if (hop >= MAX_REDIRECTS) throw new Error('Too many redirects');
    ({ url, headers } = redirectTarget(url, reply.location, headers, body));
  }
}
