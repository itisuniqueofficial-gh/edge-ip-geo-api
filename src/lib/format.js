/**
 * Response representation selection and payload serialization helpers.
 * Response construction (headers, MIME type, status) lives in response.js.
 */

import { getMimeType } from './mime.js';
import { negotiateContentType } from './negotiate.js';
import { toXml } from './xml.js';

export const API_REPRESENTATIONS = ['json', 'plain', 'xml', 'xmlLegacy'];
export const HTML_REPRESENTATIONS = ['html'];

const FORMAT_ALIASES = Object.freeze({
  json: 'json',
  plain: 'plain',
  text: 'plain',
  txt: 'plain',
  xml: 'xml',
  'text-xml': 'xmlLegacy',
  'xml-legacy': 'xmlLegacy'
});

export function wantsPretty(url) {
  const v = url.searchParams.get('pretty');
  if (v === null) {
    return false;
  }
  const normalized = v.trim().toLowerCase();
  return normalized === '' || normalized === '1' || normalized === 'true' || normalized === 'yes';
}

/**
 * Resolve the response representation.
 * Explicit `?format=` always takes precedence over Accept negotiation.
 * Returns { acceptable: false } for unsupported formats / unacceptable Accept.
 */
export function resolveFormat(request, url, { available = API_REPRESENTATIONS } = {}) {
  const qp = url.searchParams.get('format');
  if (qp !== null && qp !== '') {
    const normalized = qp.trim().toLowerCase();
    const representation = FORMAT_ALIASES[normalized] || null;
    const contentType = representation ? getMimeType(representation) : null;
    if (representation && contentType && available.includes(representation)) {
      return { representation, contentType, source: 'query', acceptable: true };
    }
    return { representation: null, contentType: null, source: 'query', acceptable: false };
  }

  const negotiated = negotiateContentType(request.headers.get('Accept'), available);
  if (!negotiated) {
    return { representation: null, contentType: null, source: 'accept', acceptable: false };
  }
  return {
    representation: negotiated.representation,
    contentType: negotiated.contentType,
    source: negotiated.matched === 'default' ? 'default' : 'accept',
    acceptable: true
  };
}

export function errorBody({ status, error, message, path, details }) {
  const body = {
    success: false,
    error: {
      code: status,
      type: error,
      message
    }
  };
  if (path) {
    body.error.path = path;
  }
  if (details !== undefined) {
    body.error.details = details;
  }
  return body;
}

/**
 * Format a value for plain text output.
 * - null/undefined => "null"
 * - objects/arrays => JSON
 * - primitives => String(value)
 */
export function toPlainText(value) {
  if (value === null || value === undefined) {
    return 'null';
  }
  if (typeof value === 'object') {
    return JSON.stringify(value);
  }
  return String(value);
}

export function toXmlBody(value, { pretty = false } = {}) {
  return toXml(value, { pretty });
}
