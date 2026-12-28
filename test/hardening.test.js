import { describe, it, expect } from 'vitest';
import app from '../src/index.js';
import { getEndpoints } from '../src/lib/endpoints.js';
import { getConfig } from '../src/lib/config.js';
import { resolveCors } from '../src/lib/cors.js';
import { extractMetadata } from '../src/lib/cloudflare.js';
import { fetchJson, fetchText, makeRequest } from './helpers.js';

const ALLOWLIST_ENV = { CORS_ALLOWED_ORIGINS: 'https://app.example.test' };

describe('Plain OPTIONS (no Origin)', () => {
  it('returns 204 with Allow on API and utility routes', async () => {
    for (const path of ['/ip', '/full', '/docs', '/health', '/']) {
      const res = await app.fetch(makeRequest(path, { method: 'OPTIONS' }), {}, {});
      expect(res.status, path).toBe(204);
      expect(res.headers.get('allow')).toBe('GET, HEAD, OPTIONS');
      expect(res.headers.get('cache-control')).toBe('no-store');
      expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    }
  });

  it('returns 404 for unknown routes', async () => {
    const { res, data } = await fetchJson(app, '/nope', { method: 'OPTIONS' });
    expect(res.status).toBe(404);
    expect(data.success).toBe(false);
  });
});

describe('CORS caching correctness', () => {
  it('adds Vary: Origin when an allowlist is configured, even without Origin', async () => {
    const { res } = await fetchJson(app, '/health', { env: ALLOWLIST_ENV });
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
    expect(res.headers.get('vary')).toContain('Origin');
  });

  it('does not vary on Origin for wildcard CORS', async () => {
    const { res } = await fetchJson(app, '/health');
    expect(res.headers.get('access-control-allow-origin')).toBe('*');
    expect(res.headers.get('vary') || '').not.toContain('Origin');
  });

  it('never reflects an unlisted origin', () => {
    const config = getConfig(ALLOWLIST_ENV);
    const decision = resolveCors(
      makeRequest('/ip', { headers: { Origin: 'https://evil.example.test' } }),
      config
    );
    expect(decision.allowed).toBe(false);
    expect(decision.allowOrigin).toBeNull();
  });

  it('rejects a malformed Origin header with 403', async () => {
    const { res } = await fetchJson(app, '/ip', { headers: { Origin: 'not a url' } });
    expect(res.status).toBe(403);
  });
});

describe('Spoofed headers and Pseudo IPv4', () => {
  it('ignores X-Forwarded-For, X-Real-IP and True-Client-IP when CF-Connecting-IP is absent', async () => {
    const { data } = await fetchJson(app, '/ip', {
      ip: null,
      headers: {
        'X-Forwarded-For': '198.51.100.9',
        'X-Real-IP': '198.51.100.10',
        'True-Client-IP': '198.51.100.11'
      }
    });
    expect(data).toEqual({ ip: null, version: null });
  });

  it('CF-Connecting-IP wins over conflicting forwarding headers even when proxy trust is on', async () => {
    const { data } = await fetchJson(app, '/ip', {
      ip: '203.0.113.5',
      headers: { 'X-Forwarded-For': '198.51.100.9', 'X-Real-IP': '198.51.100.10' },
      env: { TRUST_PROXY_HEADERS: 'true' }
    });
    expect(data.ip).toBe('203.0.113.5');
  });

  it('reports the real IPv6 when Pseudo IPv4 overwrote CF-Connecting-IP', async () => {
    const { res, data } = await fetchJson(app, '/ip', {
      ip: '240.1.2.3',
      headers: { 'CF-Connecting-IPv6': '2001:db8::7' }
    });
    expect(data).toEqual({ ip: '2001:db8::7', version: 6 });
    expect(res.headers.get('x-ip-detection')).toBe('ok:pseudo-ipv4-fallback');
  });

  it('does not report a Pseudo IPv4 as the client IP', async () => {
    const { res, data } = await fetchJson(app, '/ip', { ip: '240.1.2.3' });
    expect(data).toEqual({ ip: null, version: null });
    expect(res.headers.get('x-ip-detection')).toBe('missing:pseudo-ipv4-without-ipv6');
  });
});

