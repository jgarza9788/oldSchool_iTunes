import { describe, expect, it } from 'vitest';
import { redirectTarget } from '../src/main/redirect';

const headers = { Authorization: 'secret' };

describe('redirectTarget', () => {
  it('keeps headers on the same origin, relative locations included', () => {
    expect(redirectTarget('http://a/x', '/y', headers, '{"Pw":"p"}')).toEqual({ url: 'http://a/y', headers });
  });

  it('drops headers when the origin changes', () => {
    expect(redirectTarget('http://a/x', 'http://b/y', headers, undefined)).toEqual({ url: 'http://b/y', headers: {} });
  });

  it('refuses to send a body to another origin', () => {
    expect(() => redirectTarget('http://a/login', 'https://a/login', headers, '{"Pw":"p"}')).toThrow('https://a');
  });

  it('refuses other protocols', () => {
    expect(() => redirectTarget('http://a/x', 'file:///etc/passwd', headers, undefined)).toThrow('blocked');
  });
});
