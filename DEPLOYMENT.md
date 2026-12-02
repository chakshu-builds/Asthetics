# THE ASTHETICS — Production Deployment & Readiness Guide

This document provides the verified production deployment architecture, environment configuration, database migration procedures, cost/free-tier analysis, backup/rollback procedures, known risks/limitations, and final launch checklist for **THE ASTHETICS**.

> **Important**: `EMAIL_MODE` remains `"preview"` until production email sending via Resend is explicitly authorized and a verified sending domain is configured.

---

## 1. Recommended Production Infrastructure

| Layer | Recommended Service | Free Tier / Hobby | Production Tier & Notes |
| --- | --- | --- | --- |
| **Next.js Hosting** | **Vercel** (or **Fly.io** / **Railway** Docker Node server) | Vercel Hobby (\$0/mo) — non-commercial only, 10s–60s serverless timeouts, 100 GB bandwidth | **Vercel Pro (\$20/mo)** for commercial hosting + longer timeouts, OR **Fly.io / Railway (\$5–\$15/mo)** for a persistent Node.js container (`next start`) |
| **PostgreSQL Database** | **Neon** or **Supabase** (Managed PostgreSQL 15+) | Neon Free (\$0/mo, 0.5 GB storage, auto-suspends after 5 min idle) | **Neon Launch (~\$19/mo)** or **Supabase Pro (\$25/mo)** — supports `btree_gist` extension required by `reservations_no_overlapping_active_table_excl` GiST exclusion constraint and pooled connections (`pgbouncer` / direct migration URL) |
| **Static 3D Assets** | Same-origin `/public` behind Edge CDN (`the_asthetics.glb` 10.4 MB, `/hdris/*` 3.8 MB total, `/draco/*` 0.7 MB total) | Included with Vercel / Cloudflare CDN | `next.config.ts` serves `/hdris/:path*` and `/draco/:path*` with `max-age=31536000, immutable` and `/the_asthetics.glb` with `max-age=86400, stale-while-revalidate=604800` |
| **Transactional Email** | **Resend** | Free (\$0/mo, 3,000 emails/mo, 100/day) | **Resend Pro (\$20/mo)** if volume exceeds 100/day; requires DNS verification (SPF, DKIM, DMARC) on your custom domain |
| **Notification Worker** | Separate persistent worker (`npm run notifications:worker`) on **Fly.io / Railway / Render** OR scheduled cron hitting an authenticated internal endpoint | Free/low-cost small worker VM (~\$5/mo) | Needed because Next.js serverless functions do not run background polling loops |
| **HTTPS, DNS & WAF** | **Cloudflare** (or Vercel Edge Network) | \$0/mo Free DNS + SSL | Set `TRUST_PROXY="true"` only behind a trusted reverse proxy so `getClientIp()` and `isHttpsRequest()` read `x-forwarded-*` headers safely |
| **Monitoring & Logs** | **Sentry** (error tracking) + **Better Stack / UptimeRobot** (`/api/health`) | Free tiers available | `/api/health` checks DB connectivity without leaking secrets |

**Estimated Monthly Production Cost**:
- **Lean Commercial Stack**: Vercel Pro (\$20) + Neon Launch (~\$19) + Fly.io/Railway worker (~\$5) + Resend Free (\$0) ≈ **\$44/month**.
- **Single-Platform Container Stack**: Railway or Fly.io (Next.js server + worker + managed Postgres) ≈ **\$15–\$30/month**.
- **Free-Tier Limitations**: Vercel Hobby prohibits commercial use; Neon Free auto-suspends after 5 minutes of inactivity (causing ~500ms–2s cold wakeups on first DB query); Resend Free caps at 100 emails/day.

---

## 2. Required Environment Variables

Configure these in your hosting secret manager (never commit `.env` to Git; `.gitignore` excludes `.env` and `.env*.local`):

