/**
 * XML serialization, sitemap generation, and well-formedness validation.
 *
 * Dependency-free and safe for untrusted values: every dynamic string is
 * XML-escaped, malformed control characters are removed, and generated XML is
 * validated before being returned.
 */

export const XML_DECLARATION = '<?xml version="1.0" encoding="UTF-8"?>';
export const SITEMAP_NAMESPACE = 'http://www.sitemaps.org/schemas/sitemap/0.9';

// eslint-disable-next-line no-control-regex
const INVALID_XML_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g;
const TAG_RE =
  /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|<\/?([A-Za-z_:][\w.:-]*)((?:\s+(?:[^>"']|"[^"]*"|'[^']*')*)?)(\/?)>/g;
const UNESCAPED_AMP_RE = /&(?!(?:amp|lt|gt|quot|apos|#[0-9]+|#x[0-9a-fA-F]+);)/;
const NAME_START_RE = /^[A-Za-z_:]$/;
const NAME_RE = /^[A-Za-z_:][A-Za-z0-9_.:-]*$/;

export function escapeXml(value) {
  return String(value ?? '')
    .replace(INVALID_XML_CHARS, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function elementName(key) {
  const raw = String(key).replace(/[^\w.:-]/g, '_');
  if (raw && NAME_START_RE.test(raw[0]) && NAME_RE.test(raw)) {
    return raw;
  }
  return `field_${raw.replace(/[^A-Za-z0-9_.:-]/g, '') || 'value'}`;
}

function renderNode(name, value, pretty, level) {
  const indent = pretty ? '  '.repeat(level) : '';
  const newline = pretty ? '\n' : '';
  const tag = elementName(name);

  if (value === null || value === undefined) {
    return `${indent}<${tag}/>`;
  }
  if (Array.isArray(value)) {
    if (value.length === 0) {
      return `${indent}<${tag}/>`;
    }
    const children = value.map((item) => renderNode('item', item, pretty, level + 1));
    return `${indent}<${tag}>${newline}${children.join(newline)}${newline}${indent}</${tag}>`;
  }
  if (typeof value === 'object') {
    const entries = Object.entries(value);
    if (entries.length === 0) {
      return `${indent}<${tag}/>`;
    }
    const children = entries.map(([key, child]) => renderNode(key, child, pretty, level + 1));
    return `${indent}<${tag}>${newline}${children.join(newline)}${newline}${indent}</${tag}>`;
  }
  return `${indent}<${tag}>${escapeXml(value)}</${tag}>`;
}

/**
 * Serialize a JSON-compatible value as well-formed XML.
 * Objects become nested elements; scalar values use a <value> element.
 */
export function toXml(value, { pretty = false, root = 'response', declaration = true } = {}) {
  const body = renderNode(root, value, pretty, 0);
  return declaration ? `${XML_DECLARATION}\n${body}\n` : `${body}\n`;
}

function absoluteHttpUrl(value) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error('Absolute http(s) URL required');
  }
  let url;
  try {
    url = new URL(value.trim());
  } catch {
    throw new Error(`Invalid absolute URL: ${value}`);
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error(`Unsupported URL protocol: ${url.protocol}`);
  }
  return url.toString();
}

function sitemapUrlEntry(loc, { changefreq, priority } = {}) {
  const parts = [`  <url><loc>${escapeXml(absoluteHttpUrl(loc))}</loc>`];
  if (changefreq) {
    parts.push(`<changefreq>${escapeXml(changefreq)}</changefreq>`);
  }
  if (priority !== undefined && priority !== null) {
    parts.push(`<priority>${escapeXml(priority)}</priority>`);
  }
  parts.push('</url>');
  return parts.join('');
}

/**
 * Generate a valid XML sitemap. Every URL receives its own <url> element and
 * absolute, XML-escaped <loc>. Never emits leading/debug content.
 */
export function renderSitemap({ baseUrl, entries }) {
  const base = absoluteHttpUrl(baseUrl).replace(/\/$/, '');
  const items =
    entries && entries.length > 0
      ? entries
      : [
          { loc: `${base}/`, changefreq: 'weekly', priority: '1.0' },
          { loc: `${base}/docs`, changefreq: 'weekly', priority: '0.9' }
        ];
  const urls = items
    .map((entry) => sitemapUrlEntry(entry.loc || `${base}${entry.path || '/'}`, entry))
    .join('\n');
  return `${XML_DECLARATION}\n<urlset xmlns="${SITEMAP_NAMESPACE}">\n${urls}\n</urlset>\n`;
}

/**
 * Generate a valid sitemap index file referencing absolute sitemap URLs.
 */
export function renderSitemapIndex({ baseUrl, sitemaps }) {
  const base = absoluteHttpUrl(baseUrl).replace(/\/$/, '');
  const locations = sitemaps && sitemaps.length > 0 ? sitemaps : [{ loc: `${base}/sitemap.xml` }];
  const entries = locations
    .map((entry) => {
      const loc = absoluteHttpUrl(entry.loc || `${base}${entry.path || '/sitemap.xml'}`);
      const lastmod = entry.lastmod ? `<lastmod>${escapeXml(entry.lastmod)}</lastmod>` : '';
      return `  <sitemap><loc>${escapeXml(loc)}</loc>${lastmod}</sitemap>`;
    })
    .join('\n');
  return `${XML_DECLARATION}\n<sitemapindex xmlns="${SITEMAP_NAMESPACE}">\n${entries}\n</sitemapindex>\n`;
}

/**
 * Validate XML well-formedness and, optionally, expected root/namespace and
 * sitemap URL rules. Returns { valid, errors } instead of throwing.
 */
export function validateXml(xml, { root, namespace, sitemap = false } = {}) {
  const errors = [];
  if (typeof xml !== 'string' || xml.trim() === '') {
    return { valid: false, errors: ['Empty XML document'] };
  }
  const text = xml.replace(/^\uFEFF/, '');
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(text)) {
    errors.push('Invalid XML control characters');
  }

  const trimmedStart = text.replace(/^\s+/, '');
  if (!trimmedStart.startsWith('<')) {
    errors.push('Unexpected content before XML root/declaration');
  }
  if (/^\s+<\?xml/.test(text)) {
    errors.push('Unexpected content before XML declaration');
  }
  if (trimmedStart.startsWith('<?xml')) {
    if (
      !/^<\?xml\s+version=["']1\.[0-9]["'](\s+encoding=["']UTF-8["'])?\s*\?>/.test(trimmedStart)
    ) {
      errors.push('Invalid XML declaration');
    }
  }

  const withoutDecl = trimmedStart.replace(/^<\?xml[^?]*\?>\s*/, '');
  const stack = [];
  let rootName = null;
  let rootClosed = false;
  let cursor = 0;
  let match;
  TAG_RE.lastIndex = 0;

  while ((match = TAG_RE.exec(withoutDecl)) !== null) {
    const between = withoutDecl.slice(cursor, match.index);
    if (stack.length === 0 && between.trim() !== '') {
      errors.push('Unexpected text outside root element');
    } else if (between.includes('<') || between.includes('>')) {
      errors.push('Unescaped angle brackets in text content');
    }
    if (UNESCAPED_AMP_RE.test(between)) {
      errors.push('Unescaped ampersand in text content');
    }
    cursor = TAG_RE.lastIndex;

    if (match[0].startsWith('<!') || match[0].startsWith('<?')) {
      continue;
    }
    const [, name] = match;
    const selfClosing = match[0].endsWith('/>');
    if (match[0].startsWith('</')) {
      if (stack.length === 0 || stack.pop() !== name) {
        errors.push(`Mismatched closing tag </${name}>`);
      }
      if (stack.length === 0) {
        rootClosed = true;
      }
    } else {
      if (rootName === null) {
        rootName = name;
      } else if (stack.length === 0) {
        errors.push('Multiple root elements');
      }
      if (!selfClosing) {
        stack.push(name);
      } else if (stack.length === 0) {
        rootClosed = true;
      }
    }
  }

  const trailing = withoutDecl.slice(cursor);
  if (trailing.includes('<') || trailing.includes('>')) {
    errors.push('Unexpected characters after root element');
  } else if (rootClosed && trailing.trim() !== '') {
    errors.push('Unexpected text after root element');
  }
  if (stack.length > 0) {
    errors.push(`Unclosed tag <${stack[stack.length - 1]}>`);
  }
  if (!rootName) {
    errors.push('Missing root element');
  }
  if (root && rootName !== root) {
    errors.push(`Expected root <${root}>, got <${rootName || 'none'}>`);
  }
  if (namespace && rootName === root) {
    const rootTag = withoutDecl.match(new RegExp(`<${root}(?=[\\s>/])[^>]*>`));
    if (!rootTag || !rootTag[0].includes(`xmlns="${namespace}"`)) {
      errors.push(`Missing namespace ${namespace}`);
    }
  }

  const checkSitemap = sitemap || rootName === 'urlset' || rootName === 'sitemapindex';
  if (checkSitemap && errors.length === 0) {
    const locRe = /<loc>([\s\S]*?)<\/loc>/g;
    let locMatch;
    while ((locMatch = locRe.exec(withoutDecl)) !== null) {
      try {
        absoluteHttpUrl(locMatch[1]);
      } catch {
        errors.push(`Invalid absolute sitemap URL: ${locMatch[1]}`);
      }
    }
    if (rootName === 'urlset') {
      const urlCount = (withoutDecl.match(/<url(?=[\s>])/g) || []).length;
      const locCount = (withoutDecl.match(/<loc>/g) || []).length;
      if (urlCount === 0 || locCount !== urlCount) {
        errors.push('Every sitemap <url> element must contain exactly one <loc>');
      }
    }
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Assert that XML is valid; throws with details when malformed.
 */
export function assertValidXml(xml, options) {
  const result = validateXml(xml, options);
  if (!result.valid) {
    throw new Error(`Invalid XML: ${result.errors.join('; ')}`);
  }
  return xml;
}
