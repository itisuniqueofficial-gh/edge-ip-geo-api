/**
 * RFC 9110 Accept-header parsing and content negotiation.
 *
 * Supports quality values (q), exact types, type-star wildcards, and any type.
 * Missing or syntactically invalid headers fall back to deterministic defaults.
 */

import { getMediaType, getMimeType } from './mime.js';

const TOKEN_RE = /^[a-z0-9!#$&^_.+*-]+$/i;
const QUALITY_RE = /^(?:0(?:\.\d{0,3})?|1(?:\.0{0,3})?)$/;
const HTML_TYPES = new Set(['text/html', 'application/xhtml+xml']);

/**
 * Parse an Accept header into normalized, priority-sorted media ranges.
 * Returns [] when the header is present but wholly invalid.
 */
export function parseAcceptHeader(header) {
  if (typeof header !== 'string' || header.trim() === '') {
    return [{ type: '*', subtype: '*', quality: 1, specificity: 0, index: 0, mediaType: '*/*' }];
  }

  const ranges = [];
  const parts = header.split(',');

  for (let index = 0; index < parts.length; index += 1) {
    const part = parts[index].trim();
    if (!part) {
      continue;
    }
    // eslint-disable-next-line no-control-regex
    if (/[\r\n\u0000-\u001f]/.test(part)) {
      return [];
    }
    const segments = part.split(';');
    const mediaType = segments[0].trim().toLowerCase();
    const slash = mediaType.indexOf('/');
    if (slash === -1) {
      return [];
    }
    const type = mediaType.slice(0, slash);
    const subtype = mediaType.slice(slash + 1);
    if (!TOKEN_RE.test(type) || !TOKEN_RE.test(subtype)) {
      return [];
    }

    let quality = 1;
    for (let i = 1; i < segments.length; i += 1) {
      const param = segments[i].trim();
      if (!param) {
        return [];
      }
      const eq = param.indexOf('=');
      if (eq === -1) {
        return [];
      }
      const key = param.slice(0, eq).trim().toLowerCase();
      const value = param
        .slice(eq + 1)
        .trim()
        .toLowerCase();
      if (!TOKEN_RE.test(key)) {
        return [];
      }
      if (key === 'q') {
        if (!QUALITY_RE.test(value)) {
          return [];
        }
        quality = Number(value);
      } else if (!TOKEN_RE.test(value) && !/^"[^"]*"$/.test(value)) {
        return [];
      }
    }

    const specificity = type === '*' && subtype === '*' ? 0 : subtype === '*' ? 1 : 2;
    ranges.push({ type, subtype, quality, specificity, index, mediaType });
  }

  // Stable deterministic sort: quality desc, specificity desc, original order asc.
  ranges.sort(
    (a, b) => b.quality - a.quality || b.specificity - a.specificity || a.index - b.index
  );
  return ranges;
}

function matchRange(range, mediaType) {
  const [type, subtype] = mediaType.split('/');
  if (range.type === '*' && range.subtype === '*') {
    return 0;
  }
  if (range.type === type && range.subtype === '*') {
    return 1;
  }
  if (range.type === type && range.subtype === subtype) {
    return 2;
  }
  return -1;
}

/**
 * Negotiate the best available representation for an Accept header.
 *
 * @param {string|null} acceptHeader
 * @param {string[]|Record<string,string>} available Ordered representations,
 *   most preferred first; may be a map of representation -> Content-Type.
 * @returns {{ representation: string, contentType: string, quality: number, matched: string }|null}
 *   null means no acceptable representation exists (406 Not Acceptable).
 */
export function negotiateContentType(acceptHeader, available = ['json']) {
  const entries = Array.isArray(available)
    ? available.map((name) => [name, getMimeType(name)])
    : Object.entries(available);
  const validEntries = entries.filter(([, contentType]) => Boolean(contentType));
  if (validEntries.length === 0) {
    return null;
  }
  const [defaultRepresentation, defaultContentType] = validEntries[0];

  const ranges = parseAcceptHeader(acceptHeader);
  if (ranges.length === 0) {
    // Invalid Accept header: ignore it and use the deterministic default.
    return {
      representation: defaultRepresentation,
      contentType: defaultContentType,
      quality: 1,
      matched: 'default'
    };
  }

  // For each representation, the most specific matching range determines whether
  // it is acceptable (so `application/json;q=0, */*;q=0.5` excludes JSON).
  const candidates = validEntries.map(([representation, contentType], order) => {
    const mediaType = getMediaType(contentType);
    let best = null;
    for (const range of ranges) {
      const specificity = matchRange(range, mediaType);
      if (specificity === -1) {
        continue;
      }
      if (
        best === null ||
        specificity > best.specificity ||
        (specificity === best.specificity && range.quality > best.quality)
      ) {
        best = { quality: range.quality, specificity, matched: range.mediaType };
      }
    }
    return { representation, contentType, order, best };
  });

  const acceptable = candidates.filter((c) => c.best && c.best.quality > 0);
  if (acceptable.length === 0) {
    return null;
  }

  // Browser navigation sends an HTML-first Accept header with */* fallback.
  // Keep JSON as the deterministic API default instead of serving XML to browsers.
  const jsonEntry = acceptable.find((c) => c.representation === 'json');
  if (jsonEntry && validEntries.length > 1) {
    const htmlQuality = ranges.reduce((max, range) => {
      if (HTML_TYPES.has(range.mediaType)) {
        return Math.max(max, range.quality);
      }
      return max;
    }, 0);
    acceptable.sort(
      (a, b) =>
        b.best.quality - a.best.quality ||
        b.best.specificity - a.best.specificity ||
        a.order - b.order
    );
    const topQuality = acceptable[0].best.quality;
    if (htmlQuality > 0 && htmlQuality >= topQuality) {
      return {
        representation: jsonEntry.representation,
        contentType: jsonEntry.contentType,
        quality: jsonEntry.best.quality,
        matched: jsonEntry.best.matched
      };
    }
  }

  acceptable.sort(
    (a, b) =>
      b.best.quality - a.best.quality ||
      b.best.specificity - a.best.specificity ||
      a.order - b.order
  );
  const winner = acceptable[0];
  return {
    representation: winner.representation,
    contentType: winner.contentType,
    quality: winner.best.quality,
    matched: winner.best.matched
  };
}
