/**
 * IP parsing, normalization and validation utilities.
 * Supports IPv4, IPv6 (compressed/expanded), and IPv4-mapped IPv6.
 */

const IPV4_SEGMENT = '(?:25[0-5]|2[0-4]\\d|1?\\d?\\d)';
const IPV4_RE = new RegExp(`^(?:${IPV4_SEGMENT}\\.){3}${IPV4_SEGMENT}$`);

/**
 * Normalize an IP string. Returns the canonical string or null if invalid.
 * For IPv4-mapped IPv6, returns the mapped IPv4 by default when `extractMapped` is true.
 */
export function normalizeIp(input, { extractMapped = true } = {}) {
  if (typeof input !== 'string') {
    return null;
  }
  let ip = input.trim();
  if (!ip) {
    return null;
  }

  // Strip brackets sometimes used in URLs like [::1]
  if (ip.startsWith('[') && ip.endsWith(']')) {
    ip = ip.slice(1, -1);
  }

  // Strip zone identifier (e.g., %eth0) - not routable but be tolerant
  const zoneIndex = ip.indexOf('%');
  if (zoneIndex !== -1) {
    ip = ip.slice(0, zoneIndex);
  }

  if (IPV4_RE.test(ip)) {
    return normalizeIpv4(ip);
  }

  const ipv6 = parseIpv6(ip);
  if (!ipv6) {
    return null;
  }

  // IPv4-mapped IPv6 ::ffff:x.x.x.x (last 32 bits hold IPv4)
  if (extractMapped && isIpv4Mapped(ipv6)) {
    const ipv4 = extractIpv4FromMapped(ipv6);
    return normalizeIpv4(ipv4);
  }

  return formatIpv6(ipv6);
}

export function isValidIp(input) {
  return normalizeIp(input, { extractMapped: false }) !== null;
}

export function getIpVersion(input) {
  const normalized = normalizeIp(input, { extractMapped: false });
  if (!normalized) {
    return null;
  }
  if (IPV4_RE.test(normalized)) {
    return 4;
  }
  return 6;
}

/**
 * Classify IP version from the original/normalized client IP we expose.
 * If it was an IPv4-mapped IPv6 and we expose the mapped IPv4, version is 4.
 */
export function getPublicIpVersion(input) {
  const normalized = normalizeIp(input, { extractMapped: true });
  if (!normalized) {
    return null;
  }
  return IPV4_RE.test(normalized) ? 4 : 6;
}

function normalizeIpv4(ip) {
  // Canonicalize by stripping leading zeros via numeric parse of each octet.
  const parts = ip.split('.');
  if (parts.length !== 4) {
    return null;
  }
  const nums = parts.map((p) => Number(p));
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return null;
  }
  return nums.join('.');
}

/**
 * Parse an IPv6 string into an array of 8 16-bit integers, or null if invalid.
 */
function parseIpv6(input) {
  let ip = input.trim().toLowerCase();

  // Handle embedded IPv4 in last two segments (e.g., ::ffff:127.0.0.1 or ::127.0.0.1)
  const lastColon = ip.lastIndexOf(':');
  if (lastColon !== -1 && ip.slice(lastColon + 1).includes('.')) {
    const ipv4Part = ip.slice(lastColon + 1);
    if (!IPV4_RE.test(ipv4Part)) {
      return null;
    }
    const octets = ipv4Part.split('.').map((n) => Number(n));
    const hi = ((octets[0] << 8) | octets[1]).toString(16);
    const lo = ((octets[2] << 8) | octets[3]).toString(16);
    ip = `${ip.slice(0, lastColon)}:${hi}:${lo}`;
  }

  const hasDoubleColon = ip.includes('::');
  if (hasDoubleColon) {
    // Only one :: allowed
    if (ip.indexOf('::') !== ip.lastIndexOf('::')) {
      return null;
    }
    const [leftRaw, rightRaw] = ip.split('::');
    const left = leftRaw ? leftRaw.split(':') : [];
    const right = rightRaw ? rightRaw.split(':') : [];

    // Validate segments
    if (left.some((s) => !isValidHextet(s)) || right.some((s) => !isValidHextet(s))) {
      return null;
    }

    const missing = 8 - (left.length + right.length);
    if (missing < 0) {
      return null;
    }
    // :: must compress at least one group (RFC 5952) but we accept any valid form
    const middle = Array(missing).fill('0');
    const parts = [...left, ...middle, ...right];
    if (parts.length !== 8) {
      return null;
    }
    return parts.map((p) => parseInt(p, 16));
  }

  const parts = ip.split(':');
  if (parts.length !== 8) {
    return null;
  }
  if (parts.some((s) => !isValidHextet(s))) {
    return null;
  }
  return parts.map((p) => parseInt(p, 16));
}

function isValidHextet(s) {
  return /^[0-9a-f]{1,4}$/i.test(s);
}

