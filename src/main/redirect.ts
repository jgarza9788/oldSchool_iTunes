/**
 * Where a redirected request goes next, and what it may take along. Credentials never follow a redirect to another
 * origin: headers are dropped, and a request with a body (a sign-in carries the password) is refused outright.
 */
export function redirectTarget(from: string, location: string, headers: Record<string, string>, body: string | undefined): { url: string; headers: Record<string, string> } {
  const next = new URL(location, from);
  if (next.protocol !== 'http:' && next.protocol !== 'https:') throw new Error('Redirect to a non-http(s) URL blocked');
  if (next.origin === new URL(from).origin) return { url: next.href, headers };
  if (body !== undefined) throw new Error(`The server redirected to ${next.origin}. Use that as the server address.`);
  return { url: next.href, headers: {} };
}
