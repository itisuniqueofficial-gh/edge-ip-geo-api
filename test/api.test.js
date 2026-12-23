import { describe, it, expect } from 'vitest';
import worker from '../src/index.js';
import { getEndpoints } from '../src/lib/endpoints.js';
import { makeRequest, fetchJson, fetchText } from './helpers.js';

const app = worker;

describe('API endpoints', () => {
  it('lists endpoint definitions from a single source', () => {
    const endpoints = getEndpoints();
    expect(endpoints.length).toBeGreaterThan(10);
    const paths = endpoints.map((e) => e.path);
    expect(paths).toContain('/ip');
    expect(paths).toContain('/full');
    expect(paths).toContain('/headers');
  });

  for (const endpoint of getEndpoints()) {
    it(`GET ${endpoint.path} returns 200 JSON by default`, async () => {
      const { res, data } = await fetchJson(app, endpoint.path);
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toContain('application/json');
      expect(data).not.toBeNull();
      // Scalar endpoints return a raw JSON value (string/number/null), others return object
      if (endpoint.scalar) {
        expect(['string', 'number', 'boolean', 'object']).toContain(typeof data);
      } else {
        expect(typeof data).toBe('object');
      }
    });

    it(`GET ${endpoint.path}?format=plain returns plain text`, async () => {
      const { res, text } = await fetchText(app, `${endpoint.path}?format=plain`);
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toContain('text/plain');
      expect(typeof text).toBe('string');
      expect(text.length).toBeGreaterThan(0);
    });

    it(`GET ${endpoint.path}?pretty=1 returns pretty JSON`, async () => {
      const { res, text } = await fetchText(app, `${endpoint.path}?pretty=1`);
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toContain('application/json');
      expect(text.endsWith('\n')).toBe(true);
      // Should still parse
      const parsed = JSON.parse(text);
      expect(parsed).not.toBeUndefined();
      // Objects/arrays should be indented; scalars are newline-terminated JSON values.
      if (parsed !== null && typeof parsed === 'object') {
        expect(text).toContain('\n  ');
      }
    });

    it(`HEAD ${endpoint.path} returns headers without body`, async () => {
      const res = await app.fetch(makeRequest(endpoint.path, { method: 'HEAD' }), {}, {});
      expect(res.status).toBe(200);
      const body = await res.text();
      expect(body).toBe('');
    });

    it(`POST ${endpoint.path} returns 405`, async () => {
      const { res, data } = await fetchJson(app, endpoint.path, { method: 'POST' });
      expect(res.status).toBe(405);
      expect(data.success).toBe(false);
      expect(data.error.code).toBe(405);
      expect(res.headers.get('allow')).toContain('GET');
    });
  }
});