function isIpv4Mapped(hextets) {
  // ::ffff:x.x.x.x => 0,0,0,0,0,ffff,xxxx,xxxx
  for (let i = 0; i < 5; i += 1) {
    if (hextets[i] !== 0) {
      return false;
    }
  }
  return hextets[5] === 0xffff;
}

function extractIpv4FromMapped(hextets) {
  const hi = hextets[6];
  const lo = hextets[7];
  const a = (hi >> 8) & 0xff;
  const b = hi & 0xff;
  const c = (lo >> 8) & 0xff;
  const d = lo & 0xff;
  return `${a}.${b}.${c}.${d}`;
}

/**
 * Format 8 hextets to canonical compressed IPv6 (RFC 5952).
 */
function formatIpv6(hextets) {
  // Find longest run of zeros
  let bestStart = -1;
  let bestLen = 0;
  let curStart = -1;
  let curLen = 0;
  for (let i = 0; i < 8; i += 1) {
    if (hextets[i] === 0) {
      if (curStart === -1) {
        curStart = i;
        curLen = 1;
      } else {
        curLen += 1;
      }
    } else {
      if (curLen > bestLen) {
        bestStart = curStart;
        bestLen = curLen;
      }
      curStart = -1;
      curLen = 0;
    }
  }
  if (curLen > bestLen) {
    bestStart = curStart;
    bestLen = curLen;
  }
  // RFC 5952: only compress runs of length >= 2
  if (bestLen < 2) {
    bestStart = -1;
    bestLen = 0;
  }

  const parts = hextets.map((h) => h.toString(16));
  if (bestStart === -1) {
    return parts.join(':');
  }
  const left = parts.slice(0, bestStart).join(':');
  const right = parts.slice(bestStart + bestLen).join(':');
  if (bestStart === 0 && bestLen === 8) {
    return '::';
  }
  if (bestStart === 0) {
    return `::${right}`;
  }
  if (bestStart + bestLen === 8) {
    return `${left}::`;
  }
  return `${left}::${right}`;
}

function isCloudflareRequest(request) {
  // request.cf is populated by the Cloudflare Workers runtime on inbound HTTP
  // requests. Unlike CF-Ray, it cannot be forged with a client-supplied header.
  return Boolean(request.cf && typeof request.cf === 'object');
}

function isPseudoIpv4(ip) {
  // Cloudflare Pseudo IPv4 ("Overwrite Headers") uses Class E 240.0.0.0/4.
  if (!IPV4_RE.test(ip)) {
    return false;
  }
  const firstOctet = Number(ip.split('.')[0]);
  return firstOctet >= 240 && firstOctet <= 255;
}

function headerState(rawValue) {
  return rawValue !== null && rawValue.trim() !== '' ? 'present' : 'absent';
}

/**
 * Pick the client IP from a request using trusted sources only.
 * Order:
 * 1. CF-Connecting-IP (set by Cloudflare, trusted). When Cloudflare Pseudo IPv4
 *    "Overwrite Headers" is enabled, prefer the real IPv6 in CF-Connecting-IPv6.
 *    A Pseudo IPv4 (240.0.0.0/4) without a real IPv6 yields null.
 * 2. CF-Connecting-IPv6 / True-Client-IP, only when trustProxyHeaders is enabled
 *    and the request carries Cloudflare metadata
 * 3. X-Real-IP / X-Forwarded-For (only when trustProxyHeaders is enabled)
 * 4. null (unknown) - we never guess
 */
export function getClientIp(request, { trustProxyHeaders = false } = {}) {
  const cfConnectingIp = normalizeIp(request.headers.get('CF-Connecting-IP'));
  const cfConnectingIpv6 = normalizeIp(request.headers.get('CF-Connecting-IPv6'));
  const cfVerified = isCloudflareRequest(request);

  if (cfConnectingIp) {
    if (isPseudoIpv4(cfConnectingIp)) {
      // Pseudo IPv4 ("Overwrite Headers") is a Cloudflare-generated stand-in for an
      // IPv6 client, not a real address. Use the real IPv6 or report unknown.
      return cfConnectingIpv6
        ? { ip: cfConnectingIpv6, source: 'cf-connecting-ipv6' }
        : { ip: null, source: 'none' };
    }
    return { ip: cfConnectingIp, source: 'cf-connecting-ip' };
  }

  // Cloudflare always sets CF-Connecting-IP on real traffic. When it is absent,
  // CF-Connecting-IPv6 and True-Client-IP are plain request headers a client can
  // forge, so they are only honored under the explicit proxy-trust setting.
  if (trustProxyHeaders) {
    if (cfConnectingIpv6 && cfVerified) {
      return { ip: cfConnectingIpv6, source: 'cf-connecting-ipv6' };
    }

    const trueClientIp = normalizeIp(request.headers.get('True-Client-IP'));
    if (trueClientIp && cfVerified) {
      return { ip: trueClientIp, source: 'true-client-ip' };
    }
  }

  if (trustProxyHeaders) {
    const xRealIp = normalizeIp(request.headers.get('X-Real-IP'));
    if (xRealIp) {
      return { ip: xRealIp, source: 'x-real-ip' };
    }

    const xff = request.headers.get('X-Forwarded-For');
    if (typeof xff === 'string' && xff.length > 0) {
      // XFF is a comma-separated list: client, proxy1, proxy2...
      // When behind a trusted proxy, the left-most is the original client.
      const first = xff.split(',')[0];
      const normalizedXff = normalizeIp(first);
      if (normalizedXff) {
        return { ip: normalizedXff, source: 'x-forwarded-for' };
      }
    }
  }

  return { ip: null, source: 'none' };
}

