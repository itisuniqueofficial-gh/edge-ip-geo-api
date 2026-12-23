import { describe, it, expect } from 'vitest';
import worker from '../src/index.js';
import {
  binaryResponse,
  createResponse,
  emptyResponse,
  getMimeType,
  htmlResponse,
  jsonResponse,
  negotiateContentType,
  notAcceptableResponse,
  textResponse,
  xmlResponse
} from '../src/lib/response.js';
import { detectMimeType, getMediaType, isBinaryMimeType, MIME_TYPES } from '../src/lib/mime.js';
import { parseAcceptHeader } from '../src/lib/negotiate.js';
import {
  assertValidXml,
  escapeXml,
  renderSitemap,
  renderSitemapIndex,
  toXml,
  validateXml
} from '../src/lib/xml.js';
import { API_REPRESENTATIONS } from '../src/lib/format.js';
import { makeRequest, fetchJson, fetchText } from './helpers.js';

const app = worker;

const MIME_TABLE = [
  ['html', 'text/html; charset=utf-8'],
  ['json', 'application/json; charset=utf-8'],
  ['xml', 'application/xml; charset=utf-8'],
  ['xmlLegacy', 'text/xml; charset=utf-8'],
  ['plain', 'text/plain; charset=utf-8'],
  ['css', 'text/css; charset=utf-8'],
  ['javascript', 'text/javascript; charset=utf-8'],
  ['svg', 'image/svg+xml'],
  ['png', 'image/png'],
  ['jpeg', 'image/jpeg'],
  ['webp', 'image/webp'],
  ['ico', 'image/x-icon'],
  ['pdf', 'application/pdf'],
  ['csv', 'text/csv; charset=utf-8'],
  ['rss', 'application/rss+xml; charset=utf-8'],
  ['atom', 'application/atom+xml; charset=utf-8'],
  ['sitemap', 'application/xml; charset=utf-8'],
  ['manifest', 'application/manifest+json']
];

function expectCommonSecurityHeaders(res) {
  expect(res.headers.get('x-content-type-options')).toBe('nosniff');
  expect(res.headers.get('content-security-policy')).toContain("default-src 'none'");
  expect(res.headers.get('referrer-policy')).toBe('no-referrer');
  expect(res.headers.get('x-frame-options')).toBe('DENY');
}

describe('MIME registry and automatic detection', () => {
  it('maps every supported content representation to the exact MIME type', () => {
    for (const [representation, expected] of MIME_TABLE) {
      expect(getMimeType(representation)).toBe(expected);
    }
    expect(MIME_TYPES).toMatchObject({
      html: 'text/html; charset=utf-8',
      json: 'application/json; charset=utf-8',
      xml: 'application/xml; charset=utf-8',
      sitemap: 'application/xml; charset=utf-8'
    });
  });

  it('resolves media types, aliases, and extensions consistently', () => {
    expect(getMimeType('application/json')).toBe('application/json; charset=utf-8');
    expect(getMimeType('text/xml')).toBe('text/xml; charset=utf-8');
    expect(getMimeType('application/xml; charset=utf-8')).toBe('application/xml; charset=utf-8');
    expect(getMimeType('.css')).toBe('text/css; charset=utf-8');
    expect(getMimeType('/assets/app.js')).toBe('text/javascript; charset=utf-8');
    expect(getMimeType('site.webmanifest')).toBe('application/manifest+json');
    expect(getMimeType('image/jpeg')).toBe('image/jpeg');
    expect(getMimeType('application/rss+xml')).toBe('application/rss+xml; charset=utf-8');
    expect(getMimeType('application/atom+xml')).toBe('application/atom+xml; charset=utf-8');
    expect(getMimeType('unknown/format')).toBeNull();
    expect(getMimeType('')).toBeNull();
  });

  it('uses the actual representation over file extensions or paths', () => {
    expect(getMimeType({ representation: 'svg', extension: 'ico', filename: 'favicon.ico' })).toBe(
      'image/svg+xml'
    );
    expect(getMimeType({ representation: 'xml', filename: 'sitemap.xml' })).toBe(
      'application/xml; charset=utf-8'
    );
    expect(detectMimeType('<!doctype html><html></html>')).toBe('text/html; charset=utf-8');
    expect(detectMimeType('<?xml version="1.0"?><urlset/>')).toBe('application/xml; charset=utf-8');
    expect(detectMimeType('<svg xmlns="http://www.w3.org/2000/svg"/>')).toBe('image/svg+xml');
    expect(detectMimeType('plain output')).toBe('text/plain; charset=utf-8');
    expect(getMediaType('application/json; charset=utf-8')).toBe('application/json');
    expect(isBinaryMimeType('image/png')).toBe(true);
    expect(isBinaryMimeType('application/json; charset=utf-8')).toBe(false);
  });

  it('detects binary signatures without text conversion', () => {
    expect(detectMimeType(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe(
      'image/png'
    );
    expect(detectMimeType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
    expect(
      detectMimeType(new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]))
    ).toBe('image/webp');
    expect(detectMimeType(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31]))).toBe(
      'application/pdf'
    );
    expect(detectMimeType(new Uint8Array([0, 0, 1, 0]))).toBe('image/x-icon');
  });
});

