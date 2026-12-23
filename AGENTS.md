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
   Client IP comes from `CF-Connecting-IP`. Only use `X-Forwarded-For` / `X-Real-IP` when `TRUST_PROXY_HEADERS` is explicitly enabled.
4. **Minimal overhead**  
   No DB, no external API calls, no heavy frameworks. Avoid unnecessary allocations and async work.
5. **Consistent responses**  
   Keep JSON shapes stable. Errors must follow the standard `{ success: false, error: { ... } }` structure.
6. **Security by default**
   - Apply security headers on every response.
   - Keep CORS configurable and strict when allowlisted.
   - Never expose secrets or sensitive request headers.
   - Escape any dynamic content rendered into HTML.

## Coding conventions

- JavaScript ESM (`type: "module"`).
- Use clear, small, pure functions where practical.
- Prefer explicit validation over permissive parsing.
- Do not add dependencies unless they provide clear value.
- Keep files focused; avoid over-abstraction.
- Run `npm run format:write` before committing if formatting changes.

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
npm run wrangler:check
```

Tests must:

- use mocked request/CF metadata (no real production IP dependency),
- cover success and failure paths,
- validate security/CORS behavior,
- validate IPv4/IPv6/mapped IPv6 handling.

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
