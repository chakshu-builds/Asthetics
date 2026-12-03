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

## 3. Dependency Audit (`npm audit --omit=dev`)

- **Previous finding**: `effect@3.20.0` (affected range `<=3.22.0`, `GHSA-7589-6fvf-x4pw` — ReDoS in `Schema.TemplateLiteral`, pulled transitively via `@prisma/config@7.10.1` -> `prisma@7.10.1`). `@prisma/config` and `prisma` are CLI/migration tools rather than Next.js request-handling runtime code.
- **Resolution**: Added `"overrides": { "effect": "^3.22.5" }` in `package.json`, upgrading `effect` to `3.22.5` while keeping `prisma@7.10.1` intact (verified with `npx prisma generate` and all 43 Vitest tests).
- **Current status**: `npm audit --omit=dev` reports **`found 0 vulnerabilities`**. (Running `npm audit` including `devDependencies` reports 3 dev-only tooling vulnerabilities that are not shipped in production runtime.)

---

## 4. Remaining Risks & Production Requirements

1. **CSP `'unsafe-inline'`**: Required currently for Next.js App Router hydration scripts and inline styles; migrating to per-request nonces via Next.js middleware (`proxy.ts`) is recommended for stricter XSS defense-in-depth.
2. **In-Memory vs PostgreSQL Rate Limiting**: Default `checkRateLimit` is in-memory per Node process; multi-instance production deployments should use `checkPersistentRateLimit` (`rate_limits` table) or Redis.
3. **TLS Termination**: Deploy behind a TLS-terminating reverse proxy with `TRUST_PROXY="true"` and `COOKIE_SECURE="true"`.
4. **Live Email Delivery**: Currently in `EMAIL_MODE="preview"`; live delivery requires a verified domain and `RESEND_API_KEY`.