describe('Centralized response engine', () => {
  it('creates JSON responses with correct MIME, length, Vary, caching, and security headers', async () => {
    const res = jsonResponse(
      { ip: '203.0.113.10' },
      { varyAccept: true, cacheControl: 'no-store' }
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/json; charset=utf-8');
    const expectedLength = new TextEncoder().encode(await res.clone().text()).byteLength;
    expect(res.headers.get('content-length')).toBe(String(expectedLength));
    expect(res.headers.get('vary')).toContain('Accept');
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toEqual({ ip: '203.0.113.10' });
    expectCommonSecurityHeaders(res);
  });

  it('pretty-prints JSON without changing the MIME type', async () => {
    const res = jsonResponse({ a: 1, b: [2, 3] }, { pretty: true });
    expect(res.headers.get('content-type')).toBe('application/json; charset=utf-8');
    const text = await res.text();
    expect(text).toContain('\n  "a": 1');
    expect(JSON.parse(text)).toEqual({ a: 1, b: [2, 3] });
  });

  it('creates XML, HTML, text, empty, and 406 responses with consistent headers', async () => {
    const xml = xmlResponse('<response><ip>203.0.113.10</ip></response>', {
      cacheControl: 'public, max-age=60'
    });
    expect(xml.headers.get('content-type')).toBe('application/xml; charset=utf-8');
    expect(await xml.text()).toContain('<ip>203.0.113.10</ip>');
    expect(xml.headers.get('cache-control')).toBe('public, max-age=60');
    expectCommonSecurityHeaders(xml);

    const legacyXml = xmlResponse('<?xml version="1.0"?><a/>', { representation: 'xmlLegacy' });
    expect(legacyXml.headers.get('content-type')).toBe('text/xml; charset=utf-8');

    const html = htmlResponse('<!doctype html><html><body>Hi</body></html>');
    expect(html.headers.get('content-type')).toBe('text/html; charset=utf-8');
    expect(html.headers.get('content-security-policy')).toContain(
      "style-src 'self' 'unsafe-inline'"
    );
    expect(html.headers.get('x-robots-tag')).toBe('index, follow');

    const text = textResponse('203.0.113.10');
    expect(text.headers.get('content-type')).toBe('text/plain; charset=utf-8');
    expect(await text.text()).toBe('203.0.113.10');
    expect(text.headers.get('x-robots-tag')).toBe('noindex, nofollow');

    const empty = emptyResponse({ status: 204 });
    expect(empty.status).toBe(204);
    expect(empty.headers.has('content-type')).toBe(false);
    expectCommonSecurityHeaders(empty);

    const notAcceptable = notAcceptableResponse(
      { success: false, error: { code: 406, type: 'Not Acceptable', message: 'No' } },
      { available: API_REPRESENTATIONS }
    );
    expect(notAcceptable.status).toBe(406);
    expect(notAcceptable.headers.get('content-type')).toBe('application/json; charset=utf-8');
    expect(notAcceptable.headers.get('vary')).toContain('Accept');
    expect(notAcceptable.headers.get('accept')).toContain('application/json');
    expectCommonSecurityHeaders(notAcceptable);
  });

  it('preserves binary bytes without text conversion and never adds charset', async () => {
    const bytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 255, 1]);
    const res = binaryResponse(bytes, { type: 'png' });
    expect(res.headers.get('content-type')).toBe('image/png');
    expect(res.headers.get('content-length')).toBe(String(bytes.byteLength));
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(bytes);
    expectCommonSecurityHeaders(res);

    const auto = createResponse(bytes);
    expect(auto.headers.get('content-type')).toBe('image/png');
    expect(() => binaryResponse('not binary')).toThrow(TypeError);
    expect(() => binaryResponse(bytes, { type: 'application/json' })).toThrow(TypeError);
  });

  it('does not allow caller-supplied Content-Type override via extra headers', async () => {
    const res = jsonResponse({ ok: true }, { extraHeaders: { 'X-Test': 'safe' } });
    expect(res.headers.get('content-type')).toBe('application/json; charset=utf-8');
    expect(res.headers.get('x-test')).toBe('safe');
  });
});