describe('Endpoint payloads', () => {
  it('/ip returns ip and version', async () => {
    const { data } = await fetchJson(app, '/ip');
    expect(data).toEqual({ ip: '203.0.113.10', version: 4 });
  });

  it('/ip/version returns version number', async () => {
    const { data } = await fetchJson(app, '/ip/version');
    expect(data).toBe(4);
  });

  it('/country returns country code', async () => {
    const { data } = await fetchJson(app, '/country');
    expect(data).toBe('US');
  });

  it('/continent returns continent', async () => {
    const { data } = await fetchJson(app, '/continent');
    expect(data).toBe('NA');
  });

  it('/region returns region', async () => {
    const { data } = await fetchJson(app, '/region');
    expect(data).toBe('California');
  });

  it('/city returns city', async () => {
    const { data } = await fetchJson(app, '/city');
    expect(data).toBe('San Francisco');
  });

  it('/postalCode returns postal code', async () => {
    const { data } = await fetchJson(app, '/postalCode');
    expect(data).toBe('94107');
  });

  it('/latitude returns latitude', async () => {
    const { data } = await fetchJson(app, '/latitude');
    expect(data).toBe(37.7749);
  });

  it('/longitude returns longitude', async () => {
    const { data } = await fetchJson(app, '/longitude');
    expect(data).toBe(-122.4194);
  });

  it('/timezone returns timezone', async () => {
    const { data } = await fetchJson(app, '/timezone');
    expect(data).toBe('America/Los_Angeles');
  });

  it('/isp returns organization', async () => {
    const { data } = await fetchJson(app, '/isp');
    expect(data).toBe('Cloudflare, Inc.');
  });

  it('/asn returns ASN', async () => {
    const { data } = await fetchJson(app, '/asn');
    expect(data).toBe(13335);
  });

  it('/colo returns colo', async () => {
    const { data } = await fetchJson(app, '/colo');
    expect(data).toBe('SFO');
  });

  it('/ua returns user agent', async () => {
    const { data } = await fetchJson(app, '/ua', {
      headers: { 'User-Agent': 'MyTestAgent/2.0' }
    });
    expect(data).toBe('MyTestAgent/2.0');
  });

  it('/network returns network object', async () => {
    const { data } = await fetchJson(app, '/network');
    expect(data.ip).toBe('203.0.113.10');
    expect(data.version).toBe(4);
    expect(data.asn).toBe(13335);
    expect(data.isp).toBe('Cloudflare, Inc.');
    expect(data.colo).toBe('SFO');
    expect(data.httpProtocol).toBe('HTTP/2');
    expect(data.tlsVersion).toBe('TLSv1.3');
  });

  it('/http returns http info', async () => {
    const { data } = await fetchJson(app, '/http');
    expect(data.method).toBe('GET');
    expect(data.protocol).toBe('https');
    expect(data.host).toBe('api.example.test');
    expect(data.path).toBe('/http');
    expect(data.httpProtocol).toBe('HTTP/2');
    expect(data.tls).toBe(true);
  });

  it('/tls returns tls info', async () => {
    const { data } = await fetchJson(app, '/tls');
    expect(data).toEqual({
      tls: true,
      version: 'TLSv1.3',
      cipher: 'AEAD-AES128-GCM-SHA256'
    });
  });

  it('/headers returns safe header subset only', async () => {
    const { data } = await fetchJson(app, '/headers', {
      headers: {
        'User-Agent': 'Test/1.0',
        Accept: 'application/json',
        Cookie: 'secret=1',
        Authorization: 'Bearer secret',
        'X-Api-Key': 'secret'
      }
    });
    expect(data['user-agent']).toBe('Test/1.0');
    expect(data.accept).toBe('application/json');
    expect(data.cookie).toBeUndefined();
    expect(data.authorization).toBeUndefined();
    expect(data['x-api-key']).toBeUndefined();
  });

  it('/meta returns compact metadata', async () => {
    const { data } = await fetchJson(app, '/meta');
    expect(data.ip).toBe('203.0.113.10');
    expect(data.version).toBe(4);
    expect(data.country).toBe('US');
    expect(data.city).toBe('San Francisco');
    expect(data.isp).toBe('Cloudflare, Inc.');
    expect(data.asn).toBe(13335);
  });

  it('/location returns location fields', async () => {
    const { data } = await fetchJson(app, '/location');
    expect(data).toMatchObject({
      ip: '203.0.113.10',
      country: 'US',
      continent: 'NA',
      region: 'California',
      regionCode: 'CA',
      city: 'San Francisco',
      postalCode: '94107',
      latitude: 37.7749,
      longitude: -122.4194,
      timezone: 'America/Los_Angeles'
    });
  });

  it('/full returns combined response', async () => {
    const { data } = await fetchJson(app, '/full');
    expect(data.ip).toBe('203.0.113.10');
    expect(data.version).toBe(4);
    expect(data.location.city).toBe('San Francisco');
    expect(data.network.asn).toBe(13335);
    expect(data.http.method).toBe('GET');
    expect(data.headers['user-agent']).toBe('edge-ip-geo-api-test/1.0');
  });

  it('plain text for scalar endpoint returns raw value', async () => {
    const { text } = await fetchText(app, '/country?format=plain');
    expect(text).toBe('US');
  });

  it('plain text for /ip returns JSON string of object', async () => {
    const { text } = await fetchText(app, '/ip?format=plain');
    expect(JSON.parse(text)).toEqual({ ip: '203.0.113.10', version: 4 });
  });

  it('Accept: text/plain returns plain text', async () => {
    const { res, text } = await fetchText(app, '/country', {
      headers: { Accept: 'text/plain' }
    });
    expect(res.headers.get('content-type')).toContain('text/plain');
    expect(text).toBe('US');
  });

  it('Accept: application/json returns JSON', async () => {
    const { res, data } = await fetchJson(app, '/country', {
      headers: { Accept: 'application/json' }
    });
    expect(res.headers.get('content-type')).toContain('application/json');
    expect(data).toBe('US');
  });

  it('query format overrides Accept header', async () => {
    const { res, data } = await fetchJson(app, '/country?format=json', {
      headers: { Accept: 'text/plain' }
    });
    expect(res.headers.get('content-type')).toContain('application/json');
    expect(data).toBe('US');
  });

  it('unsupported format returns 406 Not Acceptable', async () => {
    const { res, data } = await fetchJson(app, '/country?format=yaml');
    expect(res.status).toBe(406);
    expect(res.headers.get('vary')).toContain('Accept');
    expect(data.success).toBe(false);
    expect(data.error.code).toBe(406);
  });

  it('?format=xml returns valid XML with application/xml MIME type', async () => {
    const res = await app.fetch(makeRequest('/country?format=xml'), {}, {});
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/xml; charset=utf-8');
    const text = await res.text();
    expect(text.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(text).toContain('<response>US</response>');
  });
});

describe('Missing Cloudflare metadata', () => {
  it('returns nulls when cf data is missing (no fabrication)', async () => {
    const { res, data } = await fetchJson(app, '/full', {
      cf: undefined,
      ip: '203.0.113.10',
      headers: { 'User-Agent': 'Test/1.0' }
    });
    expect(res.status).toBe(200);
    expect(data.ip).toBe('203.0.113.10');
    expect(data.version).toBe(4);
    expect(data.location.country).toBeNull();
    expect(data.location.city).toBeNull();
    expect(data.location.latitude).toBeNull();
    expect(data.location.longitude).toBeNull();
    expect(data.network.asn).toBeNull();
    expect(data.network.isp).toBeNull();
    expect(data.network.colo).toBeNull();
    expect(data.http.tlsVersion).toBeNull();
  });

  it('returns null IP when no trusted IP header is present', async () => {
    const { res, data } = await fetchJson(app, '/ip', {
      cf: {},
      ip: null
    });
    expect(res.status).toBe(200);
    expect(data).toEqual({ ip: null, version: null });
  });

  it('scalar endpoint returns "null" as plain text when missing', async () => {
    const { text } = await fetchText(app, '/country?format=plain', { cf: undefined });
    expect(text).toBe('null');
  });
});