describe('Per-request metadata isolation', () => {
  it('returns each request its own data and never allows shared caching', async () => {
    const a = await fetchJson(app, '/meta', {
      ip: '203.0.113.1',
      cf: { country: 'DE', city: 'Berlin' }
    });
    const b = await fetchJson(app, '/meta', {
      ip: '2001:db8::2',
      cf: { country: 'JP', city: 'Tokyo' }
    });
    expect(a.data.ip).toBe('203.0.113.1');
    expect(a.data.city).toBe('Berlin');
    expect(b.data.ip).toBe('2001:db8::2');
    expect(b.data.city).toBe('Tokyo');
    for (const res of [a.res, b.res]) {
      expect(res.headers.get('cache-control')).toBe('no-store');
      expect(res.headers.get('set-cookie')).toBeNull();
    }
  });

  it('every personalized endpoint is no-store and noindex', async () => {
    const paths = getEndpoints().map((e) => e.path);
    for (const path of [...paths, '/diagnostics']) {
      for (const query of ['', '?format=plain', '?format=xml']) {
        const res = await app.fetch(makeRequest(`${path}${query}`), {}, {});
        expect(res.headers.get('cache-control'), `${path}${query}`).toBe('no-store');
        expect(res.headers.get('x-robots-tag')).toContain('noindex');
      }
    }
  });
});

describe('Metadata sanitization', () => {
  it('returns null for malformed numeric and string fields', () => {
    const request = makeRequest('/meta', {
      cf: { latitude: '999', longitude: 'abc', asn: 0, country: '  ', timezone: 5 }
    });
    const meta = extractMetadata(request, getConfig({}));
    expect(meta.latitude).toBeNull();
    expect(meta.longitude).toBeNull();
    expect(meta.asn).toBeNull();
    expect(meta.country).toBeNull();
    expect(meta.timezone).toBeNull();
  });

  it('accepts numeric strings for coordinates and derives colo from CF-Ray', () => {
    const request = makeRequest('/meta', {
      headers: { 'CF-Ray': '8a1b2c3d4e5f6a7b-FRA' },
      cf: { latitude: '48.85', longitude: '2.35', asn: '3215' }
    });
    const meta = extractMetadata(request, getConfig({}));
    expect(meta.latitude).toBe(48.85);
    expect(meta.longitude).toBe(2.35);
    expect(meta.asn).toBe(3215);
    expect(meta.colo).toBe('FRA');
  });

  it('reads bot management fields only when well formed', () => {
    const request = makeRequest('/meta', {
      cf: { botManagement: { score: 30, verifiedBot: false }, clientTrustScore: 80 }
    });
    const meta = extractMetadata(request, getConfig({}));
    expect(meta.botScore).toBe(30);
    expect(meta.verifiedBot).toBe(false);
    expect(meta.clientTrustScore).toBe(80);
  });

  it('serves null location fields for every scalar when metadata is missing', async () => {
    for (const path of ['/country', '/city', '/latitude', '/asn', '/isp', '/timezone']) {
      const { data } = await fetchJson(app, path, { cf: undefined });
      expect(data, path).toBeNull();
    }
  });
});

describe('Configuration validation', () => {
  it('falls back to safe defaults for invalid values', () => {
    const config = getConfig({
      CORS_ALLOWED_ORIGINS: '  ,  ',
      TRUST_PROXY_HEADERS: 'maybe',
      CANONICAL_BASE_URL: 'javascript:alert(1)',
      DOCS_BASE_URL: 'ftp://example.test'
    });
    expect(config.corsAllowedOrigins).toEqual(['*']);
    expect(config.trustProxyHeaders).toBe(false);
    expect(config.canonicalBaseUrl).toBe('');
    expect(config.docsBaseUrl).toBe('');
  });

  it('parses boolean variants and strips path/query from base URLs', () => {
    expect(getConfig({ TRUST_PROXY_HEADERS: 'YES' }).trustProxyHeaders).toBe(true);
    expect(getConfig({ TRUST_PROXY_HEADERS: 'off' }).trustProxyHeaders).toBe(false);
    expect(getConfig({ TRUST_PROXY_HEADERS: true }).trustProxyHeaders).toBe(true);
    const config = getConfig({ CANONICAL_BASE_URL: 'https://x.example.test/path?q=1#h' });
    expect(config.canonicalBaseUrl).toBe('https://x.example.test');
  });
});

