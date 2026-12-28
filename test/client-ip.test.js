import { describe, it, expect } from 'vitest';
import worker from '../src/index.js';
import { fetchJson, fetchText, makeRequest } from './helpers.js';

const app = worker;

describe('Client IP endpoints and routing', () => {
  it('GET /ip returns validated IPv4 with version 4 as JSON', async () => {
    const { res, data } = await fetchJson(app, '/ip', { ip: '203.0.113.10' });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/json; charset=utf-8');
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('x-ip-detection')).toBe('ok:cf-connecting-ip');
    expect(data).toEqual({ ip: '203.0.113.10', version: 4 });
  });

  it('GET /ip returns validated IPv6 (compressed, expanded, mapped) with correct version', async () => {
    const cases = [
      ['2001:db8::1', { ip: '2001:db8::1', version: 6 }],
      ['2001:0db8:0000:0000:0000:0000:0000:0001', { ip: '2001:db8::1', version: 6 }],
      ['::ffff:203.0.113.10', { ip: '203.0.113.10', version: 4 }],
      [
        '2401:4900:c0f5:761f:e9d7:8b47:1124:2285',
        { ip: '2401:4900:c0f5:761f:e9d7:8b47:1124:2285', version: 6 }
      ]
    ];
    for (const [input, expected] of cases) {
      const { res, data } = await fetchJson(app, '/ip', { ip: input });
      expect(res.status).toBe(200);
      expect(data).toEqual(expected);
      expect(res.headers.get('x-ip-detection')).toBe('ok:cf-connecting-ip');
    }
  });

  it('GET /ip/version derives version from the same detection logic for IPv4 and IPv6', async () => {
    const v4 = await fetchJson(app, '/ip/version', { ip: '203.0.113.10' });
    expect(v4.res.status).toBe(200);
    expect(v4.res.headers.get('content-type')).toBe('application/json; charset=utf-8');
    expect(v4.data).toBe(4);
    expect(v4.res.headers.get('x-ip-detection')).toBe('ok:cf-connecting-ip');

    const v6 = await fetchJson(app, '/ip/version', { ip: '2001:db8::1' });
    expect(v6.res.status).toBe(200);
    expect(v6.data).toBe(6);

    const mapped = await fetchJson(app, '/ip/version', { ip: '::ffff:203.0.113.10' });
    expect(mapped.data).toBe(4);
  });

  it('supports plain-text output on both endpoints via ?format=plain and Accept', async () => {
    const plainIp = await fetchText(app, '/ip?format=plain', { ip: '203.0.113.10' });
    expect(plainIp.res.status).toBe(200);
    expect(plainIp.res.headers.get('content-type')).toBe('text/plain; charset=utf-8');
    expect(plainIp.text).toBe('{"ip":"203.0.113.10","version":4}');

    const plainVersion = await fetchText(app, '/ip/version?format=plain', { ip: '2001:db8::1' });
    expect(plainVersion.res.status).toBe(200);
    expect(plainVersion.res.headers.get('content-type')).toBe('text/plain; charset=utf-8');
    expect(plainVersion.text).toBe('6');

    const acceptVersion = await fetchText(app, '/ip/version', {
      ip: '203.0.113.10',
      headers: { Accept: 'text/plain' }
    });
    expect(acceptVersion.res.headers.get('content-type')).toBe('text/plain; charset=utf-8');
    expect(acceptVersion.text).toBe('4');
  });

  it('normalizes /ip/ consistently with /ip and does not confuse routes', async () => {
    const slash = await fetchJson(app, '/ip/', { ip: '203.0.113.10' });
    expect(slash.res.status).toBe(200);
    expect(slash.data).toEqual({ ip: '203.0.113.10', version: 4 });

    const versionSlash = await fetchJson(app, '/ip/version/', { ip: '203.0.113.10' });
    expect(versionSlash.res.status).toBe(200);
    expect(versionSlash.data).toBe(4);

    for (const path of ['/ip/unknown', '/ip/version/extra', '/ip/4']) {
      const { res, data } = await fetchJson(app, path, { ip: '203.0.113.10' });
      expect(res.status).toBe(404);
      expect(data.error.code).toBe(404);
    }
  });

  it('returns null representation with diagnostic status when trusted IP is missing', async () => {
    const ipRes = await fetchJson(app, '/ip', { ip: null, cf: { colo: 'MRS' } });
    expect(ipRes.res.status).toBe(200);
    expect(ipRes.res.headers.get('cache-control')).toBe('no-store');
    expect(ipRes.res.headers.get('x-ip-detection')).toBe('missing:missing-trusted-ip-headers');
    expect(ipRes.data).toEqual({ ip: null, version: null });

    const versionRes = await fetchJson(app, '/ip/version', { ip: null, cf: { colo: 'MRS' } });
    expect(versionRes.res.status).toBe(200);
    expect(versionRes.res.headers.get('x-ip-detection')).toBe('missing:missing-trusted-ip-headers');
    expect(versionRes.data).toBeNull();

    const plain = await fetchText(app, '/ip/version?format=plain', { ip: null });
    expect(plain.text).toBe('null');
  });

  it('reports invalid trusted IP distinctly and ignores untrusted forwarding headers', async () => {
    const { res, data } = await fetchJson(app, '/ip', {
      ip: null,
      headers: {
        'CF-Connecting-IP': 'not-an-ip',
        'X-Forwarded-For': '198.51.100.1',
        'X-Real-IP': '198.51.100.2'
      }
    });
    expect(res.status).toBe(200);
    expect(res.headers.get('x-ip-detection')).toBe('invalid:invalid-cf-connecting-ip');
    expect(data).toEqual({ ip: null, version: null });
  });

  it('ignores forgeable fallback headers by default when CF-Connecting-IP is absent', async () => {
    const { data } = await fetchJson(app, '/ip', {
      ip: null,
      headers: { 'CF-Connecting-IPv6': '2401:db8::1', 'True-Client-IP': '203.0.113.7' }
    });
    expect(data).toEqual({ ip: null, version: null });
  });

  it('uses fallbacks when CF-Connecting-IP is absent and proxy trust is enabled', async () => {
    const env = { TRUST_PROXY_HEADERS: 'true' };
    const ipv6 = await fetchJson(app, '/ip', {
      ip: null,
      headers: { 'CF-Connecting-IPv6': '2401:db8::1' },
      env
    });
    expect(ipv6.res.headers.get('x-ip-detection')).toBe('ok:cf-connecting-ipv6');
    expect(ipv6.data).toEqual({ ip: '2401:db8::1', version: 6 });

    const tci = await fetchJson(app, '/ip/version', {
      ip: null,
      headers: { 'True-Client-IP': '203.0.113.7' },
      env
    });
    expect(tci.res.headers.get('x-ip-detection')).toBe('ok:true-client-ip');
    expect(tci.data).toBe(4);
  });

  it('exposes safe /diagnostics without recording actual IP addresses', async () => {
    const ip = '203.0.113.42';
    const { res, data, text } = await fetchJson(app, '/diagnostics', { ip });
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('x-robots-tag')).toBe('noindex, nofollow');
    expect(res.headers.get('x-ip-detection')).toBe('ok:cf-connecting-ip');
    expect(data.status).toBe('ok');
    expect(data.reason).toBe('cf-connecting-ip');
    expect(data.version).toBe(4);
    expect(data.headers.cfConnectingIp).toBe('present');
    expect(text).not.toContain(ip);

    const missing = await fetchJson(app, '/diagnostics', { ip: null, cf: { colo: 'MRS' } });
    expect(missing.data.status).toBe('missing');
    expect(missing.data.reason).toBe('missing-trusted-ip-headers');
    expect(missing.data.cfMetadataPresent).toBe(true);

    const invalid = await fetchJson(app, '/diagnostics', {
      ip: null,
      headers: { 'CF-Connecting-IP': '999.999.999.999' }
    });
    expect(invalid.data.status).toBe('invalid');
    expect(invalid.data.reason).toBe('invalid-cf-connecting-ip');
    expect(invalid.data.headers.cfConnectingIp).toBe('invalid');
    expect(invalid.text).not.toContain('999.999.999.999');

    const robots = await fetchText(app, '/robots.txt');
    expect(robots.text).toContain('Disallow: /diagnostics');
  });

  it('does not cache personalized IP responses across different clients', async () => {
    for (const path of ['/ip', '/ip/version', '/diagnostics']) {
      const a = await app.fetch(makeRequest(path, { ip: '203.0.113.10' }), {}, {});
      const b = await app.fetch(makeRequest(path, { ip: '2001:db8::1' }), {}, {});
      expect(a.headers.get('cache-control')).toBe('no-store');
      expect(b.headers.get('cache-control')).toBe('no-store');
      expect(await a.text()).not.toBe(await b.text());
    }
  });

  it('supports HEAD on /ip, /ip/version and /diagnostics', async () => {
    for (const path of ['/ip', '/ip/version', '/diagnostics']) {
      const res = await app.fetch(
        makeRequest(path, { method: 'HEAD', ip: '203.0.113.10' }),
        {},
        {}
      );
      expect(res.status).toBe(200);
      expect(res.headers.get('x-ip-detection') || res.headers.get('content-type')).toBeTruthy();
      expect(await res.text()).toBe('');
    }
  });
});
