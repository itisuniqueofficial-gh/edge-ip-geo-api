import { getConfig } from './lib/config.js';
import { extractMetadata } from './lib/cloudflare.js';
import { getClientIP, ipDetectionHeader } from './lib/ip.js';
import { resolveCors, isPreflight } from './lib/cors.js';
import { API_VERSION, getEndpointByPath, getEndpoints } from './lib/endpoints.js';
import {
  API_REPRESENTATIONS,
  errorBody,
  HTML_REPRESENTATIONS,
  resolveFormat,
  toPlainText,
  toXmlBody,
  wantsPretty
} from './lib/format.js';
import { renderDocsPage } from './lib/docs.js';
import { renderHomePage } from './lib/home.js';
import { isMethodAllowed, matchRoute } from './lib/router.js';
import {
  emptyResponse,
  htmlResponse,
  jsonResponse,
  notAcceptableResponse,
  textResponse,
  xmlResponse
} from './lib/response.js';
import { renderSitemap } from './lib/xml.js';

const FAVICON_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><circle cx="16" cy="16" r="14" fill="none" stroke="#1f5eff" stroke-width="2"/><ellipse cx="16" cy="16" rx="6" ry="14" fill="none" stroke="#1f5eff" stroke-width="1.5"/><line x1="2" y1="16" x2="30" y2="16" stroke="#1f5eff" stroke-width="1.5"/><circle cx="16" cy="16" r="2" fill="#1f5eff"/></svg>';

const STATIC_CACHE = 'public, max-age=3600, s-maxage=86400';

