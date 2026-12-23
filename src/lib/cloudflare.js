/**
 * Extract Cloudflare request metadata safely.
 *
 * Only uses data Cloudflare attaches to the request (request.cf) and trusted
 * headers. Never fabricates missing values.
 */

import { getClientIP, normalizeIp } from './ip.js';

function asString(value) {
  return typeof value === 'string' && value.trim() !== '' ? value : null;
}

function asNumber(value) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value);
    if (Number.isFinite(n)) {
      return n;
    }
  }
  return null;
}

function asBoolean(value) {
  if (typeof value === 'boolean') {
    return value;
  }
  return null;
}

/**
 * Parse the ASN from Cloudflare's `cf.asOrganization` style fields when present,
 * or from request.cf.asn. Cloudflare exposes `asn` as a number on cf.
 */
function getAsn(cf) {
  const asn = asNumber(cf?.asn);
  if (asn !== null && asn > 0) {
    return asn;
  }
  return null;
}

function getAsOrganization(cf) {
  // Cloudflare provides `asOrganization` on some plans; also check `aso`.
  return asString(cf?.asOrganization) || asString(cf?.aso) || null;
}

function getColo(cf, request) {
  // `cf.colo` is the canonical field. Fallback to CF-Ray tail if present.
  const colo = asString(cf?.colo);
  if (colo) {
    return colo;
  }
  const ray = request.headers.get('CF-Ray');
  if (ray && ray.includes('-')) {
    const parts = ray.split('-');
    const tail = parts[parts.length - 1];
    if (tail && /^[A-Z]{3}$/i.test(tail)) {
      return tail.toUpperCase();
    }
  }
  return null;
}

function getLatitude(cf) {
  const lat = asNumber(cf?.latitude);
  if (lat === null || lat < -90 || lat > 90) {
    return null;
  }
  return lat;
}

function getLongitude(cf) {
  const lon = asNumber(cf?.longitude);
  if (lon === null || lon < -180 || lon > 180) {
    return null;
  }
  return lon;
}

export function extractMetadata(request, config) {
  const cf = request.cf && typeof request.cf === 'object' ? request.cf : {};
  const clientIp = getClientIP(request, { trustProxyHeaders: config.trustProxyHeaders });
  const { ip, version, source, status, reason, diagnostics } = clientIp;

  const country = asString(cf?.country);
  const continent = asString(cf?.continent);
  const region = asString(cf?.region); // e.g. "California" (human name) or code depending on plan
  const regionCode = asString(cf?.regionCode);
  const city = asString(cf?.city);
  const postalCode = asString(cf?.postalCode);
  const timezone = asString(cf?.timezone);
  const latitude = getLatitude(cf);
  const longitude = getLongitude(cf);
  const asn = getAsn(cf);
  const asOrganization = getAsOrganization(cf);
  const colo = getColo(cf, request);

  // Connection/TLS info (only what Cloudflare exposes safely)
  const tlsVersion = asString(cf?.tlsVersion);
  const tlsCipher = asString(cf?.tlsCipher);
  const httpProtocol = asString(cf?.httpProtocol);
  const clientTrustScore = asNumber(cf?.clientTrustScore);

  // Bot management fields may or may not exist; expose only safe booleans/scores if present.
  const botManagement =
    cf?.botManagement && typeof cf.botManagement === 'object' ? cf.botManagement : null;
  const botScore = asNumber(botManagement?.score);
  const verifiedBot = asBoolean(botManagement?.verifiedBot);

  return {
    ip,
    ipSource: source,
    ipVersion: version,
    ipVersionRaw: version,
    ipStatus: status,
    ipReason: reason,
    ipDiagnostics: diagnostics,
    country,
    continent,
    region,
    regionCode,
    city,
    postalCode,
    timezone,
    latitude,
    longitude,
    asn,
    asOrganization,
    colo,
    tlsVersion,
    tlsCipher,
    httpProtocol,
    clientTrustScore,
    botScore,
    verifiedBot,
    // Echo the user agent string (not a CF field) - useful for /ua
    userAgent: request.headers.get('User-Agent') || null
  };
}

/**
 * Build a stable "location" view.
 */
export function buildLocation(meta) {
  return {
    ip: meta.ip,
    country: meta.country,
    continent: meta.continent,
    region: meta.region,
    regionCode: meta.regionCode,
    city: meta.city,
    postalCode: meta.postalCode,
    latitude: meta.latitude,
    longitude: meta.longitude,
    timezone: meta.timezone
  };
}

/**
 * Build a stable "network" view.
 */
export function buildNetwork(meta) {
  return {
    ip: meta.ip,
    version: meta.ipVersion,
    asn: meta.asn,
    isp: meta.asOrganization,
    organization: meta.asOrganization,
    colo: meta.colo,
    httpProtocol: meta.httpProtocol,
    tlsVersion: meta.tlsVersion,
    tlsCipher: meta.tlsCipher
  };
}

/**
 * Build a stable "http" view.
 */
export function buildHttp(meta, request) {
  const url = new URL(request.url);
  return {
    method: request.method,
    protocol: url.protocol.replace(':', ''),
    host: url.host,
    path: url.pathname,
    httpProtocol: meta.httpProtocol,
    tls: meta.tlsVersion !== null || url.protocol === 'https:',
    tlsVersion: meta.tlsVersion,
    tlsCipher: meta.tlsCipher,
    userAgent: meta.userAgent
  };
}

/**
 * Build a stable "tls" view.
 */
export function buildTls(meta) {
  return {
    tls: meta.tlsVersion !== null,
    version: meta.tlsVersion,
    cipher: meta.tlsCipher
  };
}

/**
 * Sanity helper exposed for tests.
 */
export function normalizeRequestIp(value) {
  return normalizeIp(value);
}