describe('SEO resources follow configuration', () => {
  const env = { CANONICAL_BASE_URL: 'https://geo.example.test' };
  const host = 'https://geo.example.test';

  it('robots.txt advertises the configured canonical sitemap', async () => {
    const { res, text } = await fetchText(app, '/robots.txt', { env, url: `${host}/robots.txt` });
    expect(res.headers.get('content-type')).toBe('text/plain; charset=utf-8');
    expect(text).toContain('Sitemap: https://geo.example.test/sitemap.xml');
    expect(text).toContain('Disallow: /diagnostics');
  });

  it('sitemap.xml uses canonical URLs and no personalized endpoints', async () => {
    const { res, text } = await fetchText(app, '/sitemap.xml', {
      env: { ...env, DOCS_BASE_URL: 'https://docs.example.test' },
      url: `${host}/sitemap.xml`
    });
    expect(res.headers.get('content-type')).toContain('application/xml');
    expect(text).toContain('https://geo.example.test/docs');
    expect(text).not.toContain('docs.example.test');
    expect(text).not.toContain('/full');
    expect(text).not.toContain('/diagnostics');
  });

  it('canonical host is never redirected (no loop) and redirect target is canonical', async () => {
    const ok = await app.fetch(makeRequest('/ip', { url: `${host}/ip` }), env, {});
    expect(ok.status).toBe(200);
    const redirected = await app.fetch(
      makeRequest('/ip?x=1', { url: 'https://worker.example.workers.dev/ip?x=1' }),
      env,
      {}
    );
    expect(redirected.status).toBe(301);
    expect(redirected.headers.get('location')).toBe('https://geo.example.test/ip?x=1');
  });

  it('redirect does not allow open redirects through the path', async () => {
    const res = await app.fetch(
      makeRequest('//evil.example.test', { url: 'https://w.workers.dev//evil.example.test/x' }),
      {},
      {}
    );
    expect(res.status).toBe(301);
    expect(new URL(res.headers.get('location')).host).toBe('ip.itisuniqueofficial.com');
  });
});

describe('Error responses', () => {
  it('uses the standard error shape without stack traces', async () => {
    const { res, data, text } = await fetchJson(app, '/does-not-exist');
    expect(res.status).toBe(404);
    expect(data.success).toBe(false);
    expect(data.error).toMatchObject({ code: 404, type: 'Not Found' });
    expect(text).not.toMatch(/at\s+\S+\s+\(|\.js:\d+/);
  });

  it('unsupported methods return 405 with Allow on every endpoint', async () => {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      const res = await app.fetch(makeRequest('/country', { method }), {}, {});
      expect(res.status).toBe(405);
      expect(res.headers.get('allow')).toBe('GET, HEAD, OPTIONS');
    }
  });

  it('XML output escapes hostile User-Agent values', async () => {
    const ua = '<script>alert(1)</script> & "q"';
    const { res, text } = await fetchText(app, '/ua?format=xml', { headers: { 'User-Agent': ua } });
    expect(res.headers.get('content-type')).toContain('application/xml');
    expect(text).not.toContain('<script>');
    expect(text).toContain('&lt;script&gt;');
  });

  it('HTML pages carry no inline script and a strict CSP', async () => {
    for (const path of ['/', '/docs']) {
      const { res, text } = await fetchText(app, path);
      expect(text).not.toMatch(/<script/i);
      expect(res.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
    }
  });
});
