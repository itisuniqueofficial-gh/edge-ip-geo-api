/**
 * Documentation HTML renderer.
 * Generated from shared endpoint definitions to avoid duplication.
 */

import { API_VERSION, getEndpoints } from './endpoints.js';

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function groupEndpoints(endpoints) {
  const groups = new Map();
  for (const ep of endpoints) {
    if (!groups.has(ep.category)) {
      groups.set(ep.category, []);
    }
    groups.get(ep.category).push(ep);
  }
  return groups;
}

function renderEndpointRows(endpoints, baseUrl) {
  return endpoints
    .map((ep) => {
      const path = escapeHtml(ep.path);
      const desc = escapeHtml(ep.description);
      const url = `${baseUrl}${ep.path}`;
      return `<tr>
  <td><code>${path}</code></td>
  <td>${desc}</td>
  <td class="try-cell"><a class="try-link" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">Try</a></td>
</tr>`;
    })
    .join('\n');
}

function renderEndpointSections(baseUrl) {
  const groups = groupEndpoints(getEndpoints());
  let html = '';
  for (const [category, endpoints] of groups.entries()) {
    html += `<div class="endpoint-group">
  <h3>${escapeHtml(category)}</h3>
  <div class="table-wrap">
    <table class="endpoints-table">
      <thead><tr><th>Endpoint</th><th>Description</th><th>Try</th></tr></thead>
      <tbody>
${renderEndpointRows(endpoints, baseUrl)}
      </tbody>
    </table>
  </div>
</div>`;
  }
  return html;
}

