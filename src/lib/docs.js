/**
 * Complete technical documentation renderer (`/docs`).
 * Endpoint reference and examples are generated from shared definitions.
 */

import { API_VERSION, getEndpoints } from './endpoints.js';
import { escapeHtml, renderHtmlPage, renderSiteFooter, renderSiteHeader } from './html.js';

const DOCS_CSS = `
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
    .nav-list { list-style: none; margin: 0; padding: 0; }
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
    .try-link { font-size: 0.86rem; font-weight: 600; }
    @media (max-width: 960px) {
      .layout { grid-template-columns: 1fr; gap: 20px; }
      .sidebar { position: static; }
    }
    @media (max-width: 640px) {
      .nav-list { display: flex; flex-wrap: wrap; gap: 6px 12px; }
      .nav-list a { border-bottom: none; padding: 4px 0; font-size: 0.9rem; }
      .sidebar h2 { margin-bottom: 6px; }
      th, td { padding: 9px 10px; }
    }`;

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
  const canonical = `${escapeHtml(canonicalBaseUrl)}/docs`;

  const body = `${renderSiteHeader({ active: 'docs', compact: true })}

  <div class="wrap">
    <div class="layout">
      <nav class="sidebar" aria-label="Documentation sections">
        <h2>On this page</h2>
        <ul class="nav-list">
          <li><a href="#overview">Overview</a></li>
          <li><a href="#base-url">Base URL</a></li>
          <li><a href="#methods">Request methods</a></li>
          <li><a href="#endpoints">Endpoints</a></li>
          <li><a href="#formats">Content negotiation</a></li>
          <li><a href="#schemas">Response schemas</a></li>
          <li><a href="#examples">Usage examples</a></li>
          <li><a href="#errors">Error responses &amp; status codes</a></li>
          <li><a href="#cors">CORS</a></li>
          <li><a href="#security">Security</a></li>
          <li><a href="#ip-behavior">IPv4 &amp; IPv6 behavior</a></li>
          <li><a href="#notes">Notes</a></li>
        </ul>
      </nav>

      <main class="content">
        <section id="overview" class="card">
          <h1>Edge IP Geo API Documentation</h1>
          <p>Edge IP Geo API returns the caller's IP address and Cloudflare-derived geolocation/network metadata. It is designed to be lightweight, predictable, and safe to use from browsers, scripts, and backend services.</p>
          <p>Responses are available as JSON, plain text, and XML. Errors use a consistent JSON structure. Current API version: <code>v${escapeHtml(API_VERSION)}</code>.</p>
        </section>

        <section id="base-url" class="card">
          <h2>Base URL</h2>
          <p>Use the deployed Worker URL as the base. This documentation instance is serving from:</p>
          <pre><code>${safeBase}</code></pre>
          <p class="muted" style="margin-top:12px;">Example request: <code>${safeBase}/country?format=plain</code></p>
        </section>

        <section id="methods" class="card">
          <h2>Request methods</h2>
          <p>All endpoints accept <code>GET</code> and <code>HEAD</code>. <code>HEAD</code> returns the same status and headers (including <code>Content-Length</code>) with an empty body. Browser preflight uses <code>OPTIONS</code>. Other methods receive <code>405 Method Not Allowed</code> with an <code>Allow</code> header.</p>
        </section>

        <section id="endpoints" class="card">
          <h2>Endpoints</h2>
          <p>Every endpoint works independently. Fields that are unavailable in the current Cloudflare context are returned as <code>null</code> (never fabricated).</p>
          ${endpointSections}
        </section>

        <section id="formats" class="card">
          <h2>Content negotiation</h2>
          <p>Control the response representation using a query parameter or the <code>Accept</code> header. The query parameter takes precedence.</p>
          <ul class="param-list">
            <li><span class="pill">format=json</span> (default) — Returns <code>application/json; charset=utf-8</code>.</li>
            <li><span class="pill">format=plain</span> (also <code>text</code>/<code>txt</code>) — Returns <code>text/plain; charset=utf-8</code>. For object endpoints, the JSON value is returned as text.</li>
            <li><span class="pill">format=xml</span> — Returns valid XML as <code>application/xml; charset=utf-8</code>.</li>
            <li><span class="pill">format=text-xml</span> — Legacy XML representation (<code>text/xml; charset=utf-8</code>).</li>
            <li><span class="pill">pretty=1</span> (also <code>true</code>/<code>yes</code>) — Pretty-prints JSON and XML responses.</li>
          </ul>
          <div class="note">
            <strong>Accept header:</strong> Quality values and wildcards are respected (<code>application/json</code>, <code>application/xml</code>, <code>text/xml</code>, <code>text/plain</code>, <code>*/*</code>). JSON is the deterministic default. Unsupported formats or unacceptable <code>Accept</code> headers return <code>406 Not Acceptable</code> with <code>Vary: Accept</code>.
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

        <section id="schemas" class="card">
          <h2>Response schemas</h2>
          <p>Scalar endpoints return a raw JSON value (string, number, or <code>null</code>). Combined endpoints return objects with stable field names; unavailable fields are <code>null</code>.</p>
          <div class="example-block">
            <span class="example-label">GET /ip</span>
            <pre><code>{
  "ip": "203.0.113.10",
  "version": 4
}</code></pre>
          </div>
          <div class="example-block">
            <span class="example-label">GET /network</span>
            <pre><code>{
  "ip": "203.0.113.10",
  "version": 4,
  "asn": 13335,
  "isp": "Cloudflare, Inc.",
  "organization": "Cloudflare, Inc.",
  "colo": "SFO"
}</code></pre>
          </div>
          <div class="example-block">
            <span class="example-label">GET /full</span>
            <pre><code>{
  "ip": "203.0.113.10",
  "version": 4,
  "location": { "ip": "203.0.113.10", "country": "US", "city": "San Francisco" },
  "network": { "ip": "203.0.113.10", "version": 4, "asn": 13335 },
  "http": { "method": "GET", "protocol": "https", "host": "ip.itisuniqueofficial.com" },
  "headers": { "user-agent": "..." }
}</code></pre>
          </div>
          <p class="muted" style="margin-top:12px;">Fields shown above are representative examples; see the endpoint table for the complete list of paths.</p>
        </section>

        <section id="examples" class="card">
          <h2>Usage examples</h2>

          <div class="example-block">
            <span class="example-label">cURL</span>
            <pre><code># JSON
curl -s "${safeBase}/full?pretty=1"

# Plain text
curl -s "${safeBase}/ip?format=plain"

# XML
curl -s "${safeBase}/country?format=xml"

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
          <h2>Error responses &amp; HTTP status codes</h2>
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
          <div class="table-wrap" style="margin-top:16px;">
            <table>
              <thead><tr><th>Status</th><th>Meaning</th></tr></thead>
              <tbody>
                <tr><td><code>200</code></td><td>Successful response.</td></tr>
                <tr><td><code>301</code></td><td>Canonical domain redirect.</td></tr>
                <tr><td><code>403</code></td><td>Origin not allowed by the CORS allowlist.</td></tr>
                <tr><td><code>404</code></td><td>Endpoint not found.</td></tr>
                <tr><td><code>405</code></td><td>Method not allowed (see <code>Allow</code> header).</td></tr>
                <tr><td><code>406</code></td><td>Unsupported <code>format</code> or unacceptable <code>Accept</code> header.</td></tr>
                <tr><td><code>500</code></td><td>Unexpected internal error (no stack traces exposed).</td></tr>
              </tbody>
            </table>
          </div>
        </section>

        <section id="cors" class="card">
          <h2>CORS</h2>
          <p>CORS is enabled for public use. By default the API allows all origins (<code>*</code>). Operators can restrict access with the <code>CORS_ALLOWED_ORIGINS</code> environment variable (comma-separated exact origins).</p>
          <ul class="param-list">
            <li>Allowed methods: <code>GET, HEAD, OPTIONS</code></li>
            <li>Allowed request headers: <code>Accept, Content-Type</code></li>
            <li>Preflight requests (<code>OPTIONS</code>) are handled correctly.</li>
            <li>Disallowed origins receive a <code>403</code> JSON error.</li>
          </ul>
        </section>

        <section id="security" class="card">
          <h2>Security</h2>
          <ul class="param-list">
            <li><strong>No API keys:</strong> Public endpoints require no credentials or secrets.</li>
            <li><strong>Strict IP trust:</strong> Client IP comes from Cloudflare's trusted <code>CF-Connecting-IP</code> (a Pseudo IPv4 is replaced by <code>CF-Connecting-IPv6</code> or reported as <code>null</code>). <code>CF-Connecting-IPv6</code> fallback, <code>True-Client-IP</code>, <code>X-Forwarded-For</code> and <code>X-Real-IP</code> are ignored unless <code>TRUST_PROXY_HEADERS</code> is explicitly enabled.</li>
            <li><strong>Safe headers:</strong> Every response includes <code>X-Content-Type-Options: nosniff</code>, a restrictive Content-Security-Policy, and standard security headers. <code>/headers</code> exposes only an allowlist of non-sensitive headers.</li>
            <li><strong>No MIME confusion:</strong> Response bodies, MIME types, charsets, and <code>Vary</code> headers are generated centrally and validated.</li>
          </ul>
        </section>

        <section id="ip-behavior" class="card">
          <h2>IPv4 &amp; IPv6 behavior</h2>
          <p>Both IPv4 and IPv6 clients are supported, including compressed, expanded, and IPv4-mapped IPv6 addresses. <code>/ip/version</code> returns <code>4</code> or <code>6</code> based on the same validated detection used by <code>/ip</code>. When the client IP cannot be determined from trusted metadata, IP-dependent fields are <code>null</code> (never guessed).</p>
          <div class="note">
            <strong>Production diagnostics:</strong> Every API response includes <code>X-IP-Detection</code> (<code>ok</code>, <code>missing</code>, or <code>invalid</code> plus a reason token). <code>GET /diagnostics</code> reports detection status and header presence states without exposing IP addresses or sensitive headers. If <code>/ip</code> returns <code>null</code> on Cloudflare, disable <strong>Rules &rarr; Transform Rules &rarr; Managed Transforms &rarr; Remove visitor IP headers</strong> (and any custom rule deleting <code>CF-Connecting-IP</code>, <code>CF-Connecting-IPv6</code>, or <code>True-Client-IP</code>). <code>request.cf</code> provides geolocation and connection metadata but never the client IP.
          </div>
        </section>

        <section id="notes" class="card">
          <h2>Notes</h2>
          <ul class="param-list">
            <li><strong>Privacy:</strong> The API returns data about the calling request's IP. It does not require API keys and does not store request data.</li>
            <li><strong>Accuracy:</strong> Geolocation is derived from Cloudflare metadata and is approximate. Missing fields are returned as <code>null</code>.</li>
            <li><strong>Caching:</strong> API responses are marked <code>no-store</code> because they are personalized. Documentation assets may be cached.</li>
          </ul>
        </section>
      </main>
    </div>

    ${renderSiteFooter()}
  </div>`;

  return renderHtmlPage({
    title: 'API Documentation — Edge IP Geo API',
    description:
      'Complete Edge IP Geo API documentation: endpoint reference, request methods, parameters, content negotiation, response schemas, error codes, CORS, security, IPv4/IPv6 behavior, and cURL, JavaScript, and PHP examples.',
    ogTitle: 'API Documentation — Edge IP Geo API',
    ogDescription:
      'Complete endpoint reference, response schemas, content negotiation, error codes, and code examples for Edge IP Geo API.',
    canonical,
    extraCss: DOCS_CSS,
    body
  });
}
