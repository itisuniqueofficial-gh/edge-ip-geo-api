# Edge IP Geo API

A production-grade, lightweight IP & Geolocation API built for [Cloudflare Workers](https://workers.cloudflare.com/).

Edge IP Geo API returns the caller's IP address and Cloudflare-derived geolocation/network metadata with fast, predictable, and secure responses. It supports IPv4 and IPv6, JSON and plain-text output, and includes a built-in documentation page.

## Features

- **Fast & lightweight** — no database, no external API calls, minimal runtime overhead.
- **IPv4 + IPv6** — supports IPv4, compressed/expanded IPv6, and IPv4-mapped IPv6.
- **Reliable IP detection** — uses Cloudflare's trusted `CF-Connecting-IP` by default; proxy forwarding headers are only trusted when explicitly enabled.
- **Consistent responses** — stable JSON schemas, correct status codes, and predictable error payloads.
- **Flexible formats** — JSON (default), pretty JSON (`?pretty=1`), plain text (`?format=plain` / `Accept: text/plain`), and XML (`?format=xml` / `Accept: application/xml`) with automatic MIME type and `Accept` negotiation.
- **Secure by default** — strict CORS controls, security headers, CSP, safe header exposure, and no secret leakage.
- **Built-in site** — lightweight API homepage at `/` and complete responsive, SEO-friendly documentation at `/docs`.
- **Canonical domain** — defaults to `https://ip.itisuniqueofficial.com`, with automatic `301` redirects from `*.pages.dev`, `*.workers.dev`, `www`, parent domain, and HTTP to the canonical URL.
- **Tested** — automated Vitest tests covering endpoints, formats, IP handling, CORS, security, SEO, redirects, and error cases.
- **CI-ready** — GitHub Actions for linting, formatting, tests, Wrangler dry-run checks, and dependency audits.

## Endpoints

### Basic information

| Endpoint      | Description                               |
| ------------- | ----------------------------------------- |
| `/ip`         | Client IP address and detected IP version |
| `/ip/version` | Detected IP version (`4` or `6`)          |
| `/country`    | Country code (ISO 3166-1 alpha-2)         |
| `/continent`  | Continent code                            |
| `/region`     | Region/state name                         |
| `/city`       | City                                      |
| `/postalCode` | Postal code                               |
| `/latitude`   | Approximate latitude                      |
| `/longitude`  | Approximate longitude                     |
| `/timezone`   | IANA timezone                             |
| `/isp`        | AS organization / ISP name                |
| `/asn`        | Autonomous System Number                  |
| `/colo`       | Cloudflare colo code serving the request  |
| `/ua`         | Client User-Agent                         |

### Network information

| Endpoint   | Description                                                      |
| ---------- | ---------------------------------------------------------------- |
| `/network` | Network info (IP, ASN, ISP, colo, protocol, TLS)                 |
| `/http`    | HTTP/TLS connection info                                         |
| `/tls`     | TLS version and cipher                                           |
| `/headers` | Safe subset of request headers (sensitive headers never exposed) |

### Combined information

| Endpoint    | Description                                               |
| ----------- | --------------------------------------------------------- |
| `/meta`     | Compact combined metadata                                 |
| `/location` | Location-focused fields                                   |
| `/full`     | Full combined response (location, network, http, headers) |

### Utility endpoints

| Endpoint       | Description                                              |
| -------------- | -------------------------------------------------------- |
| `/`            | API homepage (overview and quick access)                 |
| `/docs`        | Complete technical documentation                         |
| `/health`      | Health check                                             |
| `/status`      | Service status                                           |
| `/version`     | API version                                              |
| `/diagnostics` | Safe IP-detection diagnostics (no IP values or secrets)  |
| `/robots.txt`  | Robots file (allows docs, blocks personalized endpoints) |
| `/sitemap.xml` | XML sitemap for documentation                            |
| `/favicon.ico` | Favicon                                                  |

## Response formats

### JSON (default)

```bash
curl -s "https://<your-worker>.workers.dev/country"
# "US"  (scalar endpoints return the bare JSON value, or null when unavailable)
```

### Plain text

```bash
curl -s "https://<your-worker>.workers.dev/country?format=plain"
# US
```

### Pretty JSON

```bash
curl -s "https://<your-worker>.workers.dev/full?pretty=1"
```

### XML

```bash
curl -s "https://<your-worker>.workers.dev/country?format=xml"
# <?xml version="1.0" encoding="UTF-8"?>
# <response>US</response>
```

### Accept header

```bash
curl -s -H "Accept: text/plain" "https://<your-worker>.workers.dev/country"
# US
```

The `format` query parameter takes precedence over the `Accept` header. `Accept` supports quality values (`q`), wildcards (`application/*`, `*/*`), and deterministic defaults. Unsupported `format` values or unacceptable `Accept` headers return `406 Not Acceptable`. All responses are built through the centralized engine in `src/lib/response.js`, which matches body, `Content-Type`, charset, `Content-Length`, `Vary`, caching, and security headers.

## Query parameters

| Parameter | Values                                                      | Description                  |
| --------- | ----------------------------------------------------------- | ---------------------------- |
| `format`  | `json` (default), `plain` (`text`/`txt`), `xml`, `text-xml` | Response representation      |
| `pretty`  | `1`, `true`, `yes`                                          | Pretty-print JSON/XML output |

## Error responses

Errors return a consistent JSON structure:

```json
{
  "success": false,
  "error": {
    "code": 404,
    "type": "Not Found",
    "message": "The requested endpoint does not exist.",
    "path": "/unknown"
  }
}
```

Common status codes:

- `403` — origin not allowed by CORS allowlist
- `404` — endpoint not found
- `406` — unsupported `format` value or unacceptable `Accept` header
- `405` — method not allowed
- `500` — internal server error

## CORS

CORS is enabled for public API use.

- Default: `CORS_ALLOWED_ORIGINS="*"` (all origins allowed)
- Restrict origins with a comma-separated allowlist:
  ```toml
  [vars]
  CORS_ALLOWED_ORIGINS = "https://example.com,https://app.example.com"
  ```
- Allowed methods: `GET, HEAD, OPTIONS`
- Preflight (`OPTIONS` with `Origin`) requests are handled automatically; a plain `OPTIONS` on a known route returns `204` with `Allow: GET, HEAD, OPTIONS`
- With an allowlist, responses add `Vary: Origin` and only the matching origin is echoed (arbitrary origins are never reflected)
- Disallowed origins receive a `403` JSON error

## IP detection & trust model

The API uses trusted Cloudflare metadata as the primary source of client IP information.

- **Primary source:** `CF-Connecting-IP` (set by Cloudflare)
- **Pseudo IPv4:** when Cloudflare Pseudo IPv4 "Overwrite Headers" replaces `CF-Connecting-IP` with a Class E address (`240.0.0.0/4`), the real IPv6 from `CF-Connecting-IPv6` is returned. If no IPv6 header is present, the IP is reported as `null` rather than returning the synthetic address.
- **Opt-in fallbacks (only when `TRUST_PROXY_HEADERS="true"`):** `CF-Connecting-IPv6` and `True-Client-IP` (on requests with `request.cf`), then `X-Real-IP` and the left-most `X-Forwarded-For` value. These are ordinary request headers that a client can forge, so they are ignored by default.
- **Default:** forwarding headers are ignored to prevent spoofing and `ip` is `null` when `CF-Connecting-IP` is missing
- Invalid IP values are rejected
- IPv4-mapped IPv6 addresses are normalized to their IPv4 form in responses

> Only enable `TRUST_PROXY_HEADERS` when the Worker is behind a trusted proxy you control.
>
> **If `/ip` returns `null` on Cloudflare:** open the Cloudflare dashboard → **Rules → Transform Rules → Managed Transforms**, and make sure **"Remove visitor IP headers"** is **off** (also check any custom Transform Rules that delete `CF-Connecting-IP`, `CF-Connecting-IPv6`, or `True-Client-IP`). That transform intentionally strips visitor IP headers while still leaving `request.cf` location data available, so the Worker has no trusted IP to return. `request.cf` never contains the client IP itself, so this is a zone configuration issue that cannot be repaired inside Worker code.

### Diagnostics

All API responses include a non-identifying `X-IP-Detection` header (`ok:<source>`, `missing:missing-trusted-ip-headers`, `missing:pseudo-ipv4-without-ipv6`, or `invalid:<reason>`). `GET /diagnostics` returns structured JSON with the detection `status`, `reason`, `source`, `version`, `cfMetadataPresent`, and header presence states (`present`, `absent`, `invalid`, `untrusted`). It never returns actual IP addresses or sensitive headers, is `no-store` / `noindex, nofollow`, and is disallowed in `/robots.txt`.

## Configuration

Configure via Wrangler `[vars]` (or environment bindings):

| Variable               | Default                             | Description                                                       |
| ---------------------- | ----------------------------------- | ----------------------------------------------------------------- |
| `CORS_ALLOWED_ORIGINS` | `*`                                 | Comma-separated allowed origins, or `*` for all                   |
| `TRUST_PROXY_HEADERS`  | `false`                             | Trust `X-Forwarded-For`/`X-Real-IP` (only behind trusted proxies) |
| `CANONICAL_BASE_URL`   | `https://ip.itisuniqueofficial.com` | Canonical domain for SEO links and `301` redirects                |
| `DOCS_BASE_URL`        | _(canonical base URL)_              | Base URL used in documentation examples                           |

See [`wrangler.toml`](./wrangler.toml).

### Canonical domain & redirects

The Worker defaults to `https://ip.itisuniqueofficial.com` as its canonical base URL. Requests to deploy aliases (`*.pages.dev`, `*.workers.dev`), `www` aliases, the parent domain (`itisuniqueofficial.com`, `www.itisuniqueofficial.com`), or plain `http://` on the canonical host receive a `301` permanent redirect to the same path and query on the canonical HTTPS URL.

Documentation includes `<link rel="canonical">`, Open Graph/Twitter metadata, a responsive viewport, `/robots.txt`, and `/sitemap.xml`. Personalized API responses are marked `noindex, nofollow`.

## Project structure

```text
.
├── .github/workflows/      # CI workflows
├── src/
│   ├── index.js            # Worker entry point / request handling
│   └── lib/
│       ├── cloudflare.js   # Cloudflare metadata extraction
│       ├── config.js       # Runtime config parsing
│       ├── cors.js         # CORS policy
│       ├── docs.js         # Documentation HTML renderer (/docs)
│       ├── endpoints.js    # Endpoint definitions (single source of truth)
│       ├── format.js       # Representation selection & error bodies
│       ├── headers.js      # Security/response headers
│       ├── home.js         # API homepage renderer (/)
│       ├── html.js         # Shared HTML layout, CSS & escaping
│       ├── ip.js           # IP parsing/validation/normalization
│       ├── mime.js         # MIME registry & content detection
│       ├── negotiate.js    # Accept-header negotiation
│       ├── response.js     # Centralized response engine
│       ├── router.js       # Request routing
│       └── xml.js          # XML serialization, sitemaps & validation
├── test/                   # Vitest tests
├── AGENTS.md               # Development guidelines for agents
├── eslint.config.js
├── package.json
├── vitest.config.js
└── wrangler.toml
```

## Local development

### Prerequisites

- Node.js 22.19+ (required by the current Wrangler/Miniflare dev tooling; the deployed Worker does not run on Node)
- npm

### Install

```bash
npm install
```

### Run locally

```bash
npm run dev
```

Wrangler will start a local dev server (with Cloudflare-like request metadata where available).

### Run tests

```bash
npm test
```

### Lint & format

```bash
npm run lint
npm run format
```

### Coverage

```bash
npm run test:coverage
```

Thresholds are enforced in `vitest.config.js`.

### Full check (lint + format + tests)

```bash
npm run check
```

### Wrangler dry-run (build/compatibility check)

```bash
npm run wrangler:check
```

## Deployment (Cloudflare Workers)

1. Authenticate Wrangler:
   ```bash
   npx wrangler login
   ```
2. Review `wrangler.toml` (name, vars, routes as needed).
3. Deploy:
   ```bash
   npm run deploy
   ```

### Optional: GitHub Actions deploy

A deploy workflow can be added if you want automated deployments. To enable it safely:

- Add `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` as GitHub repository secrets.
- Use a workflow that runs `wrangler deploy` only on trusted refs.

> This repository does **not** include secrets and does not attempt production deployment without credentials.

## Security notes

- Security headers are applied to all responses (CSP, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, HSTS, etc.).
- `/headers` exposes only a safe allowlist of non-sensitive request headers.
- No cookies, authorization headers, API keys, or forwarding headers are exposed.
- HTML output is escaped.
- API responses are `no-store` (personalized data); docs/static assets are cacheable.
- Pages contain no JavaScript. The CSP has no `script-src`/`connect-src` (inherits `default-src 'none'`) and allows inline styles only.
- CI runs ESLint, Prettier, tests with coverage thresholds, Wrangler dry-run, `npm audit`, CodeQL, and dependency review. Third-party Actions are pinned to commit SHAs and workflows use read-only permissions.

## Known limitations

- Geolocation comes from Cloudflare's `request.cf` and is approximate. City, region, postal code and coordinates can be missing or inaccurate, and Cloudflare controls database updates. Missing values are returned as `null`.
- `asOrganization` is exposed as `isp`; it is the AS organization, not necessarily the retail ISP.
- If a zone strips visitor IP headers (Managed Transform "Remove visitor IP headers"), `ip` is `null`.
- Local `wrangler dev` provides limited or synthetic `request.cf` data.
- Development tooling needs Node.js 22.19+. The `overrides` in `package.json` pin patched transitive dependencies of the Vitest Workers pool; review them when upgrading it.

## Limitations

- Geolocation and network fields depend on Cloudflare request metadata. When unavailable (e.g., some local contexts), fields return `null` rather than fabricated values.
- Geolocation is approximate (IP-based).
- No IP lookup for arbitrary IPs is provided (this API reports about the calling request). This is intentional for trust and simplicity.

## License

[MIT](./LICENSE)
