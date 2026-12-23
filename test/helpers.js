export const BASE = 'https://api.example.test';

export const CF_MOCK = {
  country: 'US',
  continent: 'NA',
  region: 'California',
  regionCode: 'CA',
  city: 'San Francisco',
  postalCode: '94107',
  timezone: 'America/Los_Angeles',
  latitude: 37.7749,
  longitude: -122.4194,
  asn: 13335,
  asOrganization: 'Cloudflare, Inc.',
  colo: 'SFO',
  httpProtocol: 'HTTP/2',
  tlsVersion: 'TLSv1.3',
  tlsCipher: 'AEAD-AES128-GCM-SHA256'
};

export function makeRequest(path, options = {}) {
  const {
    method = 'GET',
    headers = {},
    ip = '203.0.113.10',
    url = `${BASE}${path}`,
    body
  } = options;
  const cf = Object.prototype.hasOwnProperty.call(options, 'cf') ? options.cf : CF_MOCK;

  const h = new Headers(headers);
  if (ip) {
    h.set('CF-Connecting-IP', ip);
  }
  if (!h.has('User-Agent')) {
    h.set('User-Agent', 'edge-ip-geo-api-test/1.0');
  }

  const init = { method, headers: h };
  if (body !== undefined) {
    init.body = body;
  }
  // cf is supported by Miniflare/workers test runtime. Use `cf: null`/omitted to simulate missing metadata.
  if (cf !== undefined) {
    init.cf = cf;
  }
  return new Request(url, init);
}

export async function fetchJson(app, path, options = {}) {
  const res = await app.fetch(makeRequest(path, options), options.env || {}, {});
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { res, data, text };
}

export async function fetchText(app, path, options = {}) {
  const res = await app.fetch(makeRequest(path, options), options.env || {}, {});
  const text = await res.text();
  return { res, text };
}
