import { getConfig } from './lib/config.js';
import { extractMetadata } from './lib/cloudflare.js';
import { resolveCors, isPreflight } from './lib/cors.js';
import { API_VERSION, getEndpointByPath, getEndpoints } from './lib/endpoints.js';
import {
  errorBody,
  htmlResponse,
  jsonResponse,
  resolveFormat,
  textResponse,
  toPlainText,
  wantsPretty
} from './lib/format.js';
import { withCommonHeaders } from './lib/headers.js';
import { renderDocsPage } from './lib/docs.js';
import { isMethodAllowed, matchRoute } from './lib/router.js';

const FAVICON_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><circle cx="16" cy="16" r="14" fill="none" stroke="#1f5eff" stroke-width="2"/><ellipse cx="16" cy="16" rx="6" ry="14" fill="none" stroke="#1f5eff" stroke-width="1.5"/><line x1="2" y1="16" x2="30" y2="16" stroke="#1f5eff" stroke-width="1.5"/><circle cx="16" cy="16" r="2" fill="#1f5eff"/></svg>';

export default {
  async fetch(request, env) {
    const config = getConfig(env);
    const url = new URL(request.url);

    const redirect = maybeRedirectToCanonical(url, config);
    if (redirect) {
      return redirect;
    }

    const corsDecision = resolveCors(request, config);

    // CORS preflight
    if (isPreflight(request)) {
      return handlePreflight(request, corsDecision);
    }

    // Enforce origin allowlist for browser requests (Origin present but not allowed)
    if (request.headers.has('Origin') && !corsDecision.allowed) {
      return errorResponse(request, url, corsDecision, 403, 'Forbidden', 'Origin is not allowed.', {
        reason: corsDecision.reason
      });
    }

    // Only allow GET/HEAD/OPTIONS at the edge
    const method = request.method.toUpperCase();
    if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') {
      return errorResponse(
        request,
        url,
        corsDecision,
        405,
        'Method Not Allowed',
        'Only GET, HEAD, and OPTIONS methods are supported.',
        null,
        { Allow: 'GET, HEAD, OPTIONS' }
      );
    }

    const route = matchRoute(url.pathname);

    try {
      switch (route.type) {
        case 'utility':
          return handleUtility(route.path, request, url, config, corsDecision);
        case 'api':
          return handleApi(route.endpoint, request, url, config, corsDecision);
        default:
          return errorResponse(
            request,
            url,
            corsDecision,
            404,
            'Not Found',
            'The requested endpoint does not exist.',
            null
          );
      }
    } catch {
      // Never leak internal error details
      return errorResponse(
        request,
        url,
        corsDecision,
        500,
        'Internal Server Error',
        'An unexpected error occurred.'
      );
    }
  }
};

function handlePreflight(request, corsDecision) {
  const headers = new Headers();
  // For disallowed origins, respond with 403 and no allow-origin.
  if (request.headers.has('Origin') && !corsDecision.allowed) {
    withCommonHeaders(headers, {
      contentType: 'application/json; charset=utf-8',
      corsDecision
    });
    return new Response(
      JSON.stringify(
        errorBody({
          status: 403,
          error: 'Forbidden',
          message: 'Origin is not allowed.'
        })
      ),
      { status: 403, headers }
    );
  }

  // Validate requested method if present
  const requestMethod = request.headers.get('Access-Control-Request-Method');
  if (requestMethod) {
    const normalized = requestMethod.toUpperCase();
    if (!['GET', 'HEAD', 'OPTIONS'].includes(normalized)) {
      withCommonHeaders(headers, {
        contentType: 'application/json; charset=utf-8',
        corsDecision
      });
      return new Response(
        JSON.stringify(
          errorBody({
            status: 405,
            error: 'Method Not Allowed',
            message: 'Requested method is not allowed by CORS policy.'
          })
        ),
        { status: 405, headers }
      );
    }
  }

  withCommonHeaders(headers, { contentType: 'text/plain; charset=utf-8', corsDecision });
  headers.set('Content-Length', '0');
  return new Response(null, { status: 204, headers });
}

