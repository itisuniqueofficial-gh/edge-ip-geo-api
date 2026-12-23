import { describe, it, expect } from 'vitest';
import worker from '../src/index.js';
import { getConfig } from '../src/lib/config.js';
import { makeRequest, fetchJson, fetchText } from './helpers.js';

const app = worker;
const CANONICAL = 'https://ip.itisuniqueofficial.com';

describe('Canonical base URL & SEO', () => {
  it('defaults to the canonical domain', () => {
    const config = getConfig({});
    expect(config.canonicalBaseUrl).toBe(CANONICAL);
    expect(config.docsBaseUrl).toBe(CANONICAL);
  });

  it('homepage includes canonical link, SEO metadata, viewport, and canonical examples', async () => {
    const { res, text } = await fetchText(app, '/');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/html');
    expect(text).toContain(`<link rel="canonical" href="${CANONICAL}/">`);
    expect(text).toContain('<meta name="viewport" content="width=device-width, initial-scale=1">');
    expect(text).toContain('<meta name="description"');
    expect(text).toContain('<meta property="og:url"');
    expect(text).toContain('<meta name="robots" content="index,follow');
    expect(text).toContain(`${CANONICAL}/country`);
    expect(text).toContain(`${CANONICAL}/full`);
    expect(text).toContain('@media (max-width: 640px)');
  });

  it('/docs uses its own canonical URL', async () => {
    const { text } = await fetchText(app, '/docs');
    expect(text).toContain(`<link rel="canonical" href="${CANONICAL}/docs">`);
    expect(text).toContain(`${CANONICAL}/full?pretty=1`);
  });

  it('HTML responses are indexable while API responses are noindex', async () => {
    const docs = await app.fetch(makeRequest('/'), {}, {});
    const api = await app.fetch(makeRequest('/country'), {}, {});
    expect(docs.headers.get('x-robots-tag')).toContain('index, follow');
    expect(api.headers.get('x-robots-tag')).toBe('noindex, nofollow');
  });

  it('/robots.txt advertises docs and sitemap on canonical domain', async () => {
    const { res, text } = await fetchText(app, '/robots.txt');
    expect(res.status).toBe(200);
    expect(text).toContain('Allow: /');
    expect(text).toContain('Disallow: /full');
    expect(text).toContain(`Sitemap: ${CANONICAL}/sitemap.xml`);
  });

  it('/sitemap.xml contains canonical documentation URLs', async () => {
    const { res, text } = await fetchText(app, '/sitemap.xml');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('application/xml');
    expect(text).toContain(`<loc>${CANONICAL}/</loc>`);
    expect(text).toContain(`<loc>${CANONICAL}/docs</loc>`);
  });
});

describe('Redirections to canonical base URL', () => {
  async function getRedirect(url, options = {}) {
    const request = new Request(url, {
      headers: options.headers || {},
      method: options.method || 'GET'
    });
    return app.fetch(request, options.env || {}, {});
  }

  it('redirects pages.dev domain to canonical base URL (301)', async () => {
    const res = await getRedirect('https://edge-ip-geo-api.pages.dev/country?format=plain');
    expect(res.status).toBe(301);
    expect(res.headers.get('location')).toBe(`${CANONICAL}/country?format=plain`);
    expect(res.headers.get('cache-control')).toContain('max-age');
  });

  it('redirects nested pages.dev preview paths and query strings', async () => {
    const res = await getRedirect('https://abc-123.edge-ip-geo-api.pages.dev/docs#formats');
    expect(res.status).toBe(301);
    expect(res.headers.get('location')).toBe(`${CANONICAL}/docs#formats`);
  });

  it('redirects workers.dev domain to canonical base URL (301)', async () => {
    const res = await getRedirect('https://edge-ip-geo-api.username.workers.dev/ip');
    expect(res.status).toBe(301);
    expect(res.headers.get('location')).toBe(`${CANONICAL}/ip`);
  });

  it('redirects www canonical alias to apex subdomain', async () => {
    const res = await getRedirect('https://www.ip.itisuniqueofficial.com/');
    expect(res.status).toBe(301);
    expect(res.headers.get('location')).toBe(`${CANONICAL}/`);
  });

  it('redirects parent domain and www parent domain to canonical subdomain', async () => {
    const apex = await getRedirect('https://itisuniqueofficial.com/city?format=plain');
    expect(apex.status).toBe(301);
    expect(apex.headers.get('location')).toBe(`${CANONICAL}/city?format=plain`);

    const www = await getRedirect('https://www.itisuniqueofficial.com/');
    expect(www.status).toBe(301);
    expect(www.headers.get('location')).toBe(`${CANONICAL}/`);
  });

  it('redirects HTTP canonical to HTTPS canonical', async () => {
    const res = await getRedirect('http://ip.itisuniqueofficial.com/city');
    expect(res.status).toBe(301);
    expect(res.headers.get('location')).toBe(`${CANONICAL}/city`);
  });

  it('does not redirect canonical HTTPS requests', async () => {
    const res = await getRedirect(`${CANONICAL}/country`);
    expect(res.status).toBe(200);
  });

  it('does not redirect local development hosts', async () => {
    const res = await getRedirect('http://localhost:8787/ip');
    expect(res.status).toBe(200);
  });
});

describe('Full plain-text response', () => {
  it('/full?format=plain returns complete plain-text JSON payload', async () => {
    const { res, text } = await fetchText(app, '/full?format=plain');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/plain');
    const data = JSON.parse(text);
    expect(data.ip).toBe('203.0.113.10');
    expect(data.version).toBe(4);
    expect(data.location.country).toBe('US');
    expect(data.network.asn).toBe(13335);
    expect(data.http.method).toBe('GET');
    expect(data.headers['user-agent']).toBe('edge-ip-geo-api-test/1.0');
  });

  it('/full with Accept: text/plain returns plain text', async () => {
    const { res, text } = await fetchText(app, '/full', { headers: { Accept: 'text/plain' } });
    expect(res.headers.get('content-type')).toContain('text/plain');
    expect(JSON.parse(text).location.city).toBe('San Francisco');
  });

  it('/country?format=json returns JSON', async () => {
    const { res, data } = await fetchJson(app, '/country?format=json');
    expect(res.headers.get('content-type')).toContain('application/json');
    expect(data).toBe('US');
  });
});
