/**
 * Response formatting helpers (JSON / plain text / pretty JSON).
 */

export function wantsPretty(url) {
  const v = url.searchParams.get('pretty');
  if (v === null) {
    return false;
  }
  const normalized = v.trim().toLowerCase();
  return normalized === '' || normalized === '1' || normalized === 'true' || normalized === 'yes';
}

export function resolveFormat(request, url) {
  // Explicit query param takes precedence.
  const qp = url.searchParams.get('format');
  if (qp) {
    const normalized = qp.trim().toLowerCase();
    if (normalized === 'plain' || normalized === 'text' || normalized === 'txt') {
      return 'plain';
    }
    if (normalized === 'json') {
      return 'json';
    }
    // Unknown format is handled by caller as 400.
    return 'invalid';
  }

  // Fall back to Accept header.
  const accept = request.headers.get('Accept') || '';
  // If the client explicitly prefers text/plain and not json, use plain.
  const acceptLower = accept.toLowerCase();
  const wantsJson = acceptLower.includes('application/json') || acceptLower.includes('*/*');
  const wantsPlain =
    acceptLower.includes('text/plain') && !acceptLower.includes('application/json');

  if (wantsPlain && !wantsJson) {
    return 'plain';
  }

  return 'json';
}

export function jsonResponse(data, { pretty = false, status = 200, headers = new Headers() } = {}) {
  const body = pretty ? JSON.stringify(data, null, 2) + '\n' : JSON.stringify(data);
  headers.set('Content-Type', 'application/json; charset=utf-8');
  return new Response(body, { status, headers });
}

export function textResponse(text, { status = 200, headers = new Headers() } = {}) {
  headers.set('Content-Type', 'text/plain; charset=utf-8');
  return new Response(String(text), { status, headers });
}

export function htmlResponse(html, { status = 200, headers = new Headers() } = {}) {
  headers.set('Content-Type', 'text/html; charset=utf-8');
  return new Response(html, { status, headers });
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