function handleUtility(path, request, url, config, corsDecision) {
  switch (path) {
    case '/':
    case '/docs':
      return handleDocs(request, url, config, corsDecision);
    case '/health':
      return handleHealth(request, url, corsDecision);
    case '/status':
      return handleStatus(request, url, config, corsDecision);
    case '/version':
      return handleVersion(request, url, corsDecision);
    case '/robots.txt':
      return handleRobots(request, corsDecision);
    case '/sitemap.xml':
      return handleSitemap(request, config, corsDecision);
    case '/__diag':
      return handleDiag(request, corsDecision);
    case '/favicon.ico':
      return handleFavicon(request, corsDecision);
    default:
      return errorResponse(
        request,
        url,
        corsDecision,
        404,
        'Not Found',
        'The requested endpoint does not exist.'
      );
  }
}

function handleDocs(request, url, config, corsDecision) {
  if (!isMethodAllowed(request, ['GET'])) {
    return errorResponse(
      request,
      url,
      corsDecision,
      405,
      'Method Not Allowed',
      'Only GET and HEAD are supported on this endpoint.',
      null,
      { Allow: 'GET, HEAD, OPTIONS' }
    );
  }
  const baseUrl = resolveBaseUrl(url, config);
  const html = renderDocsPage({
    baseUrl,
    canonicalBaseUrl: config.canonicalBaseUrl || baseUrl
  });
  const headers = new Headers();
  withCommonHeaders(headers, {
    contentType: 'text/html; charset=utf-8',
    corsDecision,
    cacheControl: 'public, max-age=300, s-maxage=3600'
  });
  return maybeHead(request, htmlResponse(html, { status: 200, headers }));
}

function handleHealth(request, url, corsDecision) {
  if (!isMethodAllowed(request, ['GET'])) {
    return methodNotAllowedResponse(request, url, corsDecision);
  }
  const payload = {
    success: true,
    status: 'ok',
    timestamp: new Date().toISOString()
  };
  return respond(request, url, corsDecision, payload, { cacheControl: 'no-store' });
}

function handleStatus(request, url, corsDecision) {
  if (!isMethodAllowed(request, ['GET'])) {
    return methodNotAllowedResponse(request, url, corsDecision);
  }
  const payload = {
    success: true,
    status: 'operational',
    service: 'edge-ip-geo-api',
    version: API_VERSION,
    timestamp: new Date().toISOString()
  };
  return respond(request, url, corsDecision, payload, { cacheControl: 'no-store' });
}

function handleVersion(request, url, corsDecision) {
  if (!isMethodAllowed(request, ['GET'])) {
    return methodNotAllowedResponse(request, url, corsDecision);
  }
  const payload = {
    name: 'edge-ip-geo-api',
    version: API_VERSION
  };
  return respond(request, url, corsDecision, payload, {
    cacheControl: 'public, max-age=300, s-maxage=3600'
  });
}

function handleRobots(request, corsDecision) {
  if (request.method.toUpperCase() !== 'GET' && request.method.toUpperCase() !== 'HEAD') {
    const headers = new Headers();
    withCommonHeaders(headers, { contentType: 'text/plain; charset=utf-8', corsDecision });
    headers.set('Allow', 'GET, HEAD, OPTIONS');
    return new Response('Method Not Allowed', { status: 405, headers });
  }
  const body = [
    'User-agent: *',
    'Allow: /',
    'Disallow: /full',
    'Disallow: /meta',
    'Disallow: /location',
    'Disallow: /network',
    'Disallow: /http',
    'Disallow: /tls',
    'Disallow: /headers',
    'Sitemap: https://ip.itisuniqueofficial.com/sitemap.xml',
    ''
  ].join('\n');
  const headers = new Headers();
  withCommonHeaders(headers, {
    contentType: 'text/plain; charset=utf-8',
    corsDecision,
    cacheControl: 'public, max-age=3600, s-maxage=86400'
  });
  return maybeHead(request, new Response(body, { status: 200, headers }));
}