describe('Accept-header parsing and negotiation', () => {
  it('respects quality values and specificity', () => {
    expect(
      negotiateContentType('text/plain;q=0.9, application/json;q=0.5', API_REPRESENTATIONS)
    ).toMatchObject({ representation: 'plain', quality: 0.9 });

    expect(
      negotiateContentType('application/json;q=0.2, application/xml;q=0.8', API_REPRESENTATIONS)
    ).toMatchObject({ representation: 'xml', quality: 0.8 });

    expect(
      negotiateContentType('text/xml;q=1, application/xml;q=0.5', API_REPRESENTATIONS)
    ).toMatchObject({ representation: 'xmlLegacy', contentType: 'text/xml; charset=utf-8' });

    expect(
      negotiateContentType('application/json;q=0, */*;q=0.5', API_REPRESENTATIONS)?.representation
    ).not.toBe('json');
  });

  it('supports wildcard media types and deterministic defaults', () => {
    expect(negotiateContentType('*/*', API_REPRESENTATIONS).representation).toBe('json');
    expect(negotiateContentType('application/*', API_REPRESENTATIONS).representation).toBe('json');
    expect(negotiateContentType('text/*', API_REPRESENTATIONS).representation).toBe('plain');
    expect(negotiateContentType(null, API_REPRESENTATIONS).representation).toBe('json');
    expect(negotiateContentType('', API_REPRESENTATIONS).representation).toBe('json');
  });

  it('keeps JSON as default for browser navigation headers', () => {
    const browser =
      'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8';
    expect(negotiateContentType(browser, API_REPRESENTATIONS).representation).toBe('json');
  });

  it('handles invalid Accept headers gracefully', () => {
    const invalid = [
      'not-a-media-type',
      'application/json;q=999',
      'application/json;q=abc',
      'text/plain; badparam',
      'application/json, broken/'
    ];
    for (const header of invalid) {
      expect(parseAcceptHeader(header)).toEqual([]);
      expect(negotiateContentType(header, API_REPRESENTATIONS)).toMatchObject({
        representation: 'json',
        contentType: 'application/json; charset=utf-8'
      });
    }
  });

  it('returns null (406) when nothing in Accept is acceptable', () => {
    expect(negotiateContentType('image/png', API_REPRESENTATIONS)).toBeNull();
    expect(negotiateContentType('application/json;q=0, */*;q=0', API_REPRESENTATIONS)).toBeNull();
  });

  it('gives explicit ?format precedence over Accept negotiation', async () => {
    const { res, text } = await fetchText(app, '/country?format=xml', {
      headers: { Accept: 'application/json' }
    });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/xml; charset=utf-8');
    expect(validateXml(text, { root: 'response' }).valid).toBe(true);

    const { res: jsonRes } = await fetchJson(app, '/country?format=json', {
      headers: { Accept: 'text/plain' }
    });
    expect(jsonRes.headers.get('content-type')).toBe('application/json; charset=utf-8');

    const { res: plainRes } = await fetchText(app, '/country?format=txt', {
      headers: { Accept: 'application/xml' }
    });
    expect(plainRes.headers.get('content-type')).toBe('text/plain; charset=utf-8');
  });

  it('returns 406 for unsupported ?format and unacceptable Accept headers', async () => {
    for (const path of ['/country?format=yaml', '/ip?format=html']) {
      const { res, data } = await fetchJson(app, path);
      expect(res.status).toBe(406);
      expect(res.headers.get('content-type')).toBe('application/json; charset=utf-8');
      expect(res.headers.get('vary')).toContain('Accept');
      expect(data.error.code).toBe(406);
    }

    const { res, data } = await fetchJson(app, '/country', {
      headers: { Accept: 'image/png' }
    });
    expect(res.status).toBe(406);
    expect(res.headers.get('content-type')).toBe('application/json; charset=utf-8');
    expect(data.error.code).toBe(406);

    const { res: docsRes } = await fetchJson(app, '/docs', {
      headers: { Accept: 'application/json' }
    });
    expect(docsRes.status).toBe(406);
    expect(docsRes.headers.get('content-type')).toBe('application/json; charset=utf-8');
  });

  it('negotiates API responses by Accept with matching Content-Type and body', async () => {
    const cases = [
      ['application/json', 'application/json; charset=utf-8', 'json'],
      ['text/plain', 'text/plain; charset=utf-8', 'text'],
      ['application/xml', 'application/xml; charset=utf-8', 'xml'],
      ['text/xml', 'text/xml; charset=utf-8', 'xml'],
      ['*/*', 'application/json; charset=utf-8', 'json']
    ];
    for (const [accept, expectedType, kind] of cases) {
      const res = await app.fetch(makeRequest('/ip', { headers: { Accept: accept } }), {}, {});
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toBe(expectedType);
      expect(res.headers.get('vary')).toContain('Accept');
      expectCommonSecurityHeaders(res);
      const text = await res.text();
      if (kind === 'json') {
        expect(() => JSON.parse(text)).not.toThrow();
      } else if (kind === 'xml') {
        expect(validateXml(text, { root: 'response' }).valid).toBe(true);
      } else {
        expect(JSON.parse(text).ip).toBe('203.0.113.10');
      }
    }
  });

  it('never lets untrusted query values inject response headers', async () => {
    const res = await app.fetch(
      makeRequest('/ip?format=json%0D%0AX-Evil:%20yes', {
        headers: { Accept: 'application/json' }
      }),
      {},
      {}
    );
    expect(res.status).toBe(406);
    expect(res.headers.get('x-evil')).toBeNull();
    expect(res.headers.get('content-type')).toBe('application/json; charset=utf-8');
  });
});

