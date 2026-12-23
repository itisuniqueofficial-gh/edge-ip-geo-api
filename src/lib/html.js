/**
 * Shared HTML layout, escaping, and design tokens.
 *
 * Both `/` and `/docs` render through renderHtmlPage() with page-specific
 * metadata, styles, and body content so design elements stay reusable without
 * duplicating page content.
 */

import { API_VERSION } from './endpoints.js';

export const GITHUB_REPO_URL = 'https://github.com/itisuniqueofficial-gh/edge-ip-geo-api';

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export const SHARED_CSS = `
    :root {
      --bg: #f7f8fa;
      --surface: #ffffff;
      --surface-alt: #fbfcfd;
      --text: #1a1f2b;
      --muted: #5d6676;
      --border: #e3e7ee;
      --accent: #1f5eff;
      --accent-soft: #eef3ff;
      --code-bg: #f2f4f8;
      --ok: #1a7f4b;
      --radius: 10px;
      --max: 1120px;
      --mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace;
      --sans: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif, "Apple Color Emoji", "Segoe UI Emoji";
    }
    * { box-sizing: border-box; }
    html { scroll-behavior: smooth; }
    body {
      margin: 0;
      font-family: var(--sans);
      color: var(--text);
      background: var(--bg);
      line-height: 1.6;
      -webkit-font-smoothing: antialiased;
    }
    a { color: var(--accent); text-decoration: none; }
    a:hover { text-decoration: underline; }
    a:focus-visible, button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    code, pre { font-family: var(--mono); font-size: 0.92em; }
    code {
      background: var(--code-bg);
      padding: 0.15em 0.4em;
      border-radius: 4px;
      word-break: break-word;
    }
    pre {
      margin: 0;
      padding: 16px;
      overflow-x: auto;
      background: #1b2230;
      color: #e9edf3;
      border-radius: 8px;
      line-height: 1.55;
      font-size: 0.88rem;
    }
    pre code { background: transparent; padding: 0; color: inherit; }
    .wrap { max-width: var(--max); margin: 0 auto; padding: 0 20px; }
    .site-header {
      background: var(--surface);
      border-bottom: 1px solid var(--border);
      padding: 24px 0 22px;
    }
    .topbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      flex-wrap: wrap;
      margin-bottom: 20px;
    }
    .brand-link {
      font-size: 1rem;
      font-weight: 700;
      color: var(--text);
      letter-spacing: -0.01em;
    }
    .brand-link:hover { text-decoration: none; color: var(--accent); }
    .site-nav { display: flex; align-items: center; gap: 18px; flex-wrap: wrap; }
    .site-nav a { font-size: 0.92rem; font-weight: 600; }
    .site-nav a[aria-current="page"] { color: var(--text); }
    .brand h1 {
      margin: 0;
      font-size: 1.9rem;
      line-height: 1.2;
      letter-spacing: -0.01em;
    }
    .tagline {
      margin: 8px 0 0;
      color: var(--muted);
      max-width: 720px;
      font-size: 1.02rem;
    }
    .badge-row { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 14px; }
    .badge {
      display: inline-block;
      padding: 4px 10px;
      font-size: 0.78rem;
      font-weight: 600;
      border-radius: 999px;
      background: var(--accent-soft);
      color: #2447a8;
      border: 1px solid #dbe6ff;
      letter-spacing: 0.01em;
    }
    .version-badge { background: #eef8f2; color: #1a6a40; border-color: #d7ecdf; }
    .status-badge {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      background: #eef8f2;
      color: #1a6a40;
      border: 1px solid #d7ecdf;
    }
    .status-dot {
      display: inline-block;
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: #1a9d57;
    }
    .card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      padding: 24px;
      margin-bottom: 20px;
    }
    .card h2 {
      margin: 0 0 14px;
      font-size: 1.35rem;
      line-height: 1.3;
      letter-spacing: -0.01em;
    }
    .card h3 { margin: 22px 0 10px; font-size: 1.02rem; color: #243044; }
    .card h3:first-of-type { margin-top: 6px; }
    .card p { margin: 0 0 12px; color: #333b4a; }
    .card p:last-child { margin-bottom: 0; }
    .muted { color: var(--muted); }
    .btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      padding: 10px 16px;
      border-radius: 8px;
      font-weight: 600;
      font-size: 0.94rem;
      border: 1px solid var(--border);
      color: var(--text);
      background: var(--surface);
    }
    .btn:hover { text-decoration: none; border-color: #c9d4e8; }
    .btn-primary { background: var(--accent); border-color: var(--accent); color: #ffffff; }
    .btn-primary:hover { background: #174bd4; border-color: #174bd4; }
    .button-row { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 18px; }
    .example-block { margin-top: 14px; }
    .example-label {
      display: inline-block;
      margin-bottom: 6px;
      font-size: 0.78rem;
      font-weight: 700;
      color: #4a5568;
      text-transform: uppercase;
      letter-spacing: 0.05em;
    }
    .grid-2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
    .note {
      padding: 12px 14px;
      background: #f8fafc;
      border: 1px solid #e7ebf1;
      border-left: 4px solid #8aa7e8;
      border-radius: 6px;
      color: #3d4656;
      font-size: 0.94rem;
      margin-top: 12px;
    }
    .param-list { margin: 10px 0 0; padding-left: 18px; color: #333b4a; }
    .param-list li { margin: 8px 0; }
    .pill {
      display: inline-block;
      padding: 2px 8px;
      font-size: 0.75rem;
      font-family: var(--mono);
      background: #f0f3f7;
      border: 1px solid #e2e7ee;
      border-radius: 4px;
      color: #334055;
    }
    .footer { padding: 10px 0 36px; color: var(--muted); font-size: 0.9rem; }
    .footer-inner {
      display: flex;
      justify-content: space-between;
      gap: 16px;
      flex-wrap: wrap;
      border-top: 1px solid var(--border);
      padding-top: 18px;
    }
    @media (max-width: 960px) {
      .grid-2 { grid-template-columns: 1fr; }
    }
    @media (max-width: 640px) {
      .wrap { padding: 0 14px; }
      .site-header { padding: 18px 0 16px; }
      .brand h1 { font-size: 1.6rem; }
      .card { padding: 18px; }
      pre { padding: 13px; font-size: 0.82rem; }
      .card h2 { font-size: 1.2rem; }
      .card h3 { font-size: 0.98rem; }
      .badge { font-size: 0.74rem; }
      .example-label { font-size: 0.74rem; }
    }
    @media (prefers-reduced-motion: reduce) {
      html { scroll-behavior: auto; }
    }`;