export default {
  async fetch(request, env) {
    const config = getConfig(env);
    const url = new URL(request.url);

    const corsDecision = resolveCors(request, config);

    const redirect = maybeRedirectToCanonical(url, config, corsDecision);
    if (redirect) {
      return redirect;
    }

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

    const method = request.method.toUpperCase();

    // Plain OPTIONS (no Origin) on a known route: advertise the allowed methods.
    if (method === 'OPTIONS') {
      const optionsRoute = matchRoute(url.pathname);
      if (optionsRoute.type === 'not_found') {
        return errorResponse(
          request,
          url,
          corsDecision,
          404,
          'Not Found',
          'The requested endpoint does not exist.'
        );
      }
      return emptyResponse({
        status: 204,
        corsDecision,
        extraHeaders: { Allow: 'GET, HEAD, OPTIONS' }
      });
    }

    // Only allow GET/HEAD at the edge (OPTIONS handled above)
    if (method !== 'GET' && method !== 'HEAD') {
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
            'The requested endpoint does not exist.'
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
  // For disallowed origins, respond with 403 and no allow-origin.
  if (request.headers.has('Origin') && !corsDecision.allowed) {
    return jsonResponse(
      errorBody({ status: 403, error: 'Forbidden', message: 'Origin is not allowed.' }),
      { status: 403, corsDecision }
    );
  }

  // Validate requested method if present
  const requestMethod = request.headers.get('Access-Control-Request-Method');
  if (requestMethod) {
    const normalized = requestMethod.toUpperCase();
    if (!['GET', 'HEAD', 'OPTIONS'].includes(normalized)) {
      return jsonResponse(
        errorBody({
          status: 405,
          error: 'Method Not Allowed',
          message: 'Requested method is not allowed by CORS policy.'
        }),
        { status: 405, corsDecision }
      );
    }
  }

  return emptyResponse({ status: 204, corsDecision });
}

function handleUtility(path, request, url, config, corsDecision) {
  switch (path) {
    case '/':
      return handleHome(request, url, config, corsDecision);
    case '/docs':
      return handleDocs(request, url, config, corsDecision);
    case '/health':
      return handleHealth(request, url, corsDecision);
    case '/status':
      return handleStatus(request, url, corsDecision);
    case '/version':
      return handleVersion(request, url, corsDecision);
    case '/diagnostics':
      return handleDiagnostics(request, config, corsDecision);
    case '/robots.txt':
      return handleRobots(request, config, corsDecision);
    case '/sitemap.xml':
      return handleSitemap(request, config, corsDecision);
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

function handleHome(request, url, config, corsDecision) {
  return renderHtmlRoute(request, url, config, corsDecision, renderHomePage, 'Homepage');
}

function handleDocs(request, url, config, corsDecision) {
  return renderHtmlRoute(request, url, config, corsDecision, renderDocsPage, 'Documentation');
}

function renderHtmlRoute(request, url, config, corsDecision, renderer, label) {
  if (!isMethodAllowed(request, ['GET'])) {
    return methodNotAllowedResponse(request, url, corsDecision);
  }
  const format = resolveFormat(request, url, { available: HTML_REPRESENTATIONS });
  if (!format.acceptable) {
    return notAcceptableResponse(
      errorBody({
        status: 406,
        error: 'Not Acceptable',
        message: `${label} is available as text/html.`,
        path: url.pathname
      }),
      { available: HTML_REPRESENTATIONS, corsDecision }
    );
  }
  const baseUrl = resolveBaseUrl(url, config);
  const html = renderer({
    baseUrl,
    canonicalBaseUrl: config.canonicalBaseUrl || baseUrl
  });
  const res = htmlResponse(html, {
    corsDecision,
    varyAccept: true,
    cacheControl: 'public, max-age=300, s-maxage=3600'
  });
  return maybeHead(request, res);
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
  return respond(request, url, corsDecision, payload);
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
  return respond(request, url, corsDecision, payload);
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

/**
 * Safe production diagnostics: describes detection state and header presence
 * only. Never includes actual IP addresses or sensitive request headers.
 */
function handleDiagnostics(request, config, corsDecision) {
  if (!isMethodAllowed(request, ['GET'])) {
    return methodNotAllowedResponse(request, new URL(request.url), corsDecision);
  }
  const detection = getClientIP(request, { trustProxyHeaders: config.trustProxyHeaders });
  const payload = {
    success: true,
    status: detection.status,
    reason: detection.reason,
    source: detection.source,
    version: detection.version,
    cfMetadataPresent: detection.diagnostics.cfMetadataPresent,
    trustProxyHeaders: detection.diagnostics.trustProxyHeaders,
    headers: detection.diagnostics.headers,
    hint:
      detection.status === 'ok'
        ? 'Trusted client IP metadata reached the Worker.'
        : 'No valid trusted client IP reached the Worker. Check Cloudflare Rules → Transform Rules → Managed Transforms ("Remove visitor IP headers" must be off) and any custom Transform Rules removing CF-Connecting-IP, CF-Connecting-IPv6, or True-Client-IP.'
  };
  return respond(request, new URL(request.url), corsDecision, payload, {
    extraHeaders: { 'X-IP-Detection': ipDetectionHeader(detection) }
  });
}

function handleRobots(request, config, corsDecision) {
  if (request.method.toUpperCase() !== 'GET' && request.method.toUpperCase() !== 'HEAD') {
    return methodNotAllowedResponse(request, new URL(request.url), corsDecision);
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
    'Disallow: /diagnostics',
    `Sitemap: ${config.canonicalBaseUrl}/sitemap.xml`,
    ''
  ].join('\n');
  const res = textResponse(body, { corsDecision, cacheControl: STATIC_CACHE });
  return maybeHead(request, res);
}

function handleSitemap(request, config, corsDecision) {
  if (request.method.toUpperCase() !== 'GET' && request.method.toUpperCase() !== 'HEAD') {
    return methodNotAllowedResponse(request, new URL(request.url), corsDecision);
  }
  const baseUrl = config.canonicalBaseUrl;
  const body = renderSitemap({ baseUrl });
  const res = xmlResponse(body, {
    representation: 'sitemap',
    corsDecision,
    cacheControl: STATIC_CACHE
  });
  return maybeHead(request, res);
}

function handleFavicon(request, corsDecision) {
  if (request.method.toUpperCase() !== 'GET' && request.method.toUpperCase() !== 'HEAD') {
    return methodNotAllowedResponse(request, new URL(request.url), corsDecision);
  }
  // Actual content is SVG, so the MIME type follows the representation, not the .ico path.
  const res = xmlResponse(FAVICON_SVG, {
    representation: 'svg',
    corsDecision,
    cacheControl: 'public, max-age=86400, s-maxage=86400'
  });
  return maybeHead(request, res);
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
  if (!format.acceptable) {
    return notAcceptableResponse(
      errorBody({
        status: 406,
        error: 'Not Acceptable',
        message: notAcceptableMessage(format),
        path: url.pathname
      }),
      { available: API_REPRESENTATIONS, corsDecision }
    );
  }

  const meta = extractMetadata(request, config);
  const value = endpoint.handler(meta, request, url, config);
  return respondValue(request, corsDecision, value, {
    format,
    pretty: wantsPretty(url),
    extraHeaders: {
      'X-IP-Detection': ipDetectionHeader({ status: meta.ipStatus, reason: meta.ipReason })
    }
  });
}

function notAcceptableMessage(format) {
  return format.source === 'query'
    ? 'Invalid format: the requested representation is not supported.'
    : 'Not acceptable: no supported representation matches the Accept header.';
}

function respond(
  request,
  url,
  corsDecision,
  payload,
  { cacheControl = 'no-store', extraHeaders } = {}
) {
  const format = resolveFormat(request, url);
  if (!format.acceptable) {
    return notAcceptableResponse(
      errorBody({
        status: 406,
        error: 'Not Acceptable',
        message: notAcceptableMessage(format),
        path: url.pathname
      }),
      { available: API_REPRESENTATIONS, corsDecision }
    );
  }
  return respondValue(request, corsDecision, payload, {
    format,
    pretty: wantsPretty(url),
    cacheControl,
    extraHeaders
  });
}

function respondValue(
  request,
  corsDecision,
  value,
  { format, pretty = false, cacheControl = 'no-store', extraHeaders } = {}
) {
  const options = { corsDecision, cacheControl, varyAccept: true, extraHeaders };
  let res;
  if (format.representation === 'plain') {
    res = textResponse(toPlainText(value), options);
  } else if (format.representation === 'xml' || format.representation === 'xmlLegacy') {
    res = xmlResponse(toXmlBody(value, { pretty }), {
      ...options,
      representation: format.representation
    });
  } else {
    res = jsonResponse(value, { ...options, pretty });
  }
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
  const body = errorBody({
    status,
    error,
    message,
    path: url.pathname,
    details: details || undefined
  });
  const res = jsonResponse(body, {
    status,
    corsDecision,
    pretty: wantsPretty(url),
    varyAccept: true,
    extraHeaders
  });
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

function maybeHead(request, response) {
  if (request.method.toUpperCase() !== 'HEAD') {
    return response;
  }
  // Preserve headers/status (including Content-Length), drop body.
  const headers = new Headers(response.headers);
  return new Response(null, { status: response.status, statusText: response.statusText, headers });
}

function resolveBaseUrl(url, config) {
  if (config.docsBaseUrl) {
    return config.docsBaseUrl.replace(/\/$/, '');
  }
  return `${url.protocol}//${url.host}`;
}

function maybeRedirectToCanonical(url, config, corsDecision) {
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

  return emptyResponse({
    status: 301,
    corsDecision,
    cacheControl: 'public, max-age=3600',
    extraHeaders: { Location: target.toString() }
  });
}

// Exported for tests
export { getEndpoints, getEndpointByPath, API_VERSION };
