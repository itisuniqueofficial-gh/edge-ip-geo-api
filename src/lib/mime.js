/**
 * Centralized MIME type registry and detection.
 *
 * MIME types are derived from the actual response representation first, never
 * solely from a filename extension. Extensions and media-type aliases are
 * supported as inputs, but an explicit representation always wins.
 */

export const MIME_TYPES = Object.freeze({
  html: 'text/html; charset=utf-8',
  json: 'application/json; charset=utf-8',
  xml: 'application/xml; charset=utf-8',
  xmlLegacy: 'text/xml; charset=utf-8',
  plain: 'text/plain; charset=utf-8',
  css: 'text/css; charset=utf-8',
  javascript: 'text/javascript; charset=utf-8',
  svg: 'image/svg+xml',
  png: 'image/png',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  ico: 'image/x-icon',
  pdf: 'application/pdf',
  csv: 'text/csv; charset=utf-8',
  rss: 'application/rss+xml; charset=utf-8',
  atom: 'application/atom+xml; charset=utf-8',
  sitemap: 'application/xml; charset=utf-8',
  manifest: 'application/manifest+json',
  octetStream: 'application/octet-stream'
});

const REPRESENTATION_TYPES = Object.freeze(
  Object.fromEntries(Object.entries(MIME_TYPES).map(([key, value]) => [key.toLowerCase(), value]))
);

const ALIASES = Object.freeze({
  txt: 'plain',
  text: 'plain',
  htm: 'html',
  js: 'javascript',
  mjs: 'javascript',
  jpg: 'jpeg',
  'text/html': 'html',
  'application/json': 'json',
  'application/xml': 'xml',
  'text/xml': 'xmlLegacy',
  'text/plain': 'plain',
  'text/css': 'css',
  'text/javascript': 'javascript',
  'application/javascript': 'javascript',
  'image/svg+xml': 'svg',
  'image/png': 'png',
  'image/jpeg': 'jpeg',
  'image/webp': 'webp',
  'image/x-icon': 'ico',
  'image/vnd.microsoft.icon': 'ico',
  'application/pdf': 'pdf',
  'text/csv': 'csv',
  'application/rss+xml': 'rss',
  'application/atom+xml': 'atom',
  'application/manifest+json': 'manifest',
  'application/octet-stream': 'octetStream',
  'application/xml; charset=utf-8': 'xml',
  'application/xml; charset=UTF-8': 'xml'
});

const EXTENSIONS = Object.freeze({
  html: 'html',
  htm: 'html',
  json: 'json',
  xml: 'xml',
  txt: 'plain',
  text: 'plain',
  css: 'css',
  js: 'javascript',
  mjs: 'javascript',
  svg: 'svg',
  png: 'png',
  jpg: 'jpeg',
  jpeg: 'jpeg',
  webp: 'webp',
  ico: 'ico',
  pdf: 'pdf',
  csv: 'csv',
  rss: 'rss',
  atom: 'atom',
  webmanifest: 'manifest'
});

/**
 * Resolve a representation name, media type, or extension to a canonical
 * Content-Type value. Unknown inputs return null (never a guessed type).
 *
 * When an object is passed, `representation` takes precedence over
 * `mediaType`, `extension`, and `filename`, so serving an SVG body from a
 * `.ico` path still yields `image/svg+xml`.
 */
export function getMimeType(input) {
  if (input && typeof input === 'object') {
    const { representation, mediaType, extension, filename } = input;
    return (
      getMimeType(representation) ||
      getMimeType(mediaType) ||
      getMimeType(extension) ||
      (filename ? getMimeType(filename.split('.').pop()) : null)
    );
  }

  if (typeof input !== 'string') {
    return null;
  }

  const value = input.trim().toLowerCase();
  if (!value) {
    return null;
  }

  // Direct representation key (e.g. "xmlLegacy", "sitemap").
  if (Object.prototype.hasOwnProperty.call(REPRESENTATION_TYPES, value)) {
    return REPRESENTATION_TYPES[value];
  }

  // Media type with optional parameters (e.g. "application/xml; charset=utf-8").
  const baseMediaType = value.split(';')[0].trim();
  const aliasKey = ALIASES[value] || ALIASES[baseMediaType];
  if (aliasKey && MIME_TYPES[aliasKey]) {
    return MIME_TYPES[aliasKey];
  }

  // File extension with or without a leading dot or path.
  const tail = value.includes('/') ? value.split('/').pop() : value;
  const ext = tail.includes('.')
    ? tail.split('.').pop()
    : tail.startsWith('.')
      ? tail.slice(1)
      : tail;
  const extKey = EXTENSIONS[ext] || ALIASES[ext];
  return extKey && MIME_TYPES[extKey] ? MIME_TYPES[extKey] : null;
}

/**
 * Return the `type/subtype` portion of a Content-Type (without charset).
 */
export function getMediaType(contentType) {
  if (typeof contentType !== 'string') {
    return null;
  }
  return contentType.split(';')[0].trim().toLowerCase() || null;
}

/**
 * Detect a MIME type from actual response content when no explicit
 * representation was supplied. Text signatures are checked first.
 */
export function detectMimeType(body) {
  if (body instanceof ArrayBuffer || ArrayBuffer.isView(body)) {
    const bytes =
      body instanceof ArrayBuffer
        ? new Uint8Array(body)
        : new Uint8Array(body.buffer, body.byteOffset, body.byteLength);
    return detectBinaryMimeType(bytes);
  }
  if (typeof body !== 'string') {
    return null;
  }
  const head = body
    .replace(/^\uFEFF/, '')
    .slice(0, 512)
    .trimStart()
    .toLowerCase();
  if (head.startsWith('<!doctype html') || head.startsWith('<html')) {
    return MIME_TYPES.html;
  }
  if (head.startsWith('<svg') || (head.startsWith('<?xml') && head.includes('<svg'))) {
    return MIME_TYPES.svg;
  }
  if (head.startsWith('<?xml') || head.startsWith('<urlset') || head.startsWith('<sitemapindex')) {
    return MIME_TYPES.xml;
  }
  return MIME_TYPES.plain;
}

function detectBinaryMimeType(bytes) {
  const startsWith = (...magic) =>
    magic.length <= bytes.length && magic.every((byte, i) => bytes[i] === byte);
  if (startsWith(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) {
    return MIME_TYPES.png;
  }
  if (startsWith(0xff, 0xd8, 0xff)) {
    return MIME_TYPES.jpeg;
  }
  if (
    startsWith(0x52, 0x49, 0x46, 0x46) &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return MIME_TYPES.webp;
  }
  if (startsWith(0x25, 0x50, 0x44, 0x46, 0x2d)) {
    return MIME_TYPES.pdf;
  }
  if (startsWith(0x00, 0x00, 0x01, 0x00)) {
    return MIME_TYPES.ico;
  }
  return null;
}

/**
 * Check whether a Content-Type represents binary (non-textual) content.
 */
export function isBinaryMimeType(contentType) {
  const mediaType = getMediaType(contentType);
  if (!mediaType) {
    return false;
  }
  return (
    mediaType.startsWith('image/') ||
    mediaType === 'application/pdf' ||
    mediaType === 'application/octet-stream'
  );
}