export function renderSiteHeader({ active = 'home', compact = false } = {}) {
  return `<header class="site-header">
    <div class="wrap">
      <div class="topbar">
        <a class="brand-link" href="/">Edge IP Geo API</a>
        <nav class="site-nav" aria-label="Primary navigation">
          <a href="/"${active === 'home' ? ' aria-current="page"' : ''}>Home</a>
          <a href="/docs"${active === 'docs' ? ' aria-current="page"' : ''}>Documentation</a>
          <a href="${GITHUB_REPO_URL}" target="_blank" rel="noopener noreferrer">GitHub</a>
        </nav>
      </div>
      ${
        compact
          ? ''
          : `<div class="brand">
        <div>
          <h1>Edge IP Geo API</h1>
          <p class="tagline">A fast, secure, production-grade IP &amp; geolocation API running on Cloudflare Workers. Built for reliable IPv4/IPv6 detection with consistent, developer-friendly responses.</p>
          <div class="badge-row">
            <span class="badge">Cloudflare Workers</span>
            <span class="badge">IPv4 + IPv6</span>
            <span class="badge">JSON / Plain Text / XML</span>
            <span class="badge version-badge">v${escapeHtml(API_VERSION)}</span>
          </div>
        </div>
      </div>`
      }
    </div>
  </header>`;
}

export function renderSiteFooter() {
  const year = new Date().getUTCFullYear();
  return `<footer class="footer">
    <div class="footer-inner">
      <div>Edge IP Geo API <span class="muted">v${escapeHtml(API_VERSION)}</span></div>
      <div class="muted">&copy; ${year} ITISUNIQUEOFFICIAL. MIT License.</div>
    </div>
  </footer>`;
}

/**
 * Render a complete HTML document with unique per-page metadata.
 * `canonical` must be an absolute canonical URL for this specific page.
 */
export function renderHtmlPage({
  title,
  description,
  canonical,
  ogTitle = title,
  ogDescription = description,
  extraCss = '',
  body
}) {
  const safeTitle = escapeHtml(title);
  const safeDescription = escapeHtml(description);
  const safeCanonical = escapeHtml(canonical);
  const safeOgTitle = escapeHtml(ogTitle);
  const safeOgDescription = escapeHtml(ogDescription);
  const styles = extraCss ? `${SHARED_CSS}\n${extraCss}` : SHARED_CSS;

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${safeTitle}</title>
  <meta name="description" content="${safeDescription}">
  <meta name="robots" content="index,follow,max-snippet:-1,max-image-preview:large,max-video-preview:-1">
  <meta name="theme-color" content="#1f5eff">
  <meta property="og:type" content="website">
  <meta property="og:title" content="${safeOgTitle}">
  <meta property="og:description" content="${safeOgDescription}">
  <meta property="og:url" content="${safeCanonical}">
  <meta name="twitter:card" content="summary">
  <meta name="twitter:title" content="${safeOgTitle}">
  <meta name="twitter:description" content="${safeOgDescription}">
  <link rel="canonical" href="${safeCanonical}">
  <link rel="icon" href="/favicon.ico">
  <style>${styles}
  </style>
</head>
<body>
${body}
</body>
</html>`;
}
