/**
 * CORS decision logic.
 *
 * Supports:
 * - "*" to allow any origin (public API default)
 * - A comma-separated allowlist of exact origins (scheme + host + optional port)
 *
 * We never reflect arbitrary origins when an allowlist is configured.
 */

export function resolveCors(request, config) {
  const origin = request.headers.get('Origin');
  const allowed = config.corsAllowedOrigins || ['*'];

  // No Origin header (non-browser or same-origin) - no CORS header needed,
  // but returning "*" is harmless for public GET APIs.
  if (!origin) {
    if (allowed.includes('*')) {
      return { allowed: true, allowOrigin: '*', varyOrigin: false };
    }
    // With an allowlist the response differs by Origin, so shared caches must key on it.
    return { allowed: true, allowOrigin: null, varyOrigin: true };
  }

  let originNormalized;
  try {
    originNormalized = new URL(origin).origin;
  } catch {
    // Malformed Origin header
    return {
      allowed: false,
      allowOrigin: null,
      varyOrigin: true,
      reason: 'Malformed Origin header'
    };
  }

  if (allowed.includes('*')) {
    return { allowed: true, allowOrigin: '*', varyOrigin: false };
  }

  const allowSet = new Set(
    allowed
      .filter((o) => o !== '*')
      .map((o) => {
        try {
          return new URL(o).origin;
        } catch {
          return o.trim();
        }
      })
      .filter(Boolean)
  );

  if (allowSet.has(originNormalized)) {
    return { allowed: true, allowOrigin: originNormalized, varyOrigin: true };
  }

  return { allowed: false, allowOrigin: null, varyOrigin: true, reason: 'Origin not allowed' };
}

export function isPreflight(request) {
  return request.method === 'OPTIONS' && request.headers.has('Origin');
}
