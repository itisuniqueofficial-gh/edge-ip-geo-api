import { describe, it, expect } from 'vitest';
import worker from '../src/index.js';
import { renderDocsPage } from '../src/lib/docs.js';
import { renderHomePage } from '../src/lib/home.js';
import { makeRequest, fetchJson, fetchText } from './helpers.js';

const app = worker;

describe('CORS', () => {
  it('allows all origins by default', async () => {
    const { res } = await fetchJson(app, '/ip', {
      headers: { Origin: 'https://example.com' }
    });
    expect(res.headers.get('access-control-allow-origin')).toBe('*');
  });

  it('handles OPTIONS preflight', async () => {
    const res = await app.fetch(
      makeRequest('/ip', {
        method: 'OPTIONS',
        headers: {
          Origin: 'https://example.com',
          'Access-Control-Request-Method': 'GET'
        }
      }),
      {},
      {}
    );
    expect(res.status).toBe(204);
    expect(res.headers.get('access-control-allow-origin')).toBe('*');
    expect(res.headers.get('access-control-allow-methods')).toContain('GET');
    expect(res.headers.get('access-control-allow-methods')).toContain('OPTIONS');
  });

  it('rejects disallowed origin when allowlist is configured', async () => {
    const env = { CORS_ALLOWED_ORIGINS: 'https://allowed.example' };
    const { res, data } = await fetchJson(app, '/ip', {
      headers: { Origin: 'https://evil.example' },
      env
    });
    expect(res.status).toBe(403);
    expect(data.success).toBe(false);
    expect(data.error.message).toContain('Origin');
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('allows configured origin', async () => {
    const env = { CORS_ALLOWED_ORIGINS: 'https://allowed.example,https://also.example' };
    const { res, data } = await fetchJson(app, '/country', {
      headers: { Origin: 'https://also.example' },
      env
    });
    expect(res.status).toBe(200);
    expect(data).toBe('US');
    expect(res.headers.get('access-control-allow-origin')).toBe('https://also.example');
    expect(res.headers.get('vary')).toContain('Origin');
  });

  it('preflight rejects disallowed origin', async () => {
    const env = { CORS_ALLOWED_ORIGINS: 'https://allowed.example' };
    const res = await app.fetch(
      makeRequest('/ip', {
        method: 'OPTIONS',
        headers: {
          Origin: 'https://evil.example',
          'Access-Control-Request-Method': 'GET'
        }
      }),
      env,
      {}
    );
    expect(res.status).toBe(403);
  });

  it('preflight rejects disallowed method', async () => {
    const res = await app.fetch(
      makeRequest('/ip', {
        method: 'OPTIONS',
        headers: {
          Origin: 'https://example.com',
          'Access-Control-Request-Method': 'DELETE'
        }
      }),
      {},
      {}
    );
    expect(res.status).toBe(405);
  });
});

describe('Security headers', () => {
  it('includes security headers on JSON responses', async () => {
    const { res } = await fetchJson(app, '/ip');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('x-frame-options')).toBe('DENY');
    expect(res.headers.get('referrer-policy')).toBe('no-referrer');
    expect(res.headers.get('permissions-policy')).toContain('geolocation=()');
    expect(res.headers.get('content-security-policy')).toContain("default-src 'none'");
    expect(res.headers.get('strict-transport-security')).toContain('max-age=');
  });

  it('includes HTML-appropriate CSP on docs', async () => {
    const { res } = await fetchText(app, '/');
    const csp = res.headers.get('content-security-policy');
    expect(csp).toContain("default-src 'none'");
    expect(csp).toContain("style-src 'self' 'unsafe-inline'");
    expect(csp).not.toContain('script-src');
    expect(csp).not.toContain("'unsafe-eval'");
    expect(csp).toContain("frame-ancestors 'none'");
  });

  it('sets no-store on API responses', async () => {
    const { res } = await fetchJson(app, '/full');
    expect(res.headers.get('cache-control')).toBe('no-store');
  });

  it('sets cacheable headers on docs', async () => {
    const { res } = await fetchText(app, '/');
    expect(res.headers.get('cache-control')).toContain('max-age');
    expect(res.headers.get('cache-control')).not.toBe('no-store');
  });

  it('does not expose sensitive headers via /headers endpoint', async () => {
    const { data } = await fetchJson(app, '/headers', {
      headers: {
        Authorization: 'Bearer topsecret',
        Cookie: 'session=abc',
        'X-Forwarded-For': '198.51.100.1',
        'CF-Connecting-IP': '198.51.100.2',
        'X-Api-Key': 'secret',
        Accept: 'application/json',
        'User-Agent': 'SafeAgent/1.0'
      }
    });
    const keys = Object.keys(data).map((k) => k.toLowerCase());
    expect(keys).not.toContain('authorization');
    expect(keys).not.toContain('cookie');
    expect(keys).not.toContain('x-forwarded-for');
    expect(keys).not.toContain('cf-connecting-ip');
    expect(keys).not.toContain('x-api-key');
    expect(data['user-agent']).toBe('SafeAgent/1.0');
  });
});

describe('Error handling and routing', () => {
  it('returns 404 for unknown routes', async () => {
    const { res, data } = await fetchJson(app, '/does-not-exist');
    expect(res.status).toBe(404);
    expect(data.success).toBe(false);
    expect(data.error.code).toBe(404);
    expect(data.error.path).toBe('/does-not-exist');
  });

  it('returns 405 for unsupported methods on root', async () => {
    const { res, data } = await fetchJson(app, '/', { method: 'POST' });
    expect(res.status).toBe(405);
    expect(data.success).toBe(false);
  });

  it('returns 405 for PUT on API endpoint', async () => {
    const { res, data } = await fetchJson(app, '/ip', { method: 'PUT' });
    expect(res.status).toBe(405);
    expect(data.error.code).toBe(405);
  });

  it('returns 406 for invalid format', async () => {
    const { res, data } = await fetchJson(app, '/ip?format=yaml');
    expect(res.status).toBe(406);
    expect(data.error.message).toContain('Invalid format');
  });

  it('normalizes trailing slashes', async () => {
    const { res, data } = await fetchJson(app, '/ip/');
    expect(res.status).toBe(200);
    expect(data.ip).toBe('203.0.113.10');
  });
});

describe('Utility endpoints', () => {
  it('GET / returns the API homepage', async () => {
    const { res, text } = await fetchText(app, '/');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/html');
    expect(text).toContain('Edge IP Geo API');
    expect(text).toContain('/country');
    expect(text).toContain('Operational');
    expect(text).toContain('href="/docs"');
    expect(text).not.toContain('Usage examples');
  });

  it('GET /docs returns HTML docs', async () => {
    const { res, text } = await fetchText(app, '/docs');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/html');
    expect(text).toContain('Endpoints');
  });

  it('GET /health returns ok', async () => {
    const { res, data } = await fetchJson(app, '/health');
    expect(res.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.status).toBe('ok');
    expect(typeof data.timestamp).toBe('string');
  });

  it('GET /status returns operational status', async () => {
    const { res, data } = await fetchJson(app, '/status');
    expect(res.status).toBe(200);
    expect(data.status).toBe('operational');
    expect(data.service).toBe('edge-ip-geo-api');
    expect(data.version).toBe('1.0.0');
  });

  it('GET /version returns version', async () => {
    const { res, data } = await fetchJson(app, '/version');
    expect(res.status).toBe(200);
    expect(data).toEqual({ name: 'edge-ip-geo-api', version: '1.0.0' });
  });

  it('GET /robots.txt returns robots content', async () => {
    const { res, text } = await fetchText(app, '/robots.txt');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/plain');
    expect(text).toContain('User-agent: *');
  });

  it('GET /favicon.ico returns svg icon', async () => {
    const res = await app.fetch(makeRequest('/favicon.ico'), {}, {});
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('image/svg+xml');
    const body = await res.text();
    expect(body).toContain('<svg');
  });

  it('docs and homepage escape HTML-sensitive base URL', () => {
    for (const renderer of [renderDocsPage, renderHomePage]) {
      const html = renderer({ baseUrl: 'https://example.test/<script>alert(1)</script>' });
      expect(html).not.toContain('<script>alert(1)</script>');
      expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    }
  });
});

describe('IPv4/IPv6 endpoint behavior', () => {
  it('handles IPv6 client IP', async () => {
    const { data } = await fetchJson(app, '/ip', {
      ip: '2001:db8::42'
    });
    expect(data).toEqual({ ip: '2001:db8::42', version: 6 });
  });

  it('handles compressed IPv6', async () => {
    const { data } = await fetchJson(app, '/ip', { ip: '::1' });
    expect(data).toEqual({ ip: '::1', version: 6 });
  });

  it('handles expanded IPv6', async () => {
    const { data } = await fetchJson(app, '/ip', {
      ip: '2001:0db8:0000:0000:0000:ff00:0042:8329'
    });
    expect(data).toEqual({ ip: '2001:db8::ff00:42:8329', version: 6 });
  });

  it('handles IPv4-mapped IPv6 as IPv4', async () => {
    const { data } = await fetchJson(app, '/ip', { ip: '::ffff:203.0.113.10' });
    expect(data).toEqual({ ip: '203.0.113.10', version: 4 });
  });

  it('rejects invalid CF-Connecting-IP (no spoofed fallback)', async () => {
    const { data } = await fetchJson(app, '/ip', {
      ip: null,
      headers: { 'CF-Connecting-IP': 'not-an-ip', 'X-Forwarded-For': '198.51.100.1' }
    });
    expect(data).toEqual({ ip: null, version: null });
  });

  it('ignores X-Forwarded-For by default', async () => {
    const { data } = await fetchJson(app, '/ip', {
      ip: null,
      headers: { 'X-Forwarded-For': '198.51.100.1' },
      env: { TRUST_PROXY_HEADERS: 'false' }
    });
    expect(data).toEqual({ ip: null, version: null });
  });

  it('uses X-Forwarded-For only when explicitly trusted', async () => {
    const { data } = await fetchJson(app, '/ip', {
      ip: null,
      headers: { 'X-Forwarded-For': '198.51.100.1, 10.0.0.1' },
      env: { TRUST_PROXY_HEADERS: 'true' }
    });
    expect(data).toEqual({ ip: '198.51.100.1', version: 4 });
  });
});
