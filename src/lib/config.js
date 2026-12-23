/**
 * Runtime configuration derived from Worker environment bindings.
 * All values have safe defaults so the API works out of the box.
 */

const DEFAULT_CORS_ALLOWED_ORIGINS = '*';
const DEFAULT_TRUST_PROXY_HEADERS = false;

export function getConfig(env = {}) {
  const corsAllowedOrigins = parseList(env.CORS_ALLOWED_ORIGINS, DEFAULT_CORS_ALLOWED_ORIGINS);
  const trustProxyHeaders = parseBoolean(env.TRUST_PROXY_HEADERS, DEFAULT_TRUST_PROXY_HEADERS);
  const docsBaseUrl = typeof env.DOCS_BASE_URL === 'string' ? env.DOCS_BASE_URL.trim() : '';

  return {
    corsAllowedOrigins,
    trustProxyHeaders,
    docsBaseUrl
  };
}

function parseList(value, fallback) {
  if (typeof value !== 'string') {
    return fallback === '*' ? ['*'] : [fallback];
  }
  const items = value
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (items.length === 0) {
    return fallback === '*' ? ['*'] : [fallback];
  }
  return items;
}

function parseBoolean(value, fallback) {
  if (typeof value === 'boolean') {
    return value;
  }
  if (typeof value !== 'string') {
    return fallback;
  }
  const normalized = value.trim().toLowerCase();
  if (['1', 'true', 'yes', 'on'].includes(normalized)) {
    return true;
  }
  if (['0', 'false', 'no', 'off'].includes(normalized)) {
    return false;
  }
  return fallback;
}
