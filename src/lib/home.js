/**
 * Dedicated API homepage renderer (`/`).
 * Intentionally lightweight: an introduction and quick access, not the full docs.
 */

import { API_VERSION } from './endpoints.js';
import {
  escapeHtml,
  GITHUB_REPO_URL,
  renderHtmlPage,
  renderSiteFooter,
  renderSiteHeader
} from './html.js';

const HOME_CSS = `
    .hero { padding: 34px 0 12px; }
    .hero h2 { margin: 0 0 10px; font-size: 1.6rem; letter-spacing: -0.01em; }
    .hero p { margin: 0; color: var(--muted); max-width: 680px; }
    .quick-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 18px; }
    .quick-list { list-style: none; margin: 0; padding: 0; }
    .quick-list li {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 10px 0;
      border-bottom: 1px solid #eef1f5;
    }
    .quick-list li:last-child { border-bottom: none; }
    .quick-list a { font-family: var(--mono); font-size: 0.9rem; }
    .quick-list .desc { color: var(--muted); font-size: 0.88rem; }
    @media (max-width: 640px) {
      .hero { padding: 24px 0 6px; }
      .hero h2 { font-size: 1.35rem; }
      .quick-grid { grid-template-columns: 1fr; }
    }`;

const POPULAR_ENDPOINTS = [
  { path: '/ip', desc: 'Your IP address and version' },
  { path: '/ip/version', desc: 'IPv4 or IPv6' },
  { path: '/country', desc: 'Two-letter country code' },
  { path: '/city', desc: 'City name' },
  { path: '/full', desc: 'All available metadata' }
];

export function renderHomePage({ baseUrl, canonicalBaseUrl = baseUrl }) {
  const safeBase = escapeHtml(baseUrl);
  const canonical = `${escapeHtml(canonicalBaseUrl)}/`;
  const endpointLinks = POPULAR_ENDPOINTS.map(
    (ep) =>
      `<li><a href="${safeBase}${ep.path}"><code>${escapeHtml(ep.path)}</code></a><span class="desc">${escapeHtml(ep.desc)}</span></li>`
  ).join('\n          ');

  const body = `${renderSiteHeader({ active: 'home' })}

  <div class="wrap">
    <main>
      <section class="hero" aria-labelledby="home-heading">
        <h2 id="home-heading">Public IP &amp; geolocation at the edge</h2>
        <p>Get your caller IP, country, city, ASN, timezone, and network details from Cloudflare's global edge. No API key, no database, and consistent JSON, plain-text, or XML responses.</p>
        <div class="badge-row">
          <a class="badge status-badge" href="/status"><span class="status-dot" aria-hidden="true"></span> Operational</a>
          <span class="badge version-badge">v${escapeHtml(API_VERSION)}</span>
          <span class="badge">IPv4 + IPv6</span>
        </div>
        <div class="button-row">
          <a class="btn btn-primary" href="/docs">Read the documentation</a>
          <a class="btn" href="${GITHUB_REPO_URL}" target="_blank" rel="noopener noreferrer">View on GitHub</a>
        </div>
      </section>

      <section class="card" aria-labelledby="base-url-heading">
        <h2 id="base-url-heading">Base API URL</h2>
        <pre><code>${safeBase}</code></pre>
      </section>

      <div class="quick-grid">
        <section class="card" aria-labelledby="popular-heading">
          <h2 id="popular-heading">Popular endpoints</h2>
          <ul class="quick-list">
          ${endpointLinks}
          </ul>
          <p class="muted" style="margin-top:12px;">See all endpoints in the <a href="/docs">complete documentation</a>.</p>
        </section>

        <section class="card" aria-labelledby="sample-heading">
          <h2 id="sample-heading">Example JSON response</h2>
          <p class="muted">GET <code>${safeBase}/ip</code></p>
          <pre><code>{
  "ip": "203.0.113.10",
  "version": 4
}</code></pre>
        </section>
      </div>

      <section class="card" aria-labelledby="quickstart-heading">
        <h2 id="quickstart-heading">Quick start</h2>
        <div class="example-block">
          <span class="example-label">cURL</span>
          <pre><code>curl -s "${safeBase}/ip"
curl -s "${safeBase}/country?format=plain"</code></pre>
        </div>
        <div class="example-block">
          <span class="example-label">JavaScript</span>
          <pre><code>const data = await fetch('${safeBase}/ip').then(r =&gt; r.json());
console.log(data.ip, data.version);</code></pre>
        </div>
      </section>

      <section class="card" aria-labelledby="ip-support-heading">
        <h2 id="ip-support-heading">IPv4 and IPv6 support</h2>
        <p>The API detects both IPv4 and IPv6 clients, including IPv4-mapped IPv6 addresses, using trusted Cloudflare connection metadata. The <code>/ip/version</code> endpoint reports <code>4</code> or <code>6</code>, and fields unavailable in a given request are returned as <code>null</code> rather than guessed.</p>
      </section>
    </main>

    ${renderSiteFooter()}
  </div>`;

  return renderHtmlPage({
    title: 'Edge IP Geo API — Free IP & Geolocation API',
    description:
      'Fast, free IP and geolocation API on Cloudflare Workers. Look up your public IPv4/IPv6 address, country, city, ASN, and network details as JSON, plain text, or XML with no API key.',
    ogTitle: 'Edge IP Geo API — Free IP & Geolocation API',
    ogDescription:
      'Get your public IP address and Cloudflare-derived geolocation metadata with fast JSON, plain-text, and XML endpoints.',
    canonical,
    extraCss: HOME_CSS,
    body
  });
}