function handleSitemap(request, config, corsDecision) {
  if (request.method.toUpperCase() !== 'GET' && request.method.toUpperCase() !== 'HEAD') {
    const headers = new Headers();
    withCommonHeaders(headers, { contentType: 'application/xml; charset=utf-8', corsDecision });
    headers.set('Allow', 'GET, HEAD, OPTIONS');
    return new Response('Method Not Allowed', { status: 405, headers });
  }
  const base = config.docsBaseUrl
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
  const body = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>${base}/</loc><changefreq>weekly</changefreq><priority>1.0</priority></url>
  <url><loc>${base}/docs</loc><changefreq>weekly</changefreq><priority>0.9</priority></url>
</urlset>
`;
  const headers = new Headers();
  withCommonHeaders(headers, {
    contentType: 'application/xml; charset=utf-8',
    corsDecision,
    cacheControl: 'public, max-age=3600, s-maxage=86400'
  });
  return maybeHead(request, new Response(body, { status: 200, headers }));
}

function handleDiag(request, corsDecision) {
  const cfHeaderNames = [...request.headers.keys()]
    .filter((key) => key.startsWith('cf-') || key.startsWith('x-'))
    .sort();
  const cfKeys = request.cf && typeof request.cf === 'object' ? Object.keys(request.cf).sort() : [];
  const payload = {
    cfHeaderNames,
    cfKeys,
    hasConnectingIp: request.headers.has('CF-Connecting-IP'),
    hasXRealIp: request.headers.has('X-Real-IP'),
    hasXff: request.headers.has('X-Forwarded-For')
  };
  const headers = new Headers();
  withCommonHeaders(headers, { contentType: 'application/json; charset=utf-8', corsDecision });
  return new Response(JSON.stringify(payload, null, 2), { status: 200, headers });
}

function handleFavicon(request, corsDecision) {
  if (request.method.toUpperCase() !== 'GET' && request.method.toUpperCase() !== 'HEAD') {
    const headers = new Headers();
    withCommonHeaders(headers, { contentType: 'image/svg+xml; charset=utf-8', corsDecision });
    headers.set('Allow', 'GET, HEAD, OPTIONS');
    return new Response('Method Not Allowed', { status: 405, headers });
  }
  const headers = new Headers();
  withCommonHeaders(headers, {
    contentType: 'image/svg+xml; charset=utf-8',
    corsDecision,
    cacheControl: 'public, max-age=86400, s-maxage=86400'
  });
  return maybeHead(request, new Response(FAVICON_SVG, { status: 200, headers }));
}

function handleApi(endpoint, request, url, config, corsDecision) {
  if (!endpoint) {
    return errorResponse(
      request,
      url,
      corsDecision,
      404,
      'Not Found',
      'The requested endpoint does not exist.'
    );
  }

  if (!isMethodAllowed(request, endpoint.methods)) {
    return errorResponse(
      request,
      url,
      corsDecision,
      405,
      'Method Not Allowed',
      `Method ${request.method.toUpperCase()} is not allowed for ${endpoint.path}.`,
      null,
      { Allow: `${endpoint.methods.join(', ')}, OPTIONS` }
    );
  }

  const format = resolveFormat(request, url);
  if (format === 'invalid') {
    return errorResponse(
      request,
      url,
      corsDecision,
      400,
      'Bad Request',
      "Invalid format. Supported values are 'json' and 'plain'."
    );
  }

  const meta = extractMetadata(request, config);
  const value = endpoint.handler(meta, request, url, config);
  const pretty = wantsPretty(url);

  return respondValue(request, corsDecision, value, { format, pretty, endpoint });
}

function respond(request, url, corsDecision, payload, { cacheControl = 'no-store' } = {}) {
  const format = resolveFormat(request, url);
  if (format === 'invalid') {
    return errorResponse(
      request,
      url,
      corsDecision,
      400,
      'Bad Request',
      "Invalid format. Supported values are 'json' and 'plain'."
    );
  }
  const pretty = wantsPretty(url);
  return respondValue(request, corsDecision, payload, { format, pretty, cacheControl });
}

function respondValue(
  request,
  corsDecision,
  value,
  { format, pretty, cacheControl = 'no-store' } = {}
) {
  const headers = new Headers();
  withCommonHeaders(headers, { corsDecision, cacheControl });

  if (format === 'plain') {
    const text = toPlainText(value);
    const res = textResponse(text, { status: 200, headers });
    return maybeHead(request, res);
  }

  const res = jsonResponse(value, { pretty, status: 200, headers });
  return maybeHead(request, res);
}

function errorResponse(
  request,
  url,
  corsDecision,
  status,
  error,
  message,
  details = null,
  extraHeaders
) {
  const headers = new Headers();
  withCommonHeaders(headers, { contentType: 'application/json; charset=utf-8', corsDecision });
  if (extraHeaders && typeof extraHeaders === 'object') {
    for (const [k, v] of Object.entries(extraHeaders)) {
      headers.set(k, v);
    }
  }
  const body = errorBody({
    status,
    error,
    message,
    path: new URL(request.url).pathname,
    details: details || undefined
  });
  const res = jsonResponse(body, { pretty: wantsPretty(url), status, headers });
  return maybeHead(request, res);
}

function methodNotAllowedResponse(request, url, corsDecision) {
  return errorResponse(
    request,
    url,
    corsDecision,
    405,
    'Method Not Allowed',
    'Only GET and HEAD are supported on this endpoint.',
    null,
    { Allow: 'GET, HEAD, OPTIONS' }
  );
}

async function maybeHead(request, response) {
  if (request.method.toUpperCase() !== 'HEAD') {
    return response;
  }
  // Preserve headers/status, drop body.
  const headers = new Headers(response.headers);
  return new Response(null, { status: response.status, statusText: response.statusText, headers });
}

function resolveBaseUrl(url, config) {
  if (config.docsBaseUrl) {
    return config.docsBaseUrl.replace(/\/$/, '');
  }
  return `${url.protocol}//${url.host}`;
}

