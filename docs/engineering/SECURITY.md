# THE ASTHETICS — Security Audit & Hardening Report (`SECURITY.md`)

## 1. Executive Summary

This document records the Phase 5 security audit, identified vulnerabilities, implemented fixes, regression test results, and remaining risks for **THE ASTHETICS**.

---

## 2. Identified Vulnerabilities & Implemented Fixes

| Severity | Finding | Root Cause | Implemented Fix & Evidence |
| :--- | :--- | :--- | :--- |
| **High** | **No server-side JWT revocation on logout** | `POST /api/admin/auth/logout` cleared the browser cookie but left the signed JWT valid until its 12h `exp` if stolen prior to logout. | Added `tokenVersion` (`Int @default(1)`) to `AdminUser` (`20261201030000_phase5_security_hardening`), embedded `ver` in the JWT payload (`iss: "the-asthetics"`, `aud: "the-asthetics-admin"`), verified `decoded.ver === dbUser.tokenVersion` in `requireAdminSession()`, and incremented `tokenVersion` on logout. Verified in `src/lib/security/security.test.ts`. |
| **High** | **Session cookie `Secure` flag mismatch & missing `ADMIN_SESSION_SECRET` in local `.env`** | `secure: process.env.NODE_ENV === "production"` caused plain HTTP `next start` (`127.0.0.1:3000`) E2E to drop cookies, while missing `ADMIN_SESSION_SECRET` triggered fail-closed 500s on login. | Added `isHttpsRequest(req)` checking `COOKIE_SECURE`, `TRUST_PROXY` + `x-forwarded-proto`, and `req.nextUrl.protocol`; populated 48-byte secrets in gitignored `.env`. Verified by `tests/e2e-admin.mjs`. |
| **Medium** | **CSRF `Origin` / `Referer` gap** | `verifyCsrfOrigin` only checked `Origin` and ignored `Referer` and `TRUST_PROXY` when resolving `Host`. | Updated `verifyCsrfOrigin(req)` in `src/lib/auth/session.ts` to validate both `Origin` and `Referer` against `getExpectedHost(req)` (honoring `x-forwarded-host` only when `TRUST_PROXY=true`). Verified in `security.test.ts` (`403 CSRF_FORBIDDEN`). |
| **Medium** | **`X-Forwarded-For` IP spoofing on rate limits** | `getClientIp(req)` unconditionally trusted `X-Forwarded-For` / `X-Real-IP`, allowing attackers to bypass rate limits by rotating headers. | Restricted proxy header trust to `TRUST_PROXY === "true"` in `src/lib/security/rateLimit.ts`. Added PostgreSQL-backed `checkPersistentRateLimit()` (`rate_limits` table) for multi-instance deployments. Verified in `security.test.ts`. |
| **Medium** | **Unbounded JSON request body size** | Route handlers called `req.json()` without enforcing a payload byte limit. | Added `readJsonBodyWithLimit(req, maxBytes)` (`src/lib/security/http.ts`) enforcing both `Content-Length` and UTF-8 body size (`413 PAYLOAD_TOO_LARGE`) on login and reservation endpoints. Verified in `security.test.ts`. |
| **Medium** | **Missing CSP & HTTP security headers** | No `Content-Security-Policy`, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, or `Cache-Control: no-store` headers were configured. | Added WebGL/Three.js-compatible CSP (`blob:`, `data:`, `frame-ancestors 'none'`, `object-src 'none'`), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Permissions-Policy`, HSTS (prod), and `Cache-Control: no-store` on `/api/*` and `/admin*` in `next.config.ts`. |
| **Low** | **Timing difference on non-existent booking lookup** | `lookupReservation` and `cancelReservation` skipped `SHA-256 + timingSafeEqual` when `record` was `null`. | Added `DUMMY_TOKEN_HASH` verification when `record` is absent in `src/lib/reservations/service.ts`. |
| **Low** | **Health endpoint error string leakage in dev** | `/api/health` included `String(err)` in `NODE_ENV=development`. | Removed raw exception string from `/api/health` error response. |
| **Low** | **Email management JWT missing `iss` / `aud`** | `signReservationManageToken` did not enforce `issuer` / `audience`. | Added `iss: "the-asthetics"` and `aud: "the-asthetics-manage"` in `src/lib/notifications/links.ts`. |

---

## 3. Dependency Audit (`npm audit`)

- **Runtime (`npm audit --omit=dev --audit-level=high`)**: `0 vulnerabilities` (including `"overrides": { "effect": "^3.22.5" }` in `package.json`).
- **Full Tree (`npm audit --audit-level=high`)**: Upgraded `vitest` from `3.2.7` to `^5.1.2` to resolve Dependabot alerts #1–#5 (`tinypool` Critical `GHSA-5gmw-xhrv-c9v3` / `GHSA-85c8-ppgw-ccpr`, and `@vitest/mocker` / `vitest` Moderate `GHSA-82fw-gwwq-j7x9` / `GHSA-qxg6-89mg-rqv8`). Reports **`found 0 vulnerabilities`**.

---

## 4. CI/CD Security Pipeline & Pre-Merge Hardening (`security/hardening`)

- **Automated GitHub Actions ([`.github/workflows/security.yml`](../../.github/workflows/security.yml))**:
  - **Gitleaks** (`v8.30.1` pinned by `sha256` digest): full Git history scan (`0` secrets).
  - **Semgrep** (`1.187.0` pinned by `sha256` digest): `p/owasp-top-ten` + `p/typescript` (`0` blocking findings).
  - **Trivy** (`0.75.0` pinned by `sha256` digest): lockfile & misconfiguration scan (`HIGH,CRITICAL`, `0` findings).
  - **CodeQL (`Analyze (javascript-typescript)`)**: fixed HIGH alert #1 (`js/biased-cryptographic-random` in `src/lib/reservations/tokens.ts`) by replacing modulo byte indexing with `crypto.randomInt(0, REF_ALPHABET.length)`.
  - **OWASP ZAP Baseline** (`zaproxy:stable` pinned by `sha256` digest): runs against a disposable local Next.js + PostgreSQL instance in CI (`FAIL-NEW: 0`). Fixed ZAP-identified `X-Powered-By` header disclosure (`poweredByHeader: false` in `next.config.ts`) and added `Cross-Origin-Opener-Policy`, `Cross-Origin-Embedder-Policy: credentialless`, and `Cross-Origin-Resource-Policy` headers.
  - **Dependabot ([`.github/dependabot.yml`](../../.github/dependabot.yml))**: weekly `npm` and `github-actions` updates with 7-day `cooldown` windows; CI actions pinned to 40-char commit SHAs.
- **Runtime Hardening & Regression Suite (`src/lib/security/security.test.ts` — 13 tests, 55/55 total suite)**:
  - **Streaming Body Limits**: `readJsonBodyWithLimit()` reads `req.body` as a `ReadableStream` and aborts immediately on exceeding `maxBytes`, even when `Content-Length` is omitted. Enforced across all public and admin JSON mutation routes.
  - **Distributed Rate Limiting & Cleanup**: All login, reservation lookup, and cancellation routes (`POST /api/admin/auth/login`, `POST /api/reservations`, `POST /api/reservations/lookup`, `POST /api/reservations/cancel`, `POST /api/reservations/manage/cancel`) use PostgreSQL-backed `checkPersistentRateLimit()`, with periodic pruning of expired in-memory and PostgreSQL `rate_limits` buckets.
  - **Vercel Client IP & CSRF**: `getClientIp()` trusts Vercel-injected `x-real-ip` / `x-vercel-forwarded-for` when `VERCEL=1` (and `TRUST_PROXY=true` elsewhere). `verifyCsrfOrigin()` additionally rejects `sec-fetch-site: cross-site` on mutating requests alongside `Origin`/`Referer` host checks and `HttpOnly; SameSite=Lax; Secure` cookies.
- **Branch Protection (`main`)**: Requires PRs and passing `Gitleaks history scan`, `Semgrep source scan`, `npm dependency audit`, `Trivy dependency and configuration scan`, `Lint, typecheck, tests and build`, and `CodeQL` status checks.

---

## 5. Remaining Risks & Architectural Trade-offs

1. **CSP `'unsafe-inline'` (`next.config.ts`)**: Evaluated nonce-based CSP; currently retained `'unsafe-inline'` (with `'wasm-unsafe-eval'` in prod and `'unsafe-eval'` dev-only) because React Three Fiber / Three.js `DRACOLoader` Blob workers, Next.js static page hydration, and React inline `style={{ ... }}` attributes break or force all static routes dynamic under strict nonce-only CSP.
2. **ZAP Passive Informational Warnings**: `Modern Web Application [10109]`, `Non-Storable Content [10049]` (intentional `no-store` on `/admin` and `/api`), `Content-Type Header Missing [10019]` on empty-body `308` redirects, `Big Redirect Detected [10044]` on `/admin` -> `/admin/login` RSC redirect, and `CSP: script-src unsafe-inline [10055]` are surfaced in CI logs (`-I` prevents informational warnings from failing builds while keeping `FAIL` blocking).
3. **In-Memory Read/Cron Limiters**: `GET /api/availability` (`90/min`) and cron-secret-authenticated `POST /api/internal/notifications/process` (`30/min`) remain on fast in-memory `checkRateLimit()`.
4. **Third-Party Static Decoder**: `public/draco/draco_decoder.js` is a minified third-party Google WASM loader.
