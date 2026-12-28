# AGENTS.md — Development Guidelines

This repository contains **Edge IP Geo API**, a production-grade IP & Geolocation API built for Cloudflare Workers.

These guidelines are for humans and coding agents working in this codebase.

## Goals

- Keep the API **fast, lightweight, and reliable**.
- Keep responses **consistent and backward-compatible** once released.
- Keep security **strict by default**.
- Prefer **Cloudflare-native** capabilities and simple, explicit code.

## Project layout

- `src/index.js` — Worker entry point, request lifecycle, error handling.
- `src/lib/endpoints.js` — **single source of truth** for endpoint definitions (routing + docs).
- `src/lib/router.js` — path normalization and route matching.
- `src/lib/cloudflare.js` — safe extraction of Cloudflare request metadata.
- `src/lib/ip.js` — IP parsing/validation/normalization (IPv4/IPv6/mapped IPv6).
- `src/lib/format.js` — representation selection, formatting and error body shape.
- `src/lib/response.js` — centralized response engine (MIME, headers, length, cache).
- `src/lib/mime.js` — MIME registry and content-based detection.
- `src/lib/negotiate.js` — RFC 9110 `Accept` negotiation with quality values.
- `src/lib/xml.js` — XML serialization, escaping, sitemap generation and validation.
- `src/lib/cors.js` — CORS decision logic.
- `src/lib/headers.js` — security headers and safe header exposure.
- `src/lib/html.js` — shared HTML shell, escaping, and design tokens.
- `src/lib/home.js` — dedicated API homepage renderer (`/`).
- `src/lib/docs.js` — documentation renderer (`/docs`, generated from endpoint definitions).
- `test/` — Vitest tests (Workers pool).

## Architecture principles

1. **Single source of truth for endpoints**  
   Add or change endpoints in `src/lib/endpoints.js`. The docs page and routing consume this list.
2. **No fabricated data**  
   If Cloudflare metadata is missing, return `null` (or an empty safe value). Never guess.
3. **Trust boundaries**  
   Client IP comes from `CF-Connecting-IP`. A Pseudo IPv4 (`240.0.0.0/4`) is replaced by `CF-Connecting-IPv6` or yields `null`. `CF-Connecting-IPv6` (as a fallback), `True-Client-IP`, `X-Real-IP` and `X-Forwarded-For` are forgeable and are only used when `TRUST_PROXY_HEADERS` is explicitly enabled.
4. **Minimal overhead**  
   No DB, no external API calls, no heavy frameworks. Avoid unnecessary allocations and async work.
5. **Consistent responses**  
   Keep JSON shapes stable. Errors must follow the standard `{ success: false, error: { ... } }` structure.
6. **Security by default**
   - Apply security headers on every response.
   - Keep CORS configurable and strict when allowlisted.
   - Never expose secrets or sensitive request headers.
   - Escape any dynamic content rendered into HTML.
   - Pages must not contain scripts; keep the CSP free of `script-src` and `unsafe-eval`.
   - Personalized responses are `no-store` and `noindex`. Only static public resources may be cached.
   - With a CORS allowlist, always send `Vary: Origin` and never reflect unlisted origins.

## Coding conventions

- JavaScript ESM (`type: "module"`).
- Use clear, small, pure functions where practical.
- Prefer explicit validation over permissive parsing.
- Do not add dependencies unless they provide clear value.
- Endpoint definitions are built once per isolate (`ENDPOINTS` in `endpoints.js`); do not rebuild them per request.
- Keep files focused; avoid over-abstraction.
- Run `npm run format:write` before committing if formatting changes.
- Dev tooling needs Node.js 22.19+.

## Endpoint changes

When adding/changing an endpoint:

- Update `src/lib/endpoints.js` (path, method, description, category, handler, scalar flag).
- Ensure it works for JSON, plain text, pretty JSON, and `Accept` header negotiation.
- Ensure HEAD works when GET works.
- Ensure unsupported methods return `405` with `Allow`.
- Add/adjust tests in `test/api.test.js`.
- Update README if the public surface changes.

## Testing

Run locally:

```bash
npm install
npm run lint
npm run format
npm test
npm run test:coverage
npm audit
npm run wrangler:check
```

Tests must:

- use mocked request/CF metadata (no real production IP dependency),
- cover success and failure paths,
- validate security/CORS behavior,
- validate IPv4/IPv6/mapped IPv6 handling.

## Performance requirements

- No external requests, databases, or per-request heavy allocations.
- Static data (endpoint table, route lookup) is built at module load.
- Keep the Worker bundle small; check the `Total Upload` size in `npm run wrangler:check`.

## API compatibility rules

- Do not rename or remove endpoints, JSON fields or query parameters once released.
- Scalar endpoints return the bare value or `null`. Errors use `{ success: false, error: { code, type, message, path } }`.
- New fields may be added to object responses; update docs, README and tests together.

## CI requirements

- Workflows: `ci.yml` (lint, format, coverage tests, Wrangler dry-run on Node 22 and 24, `npm audit`), `codeql.yml`, `dependency-review.yml`.
- Pin third-party Actions to full commit SHAs with a version comment. Keep `permissions` minimal (`contents: read`; `security-events: write` only for CodeQL).
- Never use `continue-on-error` or weaken checks to get green results.
- Dev tooling (Wrangler/Miniflare) requires Node 22.19+, reflected in `engines` and the CI matrix.
- `package.json` `overrides` pin patched transitive dependencies of `@cloudflare/vitest-pool-workers`. Re-run `npm audit` after changing them and remove them when the pool ships patched versions.

## Deployment requirements

- Deploy with `npm run deploy` only after `npm run check`, `npm run test:coverage` and `npm run wrangler:check` pass.
- Cloudflare credentials come from `wrangler login` or CI secrets, never from the repo.
- Keep the Managed Transform "Remove visitor IP headers" off on the production zone, or `ip` will be `null`.

## Documentation maintenance

- Update README.md, `/docs` (generated from `endpoints.js`) and this file in the same change as any behavior change.
- Do not document functionality that does not exist.

## Configuration

Environment/vars (see `wrangler.toml`):

- `CORS_ALLOWED_ORIGINS` — `*` or comma-separated exact origins.
- `TRUST_PROXY_HEADERS` — `true` only behind a trusted proxy you control.
- `CANONICAL_BASE_URL` — canonical domain (`https://ip.itisuniqueofficial.com` by default) for SEO links and `301` redirects.
- `DOCS_BASE_URL` — optional explicit base URL for docs examples (defaults to canonical base URL).

## Security checklist

- [ ] No secrets/credentials committed.
- [ ] Sensitive headers are not exposed by `/headers`.
- [ ] CORS allowlist is enforced for browser origins.
- [ ] OPTIONS preflight returns correct status/headers.
- [ ] Security headers present on all responses.
- [ ] HTML is escaped.
- [ ] Errors do not leak internal stack traces.

## Commits & PRs

- Use meaningful commit messages.
- Keep changes focused.
- Ensure CI passes (lint, format, tests, wrangler dry-run, audit).
- Do not claim verification you did not run.
- Work on a branch for risky changes; never force-push; do not commit `node_modules`, `dist`, `.wrangler`, `.serena`, coverage output or env files.