function maybeRedirectToCanonical(url, config) {
  const canonical = config.canonicalBaseUrl;
  if (!canonical) {
    return null;
  }

  let canonicalUrl;
  try {
    canonicalUrl = new URL(canonical);
  } catch {
    return null;
  }

  // Already on canonical host and protocol.
  if (url.host === canonicalUrl.host && url.protocol === canonicalUrl.protocol) {
    return null;
  }

  const host = url.hostname.toLowerCase();
  const isLocal =
    host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '0.0.0.0';
  if (isLocal) {
    return null;
  }

  const isDeployDomain = host.endsWith('.pages.dev') || host.endsWith('.workers.dev');
  const isWwwCanonical = host === `www.${canonicalUrl.hostname}`;
  const parts = canonicalUrl.hostname.toLowerCase().split('.');
  const parentDomain = parts.length >= 3 ? parts.slice(1).join('.') : null;
  const isParentDomain =
    parentDomain !== null && (host === parentDomain || host === `www.${parentDomain}`);
  const isHttpCanonical = url.host === canonicalUrl.host && url.protocol === 'http:';

  if (!isDeployDomain && !isWwwCanonical && !isParentDomain && !isHttpCanonical) {
    return null;
  }

  const target = new URL(url.toString());
  target.protocol = canonicalUrl.protocol;
  target.host = canonicalUrl.host;
  target.port = canonicalUrl.port;

  return new Response(null, {
    status: 301,
    headers: {
      Location: target.toString(),
      'Cache-Control': 'public, max-age=3600',
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff'
    }
  });
}

// Exported for tests
export { getEndpoints, getEndpointByPath, API_VERSION };