export function renderDocsPage({ baseUrl, canonicalBaseUrl = baseUrl }) {
  const safeBase = escapeHtml(baseUrl);
  const endpointSections = renderEndpointSections(baseUrl);
  const year = new Date().getUTCFullYear();
  const canonical = `${escapeHtml(canonicalBaseUrl)}/`;

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="description" content="Free, fast IP &amp; geolocation API. Get your public IP, country, city, ASN, timezone, and network details via simple JSON or plain-text endpoints. IPv4/IPv6 ready.">
  <meta name="robots" content="index,follow,max-snippet:-1,max-image-preview:large,max-video-preview:-1">
  <meta name="theme-color" content="#1f5eff">
  <meta property="og:type" content="website">
  <meta property="og:title" content="Edge IP Geo API — Fast IP &amp; Geolocation API">
  <meta property="og:description" content="Free, fast IP &amp; geolocation API. Get your public IP, country, city, ASN, timezone, and network details via simple JSON or plain-text endpoints.">
  <meta property="og:url" content="${canonical}">
  <meta name="twitter:card" content="summary">
  <meta name="twitter:title" content="Edge IP Geo API — Fast IP &amp; Geolocation API">
  <meta name="twitter:description" content="Free, fast IP &amp; geolocation API with JSON/plain-text endpoints. IPv4/IPv6 ready.">
  <link rel="canonical" href="${canonical}">
  <link rel="icon" href="/favicon.ico">
  <style>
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
    code, pre {
      font-family: var(--mono);
      font-size: 0.92em;
    }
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
    pre code {
      background: transparent;
      padding: 0;
      color: inherit;
    }
    .wrap {
      max-width: var(--max);
      margin: 0 auto;
      padding: 0 20px;
    }
    .site-header {
      background: var(--surface);
      border-bottom: 1px solid var(--border);
      padding: 28px 0 24px;
    }
    .brand {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 16px;
      flex-wrap: wrap;
    }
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
    .badge-row {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
      margin-top: 14px;
    }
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
    .version-badge {
      background: #eef8f2;
      color: #1a6a40;
      border-color: #d7ecdf;
    }
    .layout {
      display: grid;
      grid-template-columns: 260px minmax(0, 1fr);
      gap: 28px;
      padding: 28px 0 40px;
      align-items: start;
    }
    .sidebar {
      position: sticky;
      top: 16px;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      padding: 18px;
    }
    .sidebar h2 {
      margin: 0 0 10px;
      font-size: 0.82rem;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: var(--muted);
    }
    .nav-list {
      list-style: none;
      margin: 0;
      padding: 0;
    }
    .nav-list li { margin: 0; }
    .nav-list a {
      display: block;
      padding: 7px 0;
      color: #334055;
      font-size: 0.94rem;
      border-bottom: 1px solid #f0f2f5;
    }
    .nav-list li:last-child a { border-bottom: none; }
    .nav-list a:hover { color: var(--accent); text-decoration: none; }
    .content { min-width: 0; }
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
    .card h3 {
      margin: 22px 0 10px;
      font-size: 1.02rem;
      color: #243044;
    }
    .card h3:first-of-type { margin-top: 6px; }
    .card p { margin: 0 0 12px; color: #333b4a; }
    .card p:last-child { margin-bottom: 0; }
    .muted { color: var(--muted); }
    .endpoint-group { margin-top: 20px; }
    .endpoint-group:first-of-type { margin-top: 8px; }
    .table-wrap {
      overflow-x: auto;
      border: 1px solid var(--border);
      border-radius: 8px;
      background: var(--surface);
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 0.93rem;
      min-width: 560px;
    }
    th, td {
      text-align: left;
      padding: 10px 12px;
      vertical-align: top;
      border-bottom: 1px solid #eaedf2;
    }
    th {
      background: #f7f9fb;
      color: #3b4557;
      font-weight: 600;
      font-size: 0.84rem;
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }
    tr:last-child td { border-bottom: none; }
    .try-cell { white-space: nowrap; width: 70px; }
    .try-link {
      font-size: 0.86rem;
      font-weight: 600;
    }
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
    .grid-2 {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 16px;
    }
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
    .param-list {
      margin: 10px 0 0;
      padding-left: 18px;
      color: #333b4a;
    }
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
    .footer {
      padding: 10px 0 36px;
      color: var(--muted);
      font-size: 0.9rem;
    }
    .footer-inner {
      display: flex;
      justify-content: space-between;
      gap: 16px;
      flex-wrap: wrap;
      border-top: 1px solid var(--border);
      padding-top: 18px;
    }
    @media (max-width: 960px) {
      .layout {
        grid-template-columns: 1fr;
        gap: 20px;
      }
      .sidebar {
        position: static;
      }
      .grid-2 { grid-template-columns: 1fr; }
    }
    @media (max-width: 640px) {
      .wrap { padding: 0 14px; }
      .site-header { padding: 22px 0 18px; }
      .brand h1 { font-size: 1.6rem; }
      .card { padding: 18px; }
      pre { padding: 13px; font-size: 0.82rem; }
      th, td { padding: 9px 10px; }
    }
    @media (max-width: 640px) {
      .nav-list {
        display: flex;
        flex-wrap: wrap;
        gap: 6px 12px;
      }
      .nav-list a {
        border-bottom: none;
        padding: 4px 0;
        font-size: 0.9rem;
      }
      .sidebar h2 { margin-bottom: 6px; }
      .card h2 { font-size: 1.2rem; }
      .card h3 { font-size: 0.98rem; }
      .badge { font-size: 0.74rem; }
      .example-label { font-size: 0.74rem; }
    }
    @media (prefers-reduced-motion: reduce) {
      html { scroll-behavior: auto; }
    }
  </style>
</head>
<body>
  <header class="site-header">
    <div class="wrap">
      <div class="brand">
        <div>
          <h1>Edge IP Geo API</h1>
          <p class="tagline">A fast, secure, production-grade IP &amp; geolocation API running on Cloudflare Workers. Built for reliable IPv4/IPv6 detection with consistent, developer-friendly responses.</p>
          <div class="badge-row">
            <span class="badge">Cloudflare Workers</span>
            <span class="badge">IPv4 + IPv6</span>
            <span class="badge">JSON / Plain Text</span>
            <span class="badge version-badge">v${escapeHtml(API_VERSION)}</span>
          </div>
        </div>
      </div>
    </div>
  </header>

  <div class="wrap">
    <div class="layout">
      <nav class="sidebar" aria-label="Documentation sections">
        <h2>On this page</h2>
        <ul class="nav-list">
          <li><a href="#overview">Overview</a></li>
          <li><a href="#base-url">Base URL</a></li>
          <li><a href="#endpoints">Endpoints</a></li>
          <li><a href="#formats">Formats &amp; parameters</a></li>
          <li><a href="#examples">Examples</a></li>
          <li><a href="#errors">Error responses</a></li>
          <li><a href="#cors">CORS</a></li>
          <li><a href="#notes">Notes</a></li>
        </ul>
      </nav>

      <main class="content">
        <section id="overview" class="card">
          <h2>Overview</h2>
          <p>Edge IP Geo API returns the caller's IP address and Cloudflare-derived geolocation/network metadata. It is designed to be lightweight, predictable, and safe to use from browsers, scripts, and backend services.</p>
          <p>All endpoints respond to <code>GET</code> (and <code>HEAD</code> where applicable). Responses are available as JSON or plain text, and errors use a consistent JSON structure.</p>
        </section>

        <section id="base-url" class="card">
          <h2>Base URL</h2>
          <p>Use the deployed Worker URL as the base. This documentation instance is serving from:</p>
          <pre><code>${safeBase}</code></pre>
          <p class="muted" style="margin-top:12px;">Example request: <code>${safeBase}/country?format=plain</code></p>
        </section>

        <section id="endpoints" class="card">
          <h2>Endpoints</h2>
          <p>Every endpoint works independently. Fields that are unavailable in the current Cloudflare context are returned as <code>null</code> (never fabricated).</p>
          ${endpointSections}
        </section>

        <section id="formats" class="card">
          <h2>Formats &amp; query parameters</h2>
          <p>Control the response format using a query parameter or the <code>Accept</code> header. The query parameter takes precedence.</p>
          <ul class="param-list">
            <li><span class="pill">format=json</span> (default) — Returns <code>application/json; charset=utf-8</code>.</li>
            <li><span class="pill">format=plain</span> (also <code>text</code>/<code>txt</code>) — Returns <code>text/plain; charset=utf-8</code>. For object endpoints, the JSON value is returned as text.</li>
            <li><span class="pill">format=xml</span> — Returns valid XML as <code>application/xml; charset=utf-8</code>.</li>
            <li><span class="pill">format=text-xml</span> — Legacy XML representation (<code>text/xml; charset=utf-8</code>).</li>
            <li><span class="pill">pretty=1</span> (also <code>true</code>/<code>yes</code>) — Pretty-prints JSON and XML responses.</li>
          </ul>
          <div class="note">
            <strong>Accept header:</strong> Quality values and wildcards are respected (<code>application/json</code>, <code>application/xml</code>, <code>text/xml</code>, <code>text/plain</code>, <code>*/*</code>). JSON is the deterministic default. Unsupported formats or unacceptable <code>Accept</code> headers return <code>406 Not Acceptable</code>.
          </div>
          <div class="grid-2" style="margin-top:16px;">
            <div class="example-block">
              <span class="example-label">JSON</span>
              <pre><code>GET ${safeBase}/country
# {"country":"US"}</code></pre>
            </div>
            <div class="example-block">
              <span class="example-label">Plain text</span>
              <pre><code>GET ${safeBase}/country?format=plain
# US</code></pre>
            </div>
            <div class="example-block">
              <span class="example-label">XML</span>
              <pre><code>GET ${safeBase}/country?format=xml
# &lt;?xml version="1.0" encoding="UTF-8"?&gt;
# &lt;response&gt;US&lt;/response&gt;</code></pre>
            </div>
          </div>
          <div class="example-block">
            <span class="example-label">Pretty JSON</span>
            <pre><code>GET ${safeBase}/full?pretty=1</code></pre>
          </div>
        </section>

        <section id="examples" class="card">
          <h2>Usage examples</h2>

          <div class="example-block">
            <span class="example-label">cURL</span>
            <pre><code># JSON
curl -s "${safeBase}/full?pretty=1"

# Plain text
curl -s "${safeBase}/ip?format=plain"

# Using Accept header
curl -s -H "Accept: text/plain" "${safeBase}/country"</code></pre>
          </div>

          <div class="example-block">
            <span class="example-label">JavaScript (fetch)</span>
            <pre><code>async function getGeo() {
  const res = await fetch('${safeBase}/meta');
  if (!res.ok) throw new Error('Request failed: ' + res.status);
  const data = await res.json();
  console.log(data.ip, data.country, data.city);
}

getGeo().catch(console.error);</code></pre>
          </div>

          <div class="example-block">
            <span class="example-label">PHP</span>
            <pre><code>&lt;?php
$base = '${safeBase}';
$json = file_get_contents($base . '/meta');
if ($json === false) {
    throw new RuntimeException('Request failed');
}
$data = json_decode($json, true, 512, JSON_THROW_ON_ERROR);
echo $data['ip'] . PHP_EOL;
echo $data['country'] . PHP_EOL;</code></pre>
          </div>
        </section>

        <section id="errors" class="card">
          <h2>Error responses</h2>
          <p>Errors are returned as JSON with a consistent structure. The HTTP status code matches <code>error.code</code>.</p>
          <div class="example-block">
            <span class="example-label">Example (404)</span>
            <pre><code>{
  "success": false,
  "error": {
    "code": 404,
    "type": "Not Found",
    "message": "The requested endpoint does not exist.",
    "path": "/unknown"
  }
}</code></pre>
          </div>
          <p style="margin-top:12px;">Common status codes: <code>400</code> invalid request, <code>404</code> not found, <code>405</code> method not allowed, <code>500</code> internal error.</p>
        </section>

        <section id="cors" class="card">
          <h2>CORS</h2>
          <p>CORS is enabled for public use. By default the API allows all origins (<code>*</code>). Operators can restrict access with the <code>CORS_ALLOWED_ORIGINS</code> environment variable (comma-separated exact origins).</p>
          <ul class="param-list">
            <li>Allowed methods: <code>GET, HEAD, OPTIONS</code></li>
            <li>Preflight requests (<code>OPTIONS</code>) are handled correctly.</li>
            <li>Disallowed origins receive a <code>403</code> JSON error.</li>
          </ul>
        </section>

        <section id="notes" class="card">
          <h2>Notes</h2>
          <ul class="param-list">
            <li><strong>Privacy:</strong> The API returns data about the calling request's IP. It does not require API keys and does not store request data.</li>
            <li><strong>Accuracy:</strong> Geolocation is derived from Cloudflare metadata and is approximate. Missing fields are returned as <code>null</code>.</li>
            <li><strong>IP detection:</strong> The client IP is taken from Cloudflare's trusted <code>CF-Connecting-IP</code> header. Forwarding headers are ignored unless explicitly trusted via configuration.</li>
            <li><strong>Caching:</strong> API responses are marked <code>no-store</code> because they are personalized. Documentation assets may be cached.</li>
          </ul>
        </section>
      </main>
    </div>

    <footer class="footer">
      <div class="footer-inner">
        <div>Edge IP Geo API <span class="muted">v${escapeHtml(API_VERSION)}</span></div>
        <div class="muted">&copy; ${year} ITISUNIQUEOFFICIAL. MIT License.</div>
      </div>
    </footer>
  </div>
</body>
</html>`;
}
