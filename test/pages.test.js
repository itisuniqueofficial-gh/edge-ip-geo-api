import { describe, it, expect } from 'vitest';
import worker from '../src/index.js';
import { getEndpoints } from '../src/lib/endpoints.js';
import { makeRequest, fetchJson, fetchText } from './helpers.js';

const app = worker;
const CANONICAL = 'https://ip.itisuniqueofficial.com';

function metaContent(html, attribute, name) {
  const regex = new RegExp(`<meta ${attribute}="${name}" content="([^"]*)">`);
  return html.match(regex)?.[1] || null;
}

function titleOf(html) {
  return html.match(/<title>([^<]*)<\/title>/)?.[1] || null;
}

function canonicalOf(html) {
  return html.match(/<link rel="canonical" href="([^"]*)">/)?.[1] || null;
}

describe('Separate homepage and documentation pages', () => {
  it('GET / returns the homepage and GET /docs returns the documentation', async () => {
    const home = await fetchText(app, '/');
    const docs = await fetchText(app, '/docs');
    expect(home.res.status).toBe(200);
    expect(docs.res.status).toBe(200);
    expect(home.res.headers.get('content-type')).toBe('text/html; charset=utf-8');
    expect(docs.res.headers.get('content-type')).toBe('text/html; charset=utf-8');
    expect(home.text).toContain('Quick start');
    expect(home.text).toContain('Popular endpoints');
    expect(home.text).toContain('Operational');
    expect(docs.text).toContain('Edge IP Geo API Documentation');
    expect(docs.text).toContain('<h2>Endpoints</h2>');
    expect(docs.text).toContain('Response schemas');
  });

  it('both pages are valid HTML documents with unique titles and meta descriptions', async () => {
    const home = (await fetchText(app, '/')).text;
    const docs = (await fetchText(app, '/docs')).text;
    for (const html of [home, docs]) {
      expect(html.startsWith('<!doctype html>')).toBe(true);
      expect(html).toContain('<html lang="en">');
      expect(html).toContain('<head>');
      expect(html).toContain('</head>');
      expect(html).toContain('<body>');
      expect(html).toContain('</body>');
      expect(html).toContain('</html>');
      expect(html).toContain('<meta charset="utf-8">');
      expect(html).toContain(
        '<meta name="viewport" content="width=device-width, initial-scale=1">'
      );
      expect(html).toContain('<meta name="robots" content="index,follow');
      expect(html).toContain('<meta property="og:type" content="website">');
      expect(html).toContain('<meta property="og:title"');
      expect(html).toContain('<meta property="og:description"');
      expect(titleOf(html)).toBeTruthy();
      expect(metaContent(html, 'name', 'description')).toBeTruthy();
      expect(metaContent(html, 'property', 'og:description')).toBeTruthy();
    }

    expect(titleOf(home)).not.toBe(titleOf(docs));
    expect(metaContent(home, 'name', 'description')).not.toBe(
      metaContent(docs, 'name', 'description')
    );
    expect(metaContent(home, 'property', 'og:description')).not.toBe(
      metaContent(docs, 'property', 'og:description')
    );
  });

  it('canonical and Open Graph URLs point to each page specifically', async () => {
    const home = (await fetchText(app, '/')).text;
    const docs = (await fetchText(app, '/docs')).text;
    expect(canonicalOf(home)).toBe(`${CANONICAL}/`);
    expect(canonicalOf(docs)).toBe(`${CANONICAL}/docs`);
    expect(metaContent(home, 'property', 'og:url')).toBe(`${CANONICAL}/`);
    expect(metaContent(docs, 'property', 'og:url')).toBe(`${CANONICAL}/docs`);
  });

  it('homepage and documentation are meaningfully different documents', async () => {
    const home = (await fetchText(app, '/')).text;
    const docs = (await fetchText(app, '/docs')).text;
    expect(home).not.toBe(docs);

    // Homepage introduces the API without duplicating the full documentation.
    expect(home).toContain('Edge IP Geo API');
    expect(home).toContain('Base API URL');
    expect(home).toContain('Example JSON response');
    expect(home).toContain('IPv4 and IPv6 support');
    expect(home).toContain('https://github.com/itisuniqueofficial-gh/edge-ip-geo-api');
    expect(home).toContain('ITISUNIQUEOFFICIAL');
    expect(home).not.toContain('Response schemas');
    expect(home).not.toContain('HTTP status codes');
    expect(home).not.toContain('JavaScript (fetch)');
    expect(home).not.toContain('&lt;?php');
    expect(home).not.toContain('CORS_ALLOWED_ORIGINS');
    expect(home.length).toBeLessThan(docs.length);

    // Documentation keeps complete technical reference exclusively.
    expect(docs).toContain('Request methods');
    expect(docs).toContain('Content negotiation');
    expect(docs).toContain('Response schemas');
    expect(docs).toContain('Error responses &amp; HTTP status codes');
    expect(docs).toContain('Security');
    expect(docs).toContain('IPv4 &amp; IPv6 behavior');
    expect(docs).toContain('JavaScript (fetch)');
    expect(docs).toContain('&lt;?php');
    expect(docs).toContain('curl -s');
    for (const endpoint of getEndpoints()) {
      expect(docs).toContain(endpoint.path);
    }
  });

  it('documentation links work from both pages and trailing slashes are normalized', async () => {
    const home = (await fetchText(app, '/')).text;
    const docs = (await fetchText(app, '/docs')).text;
    expect(home).toContain('href="/docs"');
    expect(docs).toContain('href="/"');
    expect(docs).toContain('href="/docs"');

    for (const path of ['/', '/docs', '/docs/']) {
      const res = await app.fetch(makeRequest(path), {}, {});
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toBe('text/html; charset=utf-8');
      expect(res.headers.has('location')).toBe(false);
    }

    const head = await app.fetch(makeRequest('/docs', { method: 'HEAD' }), {}, {});
    expect(head.status).toBe(200);
    expect(head.headers.get('content-type')).toBe('text/html; charset=utf-8');
    expect(await head.text()).toBe('');
  });

  it('does not redirect / or /docs and preserves all API endpoints', async () => {
    for (const path of ['/', '/docs']) {
      const res = await app.fetch(makeRequest(path), {}, {});
      expect(res.status).toBe(200);
      expect(res.headers.get('location')).toBeNull();
    }

    for (const endpoint of getEndpoints()) {
      const { res, data } = await fetchJson(app, endpoint.path);
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toBe('application/json; charset=utf-8');
      expect(data).not.toBeNull();
    }
  });

  it('maintains distinct 406 representations for HTML-only pages', async () => {
    const home = await fetchJson(app, '/', { headers: { Accept: 'application/json' } });
    const docs = await fetchJson(app, '/docs', { headers: { Accept: 'application/json' } });
    expect(home.res.status).toBe(406);
    expect(docs.res.status).toBe(406);
    expect(home.data.error.message).toContain('Homepage');
    expect(docs.data.error.message).toContain('Documentation');
  });
});
