/**
 * Centralized HTTP response engine.
 *
 * Every response created by the Worker goes through this module so that the
 * body, Content-Type, charset, Content-Length, Vary, caching, and security
 * headers always agree. Individual endpoints never set Content-Type manually.
 */

import { appendVary, withCommonHeaders } from './headers.js';
import { detectMimeType, getMimeType, isBinaryMimeType, MIME_TYPES } from './mime.js';
import { negotiateContentType } from './negotiate.js';
import { assertValidXml, SITEMAP_NAMESPACE } from './xml.js';

const encoder = new TextEncoder();

export { getMimeType, negotiateContentType };

const XML_VALIDATION = {
  sitemap: { root: 'urlset', namespace: SITEMAP_NAMESPACE },
  'sitemap-index': { root: 'sitemapindex', namespace: SITEMAP_NAMESPACE }
};

function byteLength(body) {
  if (body === null || body === undefined) {
    return null;
  }
  if (typeof body === 'string') {
    return encoder.encode(body).byteLength;
  }
  if (body instanceof ArrayBuffer || ArrayBuffer.isView(body)) {
    return body.byteLength;
  }
  return null;
}

/**
 * Core response constructor. MIME type is resolved from the explicit
 * representation first, then from the actual body content.
 */
export function createResponse(body, options = {}) {
  if (body === null || body === undefined) {
    return emptyResponse(options);
  }
  const {
    status = 200,
    headers,
    corsDecision,
    cacheControl,
    representation,
    mimeType,
    varyAccept = false,
    extraHeaders
  } = options;

  const h = new Headers(headers || {});
  const contentType = mimeType || getMimeType(representation) || detectMimeType(body) || null;
  if (!contentType) {
    throw new TypeError('Unable to determine a safe Content-Type for the response');
  }

  h.set('Content-Type', contentType);
  if (cacheControl) {
    h.set('Cache-Control', cacheControl);
  }
  if (varyAccept) {
    appendVary(h, 'Accept');
  }
  if (extraHeaders && typeof extraHeaders === 'object') {
    for (const [key, value] of Object.entries(extraHeaders)) {
      if (value !== undefined && value !== null) {
        h.set(key, String(value));
      }
    }
  }
  withCommonHeaders(h, { contentType, corsDecision, cacheControl });

  const length = byteLength(body);
  if (length !== null) {
    h.set('Content-Length', String(length));
  }
  return new Response(body, { status, headers: h });
}

export function jsonResponse(
  data,
  {
    pretty = false,
    status = 200,
    headers,
    corsDecision,
    cacheControl,
    varyAccept = false,
    extraHeaders
  } = {}
) {
  const json = JSON.stringify(data === undefined ? null : data, null, pretty ? 2 : 0);
  const body = pretty ? `${json}\n` : json;
  return createResponse(body, {
    status,
    headers,
    corsDecision,
    cacheControl,
    representation: 'json',
    varyAccept,
    extraHeaders
  });
}

export function xmlResponse(
  xml,
  {
    status = 200,
    headers,
    corsDecision,
    cacheControl,
    representation = 'xml',
    varyAccept = false,
    extraHeaders,
    validate = true
  } = {}
) {
  const contentType = getMimeType(representation) || MIME_TYPES.xml;
  if (validate && contentType !== MIME_TYPES.svg) {
    assertValidXml(xml, XML_VALIDATION[representation]);
  } else if (validate) {
    assertValidXml(xml);
  }
  return createResponse(xml, {
    status,
    headers,
    corsDecision,
    cacheControl,
    mimeType: contentType,
    varyAccept,
    extraHeaders
  });
}

export function textResponse(
  text,
  { status = 200, headers, corsDecision, cacheControl, varyAccept = false, extraHeaders } = {}
) {
  return createResponse(String(text ?? ''), {
    status,
    headers,
    corsDecision,
    cacheControl,
    representation: 'plain',
    varyAccept,
    extraHeaders
  });
}

export function htmlResponse(
  html,
  { status = 200, headers, corsDecision, cacheControl, varyAccept = false, extraHeaders } = {}
) {
  return createResponse(String(html), {
    status,
    headers,
    corsDecision,
    cacheControl,
    representation: 'html',
    varyAccept,
    extraHeaders
  });
}

/**
 * Return binary data unchanged (no text encoding/decoding), with a binary
 * MIME type and no charset parameter.
 */
export function binaryResponse(
  data,
  {
    type = 'application/octet-stream',
    status = 200,
    headers,
    corsDecision,
    cacheControl,
    varyAccept = false,
    extraHeaders
  } = {}
) {
  if (!(data instanceof ArrayBuffer) && !ArrayBuffer.isView(data)) {
    throw new TypeError('binaryResponse requires ArrayBuffer or ArrayBufferView data');
  }
  const contentType = getMimeType(type) || detectMimeType(data) || 'application/octet-stream';
  if (!isBinaryMimeType(contentType)) {
    throw new TypeError(`Refusing to send binary data as non-binary type: ${contentType}`);
  }
  return createResponse(data, {
    status,
    headers,
    corsDecision,
    cacheControl,
    mimeType: contentType,
    varyAccept,
    extraHeaders
  });
}

export function emptyResponse({
  status = 204,
  headers,
  corsDecision,
  cacheControl,
  extraHeaders
} = {}) {
  const h = new Headers(headers || {});
  withCommonHeaders(h, { corsDecision, cacheControl });
  if (extraHeaders) {
    for (const [key, value] of Object.entries(extraHeaders)) {
      if (value !== undefined && value !== null) {
        h.set(key, String(value));
      }
    }
  }
  return new Response(null, { status, headers: h });
}

export function notAcceptableResponse(
  body,
  { available = [], corsDecision, headers, cacheControl, ...rest } = {}
) {
  const accept = Array.isArray(available)
    ? available
        .map((entry) => getMimeType(entry))
        .filter(Boolean)
        .join(', ')
    : '';
  return jsonResponse(body, {
    status: 406,
    corsDecision,
    headers,
    cacheControl,
    varyAccept: true,
    extraHeaders: accept ? { Accept: accept } : undefined,
    ...rest
  });
}
