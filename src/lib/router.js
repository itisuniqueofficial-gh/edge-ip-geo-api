/**
 * Minimal, fast router. No regex routing table; exact matches first.
 */

import { getEndpointByPath } from './endpoints.js';

const UTILITY_PATHS = new Set([
  '/',
  '/docs',
  '/health',
  '/status',
  '/version',
  '/diagnostics',
  '/robots.txt',
  '/sitemap.xml',
  '/favicon.ico'
]);

export function matchRoute(pathname) {
  // Normalize: strip trailing slash except root
  const normalized = normalizePath(pathname);

  if (UTILITY_PATHS.has(normalized)) {
    return { type: 'utility', path: normalized };
  }

  const endpoint = getEndpointByPath(normalized);
  if (endpoint) {
    return { type: 'api', path: normalized, endpoint };
  }

  return { type: 'not_found', path: normalized };
}

export function normalizePath(pathname) {
  if (!pathname || pathname === '/') {
    return '/';
  }
  // Collapse multiple slashes
  let p = pathname.replace(/\/{2,}/g, '/');
  // Remove trailing slash for non-root
  if (p.length > 1 && p.endsWith('/')) {
    p = p.slice(0, -1);
  }
  return p;
}

export function methodNotAllowed(allowedMethods) {
  return {
    status: 405,
    allowed: allowedMethods
  };
}

export function isMethodAllowed(request, allowedMethods) {
  const method = request.method.toUpperCase();
  if (method === 'HEAD') {
    // HEAD is allowed when GET is allowed.
    return allowedMethods.includes('GET') || allowedMethods.includes('HEAD');
  }
  return allowedMethods.includes(method);
}