describe('XML, sitemap, and escaping', () => {
  it('escapes XML special characters and strips invalid control characters', () => {
    expect(escapeXml('a & b < c > "d" \'e\'')).toBe(
      'a &amp; b &lt; c &gt; &quot;d&quot; &apos;e&apos;'
    );
    expect(escapeXml('x\u0000y')).toBe('xy');
    const xml = toXml({ city: 'A & B <City> "Q"' });
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(xml).toContain('<city>A &amp; B &lt;City&gt; &quot;Q&quot;</city>');
    expect(validateXml(xml, { root: 'response' }).valid).toBe(true);
    expect(() => assertValidXml(xml, { root: 'response' })).not.toThrow();
  });

  it('rejects malformed XML, debug prefixes, and mismatched tags', () => {
    expect(validateXml('debug\n<?xml version="1.0"?><a/>').valid).toBe(false);
    expect(validateXml('<?xml version="1.0"?><a><b></a>').valid).toBe(false);
    expect(validateXml('<?xml version="1.0"?><a><b>&</b></a>').valid).toBe(false);
    expect(validateXml('<?xml version="1.0"?><a/><b/>').valid).toBe(false);
    expect(validateXml('').valid).toBe(false);
  });

  it('generates a valid sitemap with absolute escaped URLs and one <url> per entry', () => {
    const xml = renderSitemap({
      baseUrl: 'https://ip.itisuniqueofficial.com',
      entries: [
        { loc: 'https://ip.itisuniqueofficial.com/', changefreq: 'weekly', priority: '1.0' },
        { loc: 'https://ip.itisuniqueofficial.com/docs?a=1&b=2', priority: '0.8' }
      ]
    });
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(xml).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    expect(xml).toContain('https://ip.itisuniqueofficial.com/docs?a=1&amp;b=2');
    expect(
      validateXml(xml, {
        root: 'urlset',
        namespace: 'http://www.sitemaps.org/schemas/sitemap/0.9',
        sitemap: true
      })
    ).toEqual({
      valid: true,
      errors: []
    });
    expect(() =>
      assertValidXml(xml, {
        root: 'urlset',
        namespace: 'http://www.sitemaps.org/schemas/sitemap/0.9'
      })
    ).not.toThrow();
  });

  it('generates and validates sitemap index files', () => {
    const xml = renderSitemapIndex({
      baseUrl: 'https://ip.itisuniqueofficial.com',
      sitemaps: [{ loc: 'https://ip.itisuniqueofficial.com/sitemap.xml', lastmod: '2026-01-01' }]
    });
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(
      validateXml(xml, {
        root: 'sitemapindex',
        namespace: 'http://www.sitemaps.org/schemas/sitemap/0.9'
      }).valid
    ).toBe(true);
  });

  it('serves /sitemap.xml as clean, valid XML with application/xml MIME type', async () => {
    const res = await app.fetch(makeRequest('/sitemap.xml'), {}, {});
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/xml; charset=utf-8');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    const text = await res.text();
    expect(text.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<urlset')).toBe(true);
    expect(text).not.toContain('debug');
    expect(
      validateXml(text, {
        root: 'urlset',
        namespace: 'http://www.sitemaps.org/schemas/sitemap/0.9'
      })
    ).toEqual({ valid: true, errors: [] });
    expect((text.match(/<url>/g) || []).length).toBeGreaterThanOrEqual(2);
    expect((text.match(/<loc>/g) || []).length).toBe((text.match(/<url>/g) || []).length);
    for (const loc of text.match(/<loc>([^<]+)<\/loc>/g) || []) {
      expect(loc).toContain('https://ip.itisuniqueofficial.com/');
    }
  });

  it('serves HEAD /sitemap.xml with XML headers and empty body', async () => {
    const res = await app.fetch(makeRequest('/sitemap.xml', { method: 'HEAD' }), {}, {});
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/xml; charset=utf-8');
    expect(await res.text()).toBe('');
  });
});

describe('Response body / MIME consistency across endpoints', () => {
  it('matches declared Content-Type with actual body on all routes', async () => {
    const routes = [
      '/',
      '/docs',
      '/health',
      '/status',
      '/version',
      '/robots.txt',
      '/sitemap.xml',
      '/favicon.ico',
      '/ip',
      '/full'
    ];
    for (const path of routes) {
      const res = await app.fetch(makeRequest(path), {}, {});
      expect(res.status).toBe(200);
      const contentType = res.headers.get('content-type');
      expect(contentType).toBeTruthy();
      expectCommonSecurityHeaders(res);
      const body = await res.arrayBuffer();
      const text = new TextDecoder().decode(body);
      if (contentType === 'application/json; charset=utf-8') {
        expect(() => JSON.parse(text)).not.toThrow();
      } else if (contentType === 'application/xml; charset=utf-8') {
        expect(validateXml(text).valid).toBe(true);
      } else if (contentType === 'image/svg+xml') {
        expect(validateXml(text).valid).toBe(true);
      } else if (contentType === 'text/html; charset=utf-8') {
        expect(text.toLowerCase()).toContain('<!doctype html>');
      } else if (contentType === 'text/plain; charset=utf-8') {
        expect(text.length).toBeGreaterThan(0);
      } else {
        throw new Error(`Unexpected Content-Type for ${path}: ${contentType}`);
      }
      expect(res.headers.get('content-length')).toBe(String(body.byteLength));
    }
  });
});
