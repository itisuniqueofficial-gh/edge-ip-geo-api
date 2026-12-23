/**
 * Security and response header utilities.
 */

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'geolocation=(), microphone=(), camera=()',
  'Cross-Origin-Resource-Policy': 'cross-origin',
  'Cross-Origin-Opener-Policy': 'same-origin'
};

const DOCS_CSP = [
  "default-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
  "img-src 'self' data:",
  "style-src 'self' 'unsafe-inline'",
  "script-src 'self' 'unsafe-inline'",
  "connect-src 'self' https:",
  'upgrade-insecure-requests'
].join('; ');

const API_CSP = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";

export function applySecurityHeaders(headers, { contentType = '' } = {}) {
  for (const [key, value] of Object.entries(SECURITY_HEADERS)) {
    headers.set(key, value);
  }

  const isHtml = contentType.includes('text/html');
  headers.set('Content-Security-Policy', isHtml ? DOCS_CSP : API_CSP);
  // Only the documentation pages are indexable; API responses return live caller data.
  headers.set('X-Robots-Tag', isHtml ? 'index, follow' : 'noindex, nofollow');

  // HSTS is safe on Cloudflare-served HTTPS endpoints; browsers ignore on plain HTTP.
  headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');

  // Prevent caching of personalized IP/geo responses by default; callers override for static assets.
  if (!headers.has('Cache-Control')) {
    headers.set('Cache-Control', 'no-store');
  }

  return headers;
}

export function applyCorsHeaders(headers, corsDecision = {}) {
  const { allowOrigin, varyOrigin } = corsDecision || {};

  if (allowOrigin) {
    headers.set('Access-Control-Allow-Origin', allowOrigin);
  }
  if (varyOrigin) {
    appendVary(headers, 'Origin');
  }

  headers.set('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
  headers.set('Access-Control-Allow-Headers', 'Accept, Content-Type');
  headers.set('Access-Control-Max-Age', '86400');
  // Expose common headers so browser clients can read them.
  headers.set(
    'Access-Control-Expose-Headers',
    'Content-Type, Content-Length, X-Request-Id, X-Response-Time, X-IP-Detection'
  );

  return headers;
}

export function appendVary(headers, value) {
  const existing = headers.get('Vary');
  if (!existing) {
    headers.set('Vary', value);
    return;
  }
  const parts = existing
    .split(',')
    .map((p) => p.trim().toLowerCase())
    .filter(Boolean);
  if (!parts.includes(value.toLowerCase())) {
    headers.set('Vary', `${existing}, ${value}`);
  }
}

export function withCommonHeaders(headers, { contentType, corsDecision, cacheControl } = {}) {
  if (contentType) {
    headers.set('Content-Type', contentType);
  }
  if (cacheControl) {
    headers.set('Cache-Control', cacheControl);
  }
  applyCorsHeaders(headers, corsDecision);
  applySecurityHeaders(headers, { contentType: contentType || headers.get('Content-Type') || '' });
  return headers;
}

export function noStore(headers) {
  headers.set('Cache-Control', 'no-store');
  return headers;
}

export function safeHeadersSnapshot(request) {
  // Only expose non-sensitive, non-identifying headers. Never include cookies,
  // authorization, API keys, or IP-forwarding headers.
  const allowList = [
    'accept',
    'accept-encoding',
    'accept-language',
    'cache-control',
    'content-type',
    'dnt',
    'origin',
    'referer',
    'sec-ch-ua',
    'sec-ch-ua-mobile',
    'sec-ch-ua-platform',
    'sec-fetch-dest',
    'sec-fetch-mode',
    'sec-fetch-site',
    'user-agent'
  ];

  const out = {};
  for (const name of allowList) {
    const value = request.headers.get(name);
    if (value !== null && value !== '') {
      out[name] = value;
    }
  }
  return out;
}
