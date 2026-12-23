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
 * Single authoritative client IP detection routine.
 *
 * Order:
 * 1. CF-Connecting-IP (set by Cloudflare, trusted). When Cloudflare Pseudo IPv4
 *    "Overwrite Headers" is enabled, prefer the real IPv6 in CF-Connecting-IPv6.
 * 2. CF-Connecting-IPv6 / True-Client-IP (Cloudflare-set headers, only on
 *    Cloudflare-verified requests with request.cf present)
 * 3. X-Real-IP / X-Forwarded-For (only when trustProxyHeaders is enabled)
 * 4. null (unknown) - we never guess
 *
 * Returns a validated result plus non-identifying diagnostics so production can
 * distinguish missing trusted headers from header validation failures without
 * recording actual IP addresses:
 * { ip, version, source, status, reason, diagnostics }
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

  const cfConnectingIp = normalizeIp(rawCfConnectingIp);
  if (candidateHeaders.cfConnectingIp === 'present' && !cfConnectingIp) {
    candidateHeaders.cfConnectingIp = 'invalid';
  }
  const cfConnectingIpv6 = normalizeIp(rawCfConnectingIpv6);
  if (candidateHeaders.cfConnectingIpv6 === 'present' && !cfConnectingIpv6) {
    candidateHeaders.cfConnectingIpv6 = 'invalid';
  }
  const trueClientIp = normalizeIp(rawTrueClientIp);
  if (candidateHeaders.trueClientIp === 'present' && !trueClientIp) {
    candidateHeaders.trueClientIp = 'invalid';
  }

  const diagnostics = {
    cfMetadataPresent,
    trustProxyHeaders: Boolean(trustProxyHeaders),
    headers: candidateHeaders
  };

  const result = (ip, source, reason = source) => ({
    ip,
    version: getPublicIpVersion(ip),
    source,
    status: 'ok',
    reason,
    diagnostics
  });

  if (cfConnectingIp) {
    if (isPseudoIpv4(cfConnectingIp) && cfConnectingIpv6) {
      return result(cfConnectingIpv6, 'cf-connecting-ipv6', 'pseudo-ipv4-fallback');
    }
    return result(cfConnectingIp, 'cf-connecting-ip');
  }

  if (cfConnectingIpv6 && cfMetadataPresent) {
    return result(cfConnectingIpv6, 'cf-connecting-ipv6');
  }

  // Some Cloudflare setups expose True-Client-IP (Enterprise / Managed Transform).
  // Only accept it on Cloudflare-verified requests to avoid client spoofing.
  if (trueClientIp && cfMetadataPresent) {
    return result(trueClientIp, 'true-client-ip');
  }

  if (trustProxyHeaders) {
    const xRealIp = normalizeIp(rawXRealIp);
    if (candidateHeaders.xRealIp === 'present' && !xRealIp) {
      candidateHeaders.xRealIp = 'invalid';
    }
    if (xRealIp) {
      return result(xRealIp, 'x-real-ip');
    }

    if (candidateHeaders.xForwardedFor === 'present') {
      // XFF is a comma-separated list: client, proxy1, proxy2...
      // When behind a trusted proxy, the left-most is the original client.
      const first = rawXff.split(',')[0];
      const normalizedXff = normalizeIp(first);
      if (normalizedXff) {
        return result(normalizedXff, 'x-forwarded-for');
      }
      candidateHeaders.xForwardedFor = 'invalid';
    }
  }

  let reason = 'missing-trusted-ip-headers';
  let status = 'missing';
  if (candidateHeaders.cfConnectingIp === 'invalid') {
    reason = 'invalid-cf-connecting-ip';
    status = 'invalid';
  } else if (cfMetadataPresent && candidateHeaders.cfConnectingIpv6 === 'invalid') {
    reason = 'invalid-cf-connecting-ipv6';
    status = 'invalid';
  } else if (cfMetadataPresent && candidateHeaders.trueClientIp === 'invalid') {
    reason = 'invalid-true-client-ip';
    status = 'invalid';
  } else if (trustProxyHeaders && candidateHeaders.xRealIp === 'invalid') {
    reason = 'invalid-x-real-ip';
    status = 'invalid';
  } else if (trustProxyHeaders && candidateHeaders.xForwardedFor === 'invalid') {
    reason = 'invalid-x-forwarded-for';
    status = 'invalid';
  }

  return {
    ip: null,
    version: null,
    source: 'none',
    status,
    reason,
    diagnostics
  };
}

/**
 * Backward-compatible projection of getClientIP for callers that only need
 * the normalized IP and its source. Detection lives solely in getClientIP.
 */
export function getClientIp(request, options = {}) {
  const { ip, source } = getClientIP(request, options);
  return { ip, source };
}

/**
 * Safe, non-identifying HTTP header value describing detection outcome.
 */
export function ipDetectionHeader(result) {
  return `${result.status}:${result.reason}`;
}