/**
 * Returns the existing getClientIp() detection result plus safe, non-identifying
 * diagnostics. The IP selection/validation algorithm remains in getClientIp().
 */
export function getClientIP(request, { trustProxyHeaders = false } = {}) {
  const headers = request.headers;
  const rawCfConnectingIp = headers.get('CF-Connecting-IP');
  const rawCfConnectingIpv6 = headers.get('CF-Connecting-IPv6');
  const rawTrueClientIp = headers.get('True-Client-IP');
  const rawXRealIp = headers.get('X-Real-IP');
  const rawXff = headers.get('X-Forwarded-For');
  const cfMetadataPresent = isCloudflareRequest(request);

  const candidateHeaders = {
    cfConnectingIp: headerState(rawCfConnectingIp),
    cfConnectingIpv6: headerState(rawCfConnectingIpv6),
    trueClientIp: headerState(rawTrueClientIp),
    xRealIp: trustProxyHeaders ? headerState(rawXRealIp) : 'untrusted',
    xForwardedFor: trustProxyHeaders ? headerState(rawXff) : 'untrusted'
  };

  if (candidateHeaders.cfConnectingIp === 'present' && !normalizeIp(rawCfConnectingIp)) {
    candidateHeaders.cfConnectingIp = 'invalid';
  }
  if (candidateHeaders.cfConnectingIpv6 === 'present' && !normalizeIp(rawCfConnectingIpv6)) {
    candidateHeaders.cfConnectingIpv6 = 'invalid';
  }
  if (candidateHeaders.trueClientIp === 'present' && !normalizeIp(rawTrueClientIp)) {
    candidateHeaders.trueClientIp = 'invalid';
  }
  if (trustProxyHeaders && candidateHeaders.xRealIp === 'present' && !normalizeIp(rawXRealIp)) {
    candidateHeaders.xRealIp = 'invalid';
  }
  if (trustProxyHeaders && candidateHeaders.xForwardedFor === 'present') {
    const first = typeof rawXff === 'string' ? rawXff.split(',')[0] : '';
    if (!normalizeIp(first)) {
      candidateHeaders.xForwardedFor = 'invalid';
    }
  }

  const detected = getClientIp(request, { trustProxyHeaders });
  const ip = detected.ip;
  const version = getPublicIpVersion(ip);

  let status = 'missing';
  let reason = 'missing-trusted-ip-headers';
  if (ip) {
    status = 'ok';
    reason =
      detected.source === 'cf-connecting-ipv6' && isPseudoIpv4(normalizeIp(rawCfConnectingIp) || '')
        ? 'pseudo-ipv4-fallback'
        : detected.source;
  } else if (candidateHeaders.cfConnectingIp === 'invalid') {
    status = 'invalid';
    reason = 'invalid-cf-connecting-ip';
  } else if (rawCfConnectingIp !== null && isPseudoIpv4(normalizeIp(rawCfConnectingIp) || '')) {
    reason = 'pseudo-ipv4-without-ipv6';
  } else if (
    trustProxyHeaders &&
    cfMetadataPresent &&
    candidateHeaders.cfConnectingIpv6 === 'invalid'
  ) {
    status = 'invalid';
    reason = 'invalid-cf-connecting-ipv6';
  } else if (
    trustProxyHeaders &&
    cfMetadataPresent &&
    candidateHeaders.trueClientIp === 'invalid'
  ) {
    status = 'invalid';
    reason = 'invalid-true-client-ip';
  } else if (trustProxyHeaders && candidateHeaders.xRealIp === 'invalid') {
    status = 'invalid';
    reason = 'invalid-x-real-ip';
  } else if (trustProxyHeaders && candidateHeaders.xForwardedFor === 'invalid') {
    status = 'invalid';
    reason = 'invalid-x-forwarded-for';
  }

  return {
    ip,
    version,
    source: detected.source,
    status,
    reason,
    diagnostics: {
      cfMetadataPresent,
      trustProxyHeaders: Boolean(trustProxyHeaders),
      headers: candidateHeaders
    }
  };
}

/**
 * Safe, non-identifying HTTP header value describing detection outcome.
 */
export function ipDetectionHeader(result) {
  return `${result.status}:${result.reason}`;
}