| Variable | Required | Notes |
| --- | --- | --- |
| `DATABASE_URL` | Yes | Pooled PostgreSQL connection string (`postgresql://...?sslmode=require`) |
| `DIRECT_URL` | Recommended | Direct (non-pooled) PostgreSQL URL for `prisma migrate deploy` if using PgBouncer |
| `NEXT_PUBLIC_SITE_URL` | Yes | Canonical public origin (e.g. `https://theasthetics.com`) — used by `getPublicSiteUrl()` in [siteUrl.ts](file:///c:/Users/Chakshu%20Arora/Downloads/the_asthetics_v6_project%20(1)/the_asthetics_v6/src/lib/config/siteUrl.ts) |
| `APP_BASE_URL` | Yes | Same canonical origin (`https://theasthetics.com`) for reservation management links |
| `ADMIN_SESSION_SECRET` | Yes | Minimum 32 random chars (`openssl rand -hex 32`) |
| `RESERVATION_LINK_SECRET` | Yes | Separate minimum 32 random chars for signed guest manage/cancel links |
| `RESTAURANT_TIMEZONE` | Yes | IANA timezone (default `Asia/Kolkata`) |
| `RESERVATION_DURATION_MINUTES` | Yes | Default `120` |
| `RESERVATION_SLOT_INTERVAL_MINUTES` | Yes | Default `30` |
| `RESERVATION_MIN_LEAD_MINUTES` | Yes | Default `15` |
| `RESERVATION_MAX_ADVANCE_DAYS` | Yes | Default `60` |
| `EMAIL_MODE` | Yes | Keep `"preview"` until authorized; switch to `"resend"` only after domain verification |
| `RESEND_API_KEY` | When `resend` | Required when `EMAIL_MODE="resend"` |
| `EMAIL_FROM` | When `resend` | Verified domain sender (e.g. `THE ASTHETICS <reservations@yourdomain.com>`) |
| `STAFF_NOTIFICATION_EMAIL` | Recommended | Restaurant concierge/staff alert inbox |
| `RESERVATION_REMINDER_HOURS_BEFORE` | Yes | Default `24` |
| `TRUST_PROXY` | Yes (behind CDN/LB) | Set `"true"` behind Vercel/Cloudflare/ALB/Nginx; `"false"` otherwise |

---

## 3. Database Migration & Admin Bootstrap Procedures

1. **Verify PostgreSQL Extensions**: Ensure `btree_gist` is supported and enabled (handled in Prisma migrations for the `reservations_no_overlapping_active_table_excl` GiST exclusion constraint).
2. **Run Production Migrations**:
   ```bash
   npx prisma migrate deploy
   ```
3. **Seed Initial Venue Data (Tables, Zones, Operating Hours)**:
   ```bash
   npx prisma db seed
   ```
4. **Bootstrap First Admin Account** (never hardcode credentials in source):
   ```bash
   ADMIN_EMAIL="director@yourdomain.com" ADMIN_PASSWORD="<strong-unique-password>" ADMIN_NAME="Restaurant Director" npm run admin:create
   ```

---

## 4. Hosting & Domain Configuration Steps

1. Point your custom domain DNS (`A`/`CNAME`) to your host (Vercel or reverse proxy/ALB).
2. Enable automatic TLS/HTTPS and verify `Strict-Transport-Security`, `Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, and `Referrer-Policy` headers from [next.config.ts](file:///c:/Users/Chakshu%20Arora/Downloads/the_asthetics_v6_project%20(1)/the_asthetics_v6/next.config.ts).
3. Set both `NEXT_PUBLIC_SITE_URL` and `APP_BASE_URL` to `https://<your-domain>` so `/robots.txt`, `/sitemap.xml`, canonical tags, JSON-LD, and reservation management links resolve to your live origin instead of `http://localhost:3000`.
4. Set `TRUST_PROXY="true"` when behind Vercel/Cloudflare/reverse proxy so `getClientIp()` rate limiting and `isHttpsRequest()` `Secure` session cookies work accurately.
5. Before switching `EMAIL_MODE` to `"resend"`, verify your sending domain in Resend (SPF + DKIM) and update `EMAIL_FROM` to your verified domain.

---

## 5. Backup & Rollback Procedures

- **Database Backups**: Enable automated daily snapshots + Point-in-Time Recovery (PITR) on Neon/Supabase/RDS, plus pre-migration `pg_dump` before any schema change.
- **Application Rollback**: Keep the previous production deployment/container image tagged. Because `public/the_asthetics_original.glb` (`25.8 MB`) is retained alongside the optimized `public/the_asthetics.glb` (`10.4 MB`), 3D asset rollback is also preserved.
- **Database Migration Rollback**: Test migrations against a staging branch/database before production; if a schema migration fails, restore from the pre-migration snapshot/PITR.

---

## 6. Audit Findings, Performance & Remaining Risks

### Audit Findings & Fixes Applied
- **Git & Secrets**: Verified `.env` is ignored by `.gitignore` and not tracked in Git (`git ls-files` shows only `.env.example`).
- **Production URL Unification**: Added `getPublicSiteUrl()` in [siteUrl.ts](file:///c:/Users/Chakshu%20Arora/Downloads/the_asthetics_v6_project%20(1)/the_asthetics_v6/src/lib/config/siteUrl.ts) and wired it into `layout.tsx`, `page.tsx`, `robots.ts`, `sitemap.ts`, and `links.ts` so `APP_BASE_URL` / `NEXT_PUBLIC_SITE_URL` / `VERCEL_PROJECT_PRODUCTION_URL` stay consistent.
- **Draco Caching**: Added `Cache-Control: public, max-age=31536000, immutable` for `/draco/:path*` in [next.config.ts](file:///c:/Users/Chakshu%20Arora/Downloads/the_asthetics_v6_project%20(1)/the_asthetics_v6/next.config.ts).
- **Focus Trap Reliability**: Updated [useFocusTrap.ts](file:///c:/Users/Chakshu%20Arora/Downloads/the_asthetics_v6_project%20(1)/the_asthetics_v6/src/lib/useFocusTrap.ts) to move focus synchronously on drawer mount with a `requestAnimationFrame` fallback.

### Measured Performance (Post Mobile-Profile & Async Compile, Production Build)
- **Desktop (`1440×900`, Chrome ANGLE D3D11 Intel UHD Graphics)**:
  - Initial load / scene-ready: **2,458 ms** (`e2e-webgl.mjs`: `2,383 ms`)
  - Dining Hall FPS: **21.9 FPS** (`e2e-webgl.mjs`: **25.9 FPS** High / **27.8 FPS** Low)
  - Main-thread long tasks: **18 tasks**, max single task **6,529 ms** (total **8,626 ms**; `gl.compileAsync` is used after mount and skipped on mobile, though ANGLE D3D11 still blocks on first-frame HLSL shader compilation/GPU upload across the retained model's PBR materials)
  - JS Heap: **57 MB used / 126 MB total**; `isContextLost() === false`; `0` console/page errors
- **Mobile (`390×844` headless Chrome mobile emulation — distinct from physical mobile hardware)**:
  - Lightweight mobile profile (`dpr: [0.75, 1]`, `antialias: false`, `shadows: false`, `far: 160`, disabled point lights & Bloom) improved emulated Dining Hall FPS from **1.9 FPS** to **12.1 FPS** (`6.4×` speedup) and load time from **8,950 ms** to **7,281 ms**, with `0` errors. Real iOS/Android physical-device testing should still be performed prior to launch.

### Remaining Risks & Limitations
1. **Dependency Security (`npm audit --omit=dev`)**: **Resolved** via `"overrides": { "effect": "^3.22.5" }` in `package.json` (`GHSA-7589-6fvf-x4pw` patched without downgrading `prisma@7.10.1`); `npm audit --omit=dev` now reports **0 vulnerabilities** (`npm audit` with `devDependencies` reports 3 dev-only issues not shipped in production runtime).
2. **Cross-Browser Coverage**: Automated Playwright + `axe-core` tests ran on **Google Chrome** and **Microsoft Edge** on Windows (`0` Edge violations; Chrome reported `0` violations on `/reserve`, `/admin/login`, `/admin` and `1` dynamic canvas-contrast node on `/` depending on frame lighting). **Mozilla Firefox** and **Apple Safari/WebKit** were not installed on this Windows host and remain to be smoke-tested on a macOS/Linux host before launch.
3. **Accessibility Scope**: Automated `axe-core` scans and keyboard/focus-trap/`prefers-reduced-motion` checks passed; manual screen-reader (NVDA/VoiceOver) and physical mobile device testing should still be completed prior to claiming full WCAG 2.2 AA conformance.
4. **CSP Inline Scripts/Styles**: `next.config.ts` uses `'unsafe-inline'` and `'wasm-unsafe-eval'` in `Content-Security-Policy` to support Next.js hydration and Three.js/Draco WASM decoding.
5. **Notification Worker**: In-app notification outbox processing requires running `npm run notifications:worker` on a persistent worker or scheduled cron.

---

## 7. Verified Test Results

All checks passed against the final production build (`next build` + `next start -p 3000`):
- `tsc --noEmit`: passed (exit code `0`)
- `npm run lint` (`eslint`): passed (exit code `0`)
- `vitest run --no-file-parallelism`: **7 test files, 43 tests passed**
- `npm run build`: succeeded
- `node tests/verify-seo-a11y.mjs`: SEO assertions passed + **0 `axe-core` WCAG 2.2 AA violations** on `/`, `/reserve`, `/admin/login`, `/admin` in **Chrome** and **Edge**, plus focus trap & `/reserve` booking/cancellation
- `node tests/e2e-admin.mjs`: `{"ok":true,"adminAuthE2E":"passed"}`
- `npm run test:e2e` (`tests/e2e-webgl.mjs`): passed on desktop (`1440×900`) and mobile (`390×844`) with `0` errors and `0` failed requests

---

## 8. Final Launch Checklist

- [ ] Provision managed PostgreSQL (with `btree_gist`) and configure `DATABASE_URL` / `DIRECT_URL`
- [ ] Configure `NEXT_PUBLIC_SITE_URL` and `APP_BASE_URL` to production `https://` origin
- [ ] Generate unique 32+ char `ADMIN_SESSION_SECRET` and `RESERVATION_LINK_SECRET`
- [ ] Set `TRUST_PROXY="true"` if behind Vercel/Cloudflare/ALB/Nginx
- [ ] Run `npx prisma migrate deploy` and `npx prisma db seed`
- [ ] Create initial admin user via `npm run admin:create`
- [ ] Verify `/api/health`, `/robots.txt`, `/sitemap.xml`, `/opengraph-image`, `/`, `/reserve`, and `/admin/login`
- [ ] Run manual smoke test in Firefox and Safari/WebKit + VoiceOver/NVDA
- [ ] When ready for live email delivery: verify domain in Resend, set `EMAIL_FROM`, set `EMAIL_MODE="resend"`, and start `npm run notifications:worker`
