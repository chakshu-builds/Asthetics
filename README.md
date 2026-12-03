<div align="center">

<a href="https://asthetics-seven.vercel.app/">
  <img src="docs/readme/assets/hero-banner.svg" alt="THE ASTHETICS — Coastal Dining Pavilion Hero Banner" width="100%" />
</a>

<br /><br />

<a href="https://asthetics-seven.vercel.app/"><img src="https://img.shields.io/badge/Explore_Live_Experience-101512?style=for-the-badge&logoColor=F2EFE7&color=243B30&labelColor=101512" alt="Explore Live Experience" /></a>
&nbsp;
<a href="#system-architecture"><img src="https://img.shields.io/badge/Technical_Architecture-101512?style=for-the-badge&color=101512&labelColor=243B30" alt="Technical Architecture" /></a>
&nbsp;
<a href="#performance-engineering"><img src="https://img.shields.io/badge/Performance_Benchmarks-101512?style=for-the-badge&color=101512&labelColor=243B30" alt="Performance Benchmarks" /></a>
&nbsp;
<a href="#developer-documentation"><img src="https://img.shields.io/badge/Developer_Setup-101512?style=for-the-badge&color=101512&labelColor=243B30" alt="Developer Setup" /></a>

<br />

<sub>Live deployment: <a href="https://asthetics-seven.vercel.app/"><strong>https://asthetics-seven.vercel.app/</strong></a></sub>

</div>

---

## Introduction

**THE ASTHETICS** is not a conventional restaurant landing page. It is an interactive coastal dining pavilion built in Blender and rendered in real-time WebGL, connected directly to a full-stack reservation, administration, and transactional email platform.

Guests often book a table without knowing the atmosphere, sightlines, or proximity to the shoreline. THE ASTHETICS solves that by letting visitors walk through the pavilion in first-person 3D, switch between *Golden hour*, *Daylight*, and *After dark* atmospheres, sit down at any of **144 seat viewpoints** across **36 tables**, and reserve the exact table they just previewed—or complete the same reservation through an accessible non-WebGL flow at `/reserve`.

> **Portfolio Demonstration Notice:** This project is a non-commercial creative engineering and full-stack architecture portfolio demonstration. It does not represent an operational restaurant.

---

## Project Showcase

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/readme/assets/arrival.webp" alt="Cinematic Arrival Plaza" width="100%" />
      <br />
      <sub><strong>01 · Arrival Plaza</strong> — Reflective water court, travertine colonnade, and architectural monogram</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/readme/assets/dining-hall.webp" alt="Main Dining Hall" width="100%" />
      <br />
      <sub><strong>02 · Dining Hall</strong> — Fluted walnut walls, flagstone floors, and calibrated PBR lighting</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/readme/assets/ocean-terrace.webp" alt="Ocean Terrace" width="100%" />
      <br />
      <sub><strong>03 · Ocean Terrace</strong> — Poolside teak deck with festoon lighting and coastal framing</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/readme/assets/sunset-deck.webp" alt="Sunset Deck" width="100%" />
      <br />
      <sub><strong>04 · Sunset Deck</strong> — Beachfront loungers, octagonal parasols, and animated ocean normal maps</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/readme/assets/seat-perspective.webp" alt="Seat-Level Table Perspective" width="100%" />
      <br />
      <sub><strong>05 · Seat-Level Sightline</strong> — Seated camera view from Table 05 (T05-S01) paired with live booking</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/readme/assets/admin-dashboard.webp" alt="Operations Admin Dashboard" width="100%" />
      <br />
      <sub><strong>06 · Hospitality Console</strong> — Role-based `/admin` workspace with Recharts analytics &amp; floor plan</sub>
    </td>
  </tr>
</table>

<div align="center">
  <img src="docs/readme/assets/mobile-experience.webp" alt="Mobile Touch Exploration" width="320" />
  <br />
  <sub><strong>07 · Mobile Experience</strong> — Responsive 390×844 viewport with touch D-pad navigation and low-overhead mobile profile</sub>
</div>

---

## Key Features

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>Immersive Experience</h3>
      <ul>
        <li>Interactive first-person 3D restaurant exploration</li>
        <li><strong>4</strong> dining zones (<em>Dining Hall</em>, <em>The Bar</em>, <em>Ocean Terrace</em>, <em>Sunset Deck</em>)</li>
        <li><strong>36</strong> reservable tables &amp; <strong>144</strong> seat viewpoints</li>
        <li><em>Daylight</em>, <em>Golden hour</em>, and <em>After dark</em> HDRI atmospheres</li>
        <li>Guided architectural walkthrough &amp; proximity sliding doors</li>
        <li>Desktop (WASD/click-to-walk) &amp; mobile touch controls</li>
        <li>Adaptive rendering quality with automatic effect step-down</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>Reservation Engine</h3>
      <ul>
        <li>Live slot &amp; table availability checks</li>
        <li>Timezone-aware scheduling (<code>Asia/Kolkata</code> default)</li>
        <li>PostgreSQL GiST exclusion constraint double-booking prevention</li>
        <li>Self-service cancellation and rescheduling</li>
        <li>Signed <code>HS256</code> reservation-management links (<code>/reservations/manage</code>)</li>
        <li>WCAG 2.2 AA accessible non-WebGL booking flow (<code>/reserve</code>)</li>
      </ul>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>Administration</h3>
      <ul>
        <li>Role-based authentication (<code>ADMIN</code> / <code>STAFF</code>)</li>
        <li>Full reservation lifecycle management &amp; walk-in booking</li>
        <li>Live SVG floor-plan occupancy &amp; table blocking</li>
        <li>Customer directory &amp; visit history</li>
        <li>7-day reservation &amp; zone occupancy analytics (Recharts)</li>
        <li>Outbox notification monitoring &amp; manual retry</li>
        <li>Immutable administrative audit logs</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>Transactional Notifications</h3>
      <ul>
        <li>Gmail SMTP integration via Nodemailer (<code>TLSv1.2</code>)</li>
        <li>Branded HTML &amp; plain-text booking confirmations</li>
        <li>Rescheduling &amp; cancellation notifications</li>
        <li>Scheduled 24-hour pre-seating reminders</li>
        <li>Persistent PostgreSQL <code>NotificationOutbox</code> queue</li>
        <li>Exponential backoff retries (<code>maxAttempts = 5</code>)</li>
        <li><code>FOR UPDATE SKIP LOCKED</code> duplicate prevention</li>
        <li>Atomic PostgreSQL <code>EMAIL_DAILY_LIMIT</code> quota enforcement</li>
      </ul>
    </td>
  </tr>
</table>

---

## System Architecture

<div align="center">
  <img src="docs/readme/assets/architecture-diagram.svg" alt="THE ASTHETICS System Architecture Diagram" width="100%" />
</div>

1. **Client & 3D Scene:** Next.js 16 App Router serves the WebGL canvas (`/`), the non-WebGL accessible booking route (`/reserve`), self-service management (`/reservations/manage`), and the operations console (`/admin`).
2. **API & Security Boundary:** Route Handlers validate inputs with Zod, enforce rate limits and CSRF `Origin`/`Referer` checks, verify `HS256` JWTs (`ADMIN`/`STAFF`), and execute atomic Prisma transactions.
3. **Database & Outbox:** Neon PostgreSQL enforces overlap integrity via `reservations_no_overlapping_active_table_excl` (`btree_gist`) and stores `notification_outbox` rows atomically inside the same reservation transaction.
4. **Delivery Pipeline:** Next.js `after()` triggers immediate SMTP dispatch upon booking/cancellation/reschedule, while Vercel Cron (`0 6 * * *`, authenticated by `CRON_SECRET`) recovers retries and dispatches scheduled reminders.

---

## Performance Engineering

<div align="center">
  <img src="docs/readme/assets/performance-charts.svg" alt="THE ASTHETICS Performance Engineering Benchmarks" width="100%" />
</div>

### Verified Benchmark Progression

| Metric | Original / Pre-Extreme Baseline | Intermediate (Pre-CC0) | Final CC0 Production | Notes |
| --- | --- | --- | --- | --- |
| **GLB Payload (on disk)** | `25.2 MB` → `10.42 MB` | `4.94 MB` | **`4.32 MB`** (`-82.9%`) | `3.11 MB` compressed HTTP transfer |
| **Source Triangles (instanced)** | `4,238,656` (pre-extreme) | `914,581` | **`1,092,457`** | Preserves smooth chair/stool silhouettes |
| **Draw Calls (Dining Hall, Low)** | `409` | `401` | **`145`** (`-63.8%`) | Measured with `EffectComposer` off |
| **Shader Programs (High)** | `120` | `100` → `56` | **`34`** (`-66.0%` vs `100`) | Material & attribute consolidation |
| **Desktop Hall FPS (High)** | `21.3 FPS` | `32.6 FPS` | **`47.0 FPS`** (`43.8` E2E) | Headless Chrome ANGLE D3D11 (Intel UHD) |
| **Desktop Hall FPS (Low)** | — | `56.1 FPS` | **`76.4 FPS`** | E2E WebGL benchmark |
| **Mobile Hall FPS (Emulated)** | `15.7 FPS` | `22.9 FPS` | **`27.0 FPS`** | Chromium `390×844` mobile emulation |
| **Max Main-Thread Long Task** | `7,209 ms` | `5,194 ms` → `1,214 ms` | **`1,151 ms`** (`-84.0%`) | `totalLongTaskMs`: `3,791 ms` |
| **Automated Test Suite** | `43` | `48` | **`49 / 49 passed`** | Unit, integration, DB concurrency, security |

### Engineering Techniques Behind the Gains

- **Targeted Mesh Simplification & Draco Compression:** Applied `MeshoptSimplifier` per mesh role (preserving architectural shells and chair silhouettes) plus Draco Edgebreaker quantization.
- **WebP Texture Compression:** Downscaled non-color maps (`normal`, `roughness`, `ao`) to max `256×256` and `baseColor` maps to max `512×512` in WebP, capping texture anisotropy at `2`.
- **Geometry Instancing & Material Consolidation:** Merged compatible static opaque meshes across groups, instanced repeated geometry, normalized vertex attributes (`uv1`/`tangent`), and deduplicated equivalent materials in `src/lib/sceneBatching.ts`.
- **Shader & Transmission Optimization:** Stripped heavy clearcoat/sheen/specular extensions on opaque surfaces and replaced physical `transmission` passes with lightweight specular glass on mobile and non-`high` presets.
- **Progressive GPU Reveal & Lazy HDRIs:** Staggered interior mesh visibility across frames (`BATCH_SIZE = 18`) so arrival renders first without multi-second shader compilation freezes, and deferred `day.hdr`/`night.hdr` PMREM generation until selected.
- **Adaptive Rendering Quality:** Automatically steps down post-processing and practical point lights when sustained frame rate drops below `26 FPS`, alongside immediate `DRACOLoader` worker disposal after decode.

---

## Technology Stack

| Category | Technologies (`package.json` verified) |
| --- | --- |
| **Frontend** | Next.js `16.4.6` (App Router, Turbopack), React `19.3.1`, TypeScript `5.9.3`, Zustand `5.1.0`, Recharts `^3.11.3`, `@phosphor-icons/react` `2.1.10` |
| **3D Graphics** | Three.js `0.187.0`, `@react-three/fiber` `9.8.2`, `@react-three/postprocessing` `3.2.2`, `postprocessing` `6.39.6`, GSAP `3.15.1`, Draco WASM, Blender `5.3` |
| **Backend** | Next.js Route Handlers, Zod `^4.6.7`, `jose` `^6.2.19`, Node.js `crypto` |
| **Database** | Neon PostgreSQL (`btree_gist`), Prisma `^7.10.1`, `@prisma/adapter-pg` `^7.10.1`, `pg` `^8.23.1` |
| **Auth & Security** | `HS256` JWT sessions (`HttpOnly`, `SameSite=Lax`, `Secure` in prod), `tokenVersion` revocation, CSRF origin checks, CSP, HSTS |
| **Notifications** | Nodemailer `^10.6.2` (Gmail SMTP `TLSv1.2`), Resend `^6.41.0` (optional provider), persistent `NotificationOutbox` |
| **Testing** | Vitest `3.2.7` (`49` tests), Playwright Core `1.65.1`, `@axe-core/playwright` `^4.14.1`, ESLint `9.39.5` |
| **Infrastructure** | GitHub (private repo), Vercel (Serverless + Daily Hobby Cron `vercel.json`), Docker Compose (local Postgres) |

---

## Security and Reliability

The application implements defense-in-depth engineering controls (note: no independent third-party security audit or certification is claimed):

- **Database-Level Concurrency Integrity:** PostgreSQL `btree_gist` exclusion constraint (`reservations_no_overlapping_active_table_excl`) rejects overlapping `CONFIRMED`/`SEATED` reservations at the database layer.
- **Transactional Reservations & Outbox:** Reservations, customer records, and `NotificationOutbox` rows are committed atomically in a single Prisma transaction.
- **Authentication & RBAC:** Admin sessions use `HS256` JWTs via `jose` stored in `HttpOnly` cookies, validated against database `isActive` and `tokenVersion` with `ADMIN`/`STAFF` role checks.
- **CSRF & Transport Headers:** Mutating admin endpoints verify `Origin`/`Referer`, and `next.config.ts` applies `Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, and `Strict-Transport-Security`.
- **Distributed Rate Limiting & Bot Protection:** `POST /api/reservations` enforces PostgreSQL-backed `checkPersistentRateLimit` for both client IP (`TRUST_PROXY`-gated) and email cooldowns, alongside a form honeypot (`website`).
- **Database TLS:** `normalizePgSslMode` upgrades `sslmode=require`/`prefer`/`verify-ca` to `sslmode=verify-full` for Neon PostgreSQL connections.
- **Signed Management Links:** Customer manage URLs carry `HS256` tokens scoped to `bookingReference`, issuer, and audience.
- **Atomic Email Quota Enforcement:** `reserveDailyEmailQuota` uses an atomic PostgreSQL `INSERT ... ON CONFLICT DO UPDATE ... WHERE count < dailyLimit` on `rate_limits` so concurrent workers cannot exceed `EMAIL_DAILY_LIMIT`.

---

## Developer Documentation

<details>
<summary><strong>Project Structure</strong></summary>

```text
the_asthetics_v6/
├── docs/
│   ├── architecture/           # BACKEND.md, ADMIN.md, NOTIFICATIONS.md
│   ├── engineering/            # PERFORMANCE.md, ACCESSIBILITY.md, SECURITY.md, SEO.md
│   ├── deployment/             # DEPLOYMENT.md
│   └── readme/assets/          # README SVGs & compressed WebP screenshots (excluded from Vercel)
├── prisma/                     # Prisma 7 schema, migrations (incl. GiST & outbox), seed
├── public/                     # Runtime static assets (4.32 MB CC0 GLB, /hdris, /draco, JSON)
├── scripts/                    # create-admin.ts, notification-worker.ts
├── src/
│   ├── app/                    # App Router pages (/, /reserve, /admin, /reservations/manage) & APIs
│   ├── components/             # 3D scene (RestaurantCanvas, SceneContent, SkyDome, PostEffects) & UI
│   ├── lib/                    # batching, navigation, reservations, notifications, auth, security
│   └── store/                  # Zustand state store
├── tests/                      # e2e-webgl.mjs, e2e-admin.mjs, verify-seo-a11y.mjs
├── THIRD_PARTY_LICENSES.md     # Complete CC0, Apache-2.0, MIT, and SIL OFL 1.1 notices
└── vercel.json                 # Vercel Hobby daily cron (/api/internal/notifications/process)
```

</details>

<details>
<summary><strong>Detailed Technical Guides (<code>docs/</code>)</strong></summary>

- **Architecture:** [Backend & Reservation Engine](docs/architecture/BACKEND.md) · [Admin Console](docs/architecture/ADMIN.md) · [Notification Outbox](docs/architecture/NOTIFICATIONS.md)
- **Engineering:** [3D Performance](docs/engineering/PERFORMANCE.md) · [Accessibility](docs/engineering/ACCESSIBILITY.md) · [Security](docs/engineering/SECURITY.md) · [SEO](docs/engineering/SEO.md)
- **Deployment:** [Production Deployment Guide](docs/deployment/DEPLOYMENT.md)

</details>

<details>
<summary><strong>Local Installation &amp; Environment Configuration</strong></summary>

```bash
npm install
cp .env.example .env
```

Configure `.env` with placeholder-formatted values (never commit `.env`):

```env
DATABASE_URL="postgresql://USER:PASSWORD@HOST:5432/asthetics_db?sslmode=verify-full"
DIRECT_URL="postgresql://USER:PASSWORD@HOST:5432/asthetics_db?sslmode=verify-full"

ADMIN_SESSION_SECRET="replace-with-32-plus-char-random-secret"
RESERVATION_LINK_SECRET="replace-with-32-plus-char-random-secret"
CRON_SECRET="replace-with-32-plus-char-random-secret"

EMAIL_MODE="preview"                  # "preview" | "smtp" | "resend"
EMAIL_RECIPIENT_MODE="restricted"     # "restricted" | "public"
EMAIL_ALLOWED_RECIPIENTS="you@example.com"
EMAIL_DAILY_LIMIT="400"

SMTP_HOST="smtp.gmail.com"
SMTP_PORT="465"
SMTP_SECURE="true"
SMTP_USER="your-smtp-user@example.com"
SMTP_PASSWORD="your-app-password"
EMAIL_FROM="THE ASTHETICS <reservations@example.com>"

APP_BASE_URL="http://localhost:3000"
NEXT_PUBLIC_SITE_URL="http://localhost:3000"
TRUST_PROXY="false"
```

</details>

<details>
<summary><strong>Prisma Migrations, Database Seeding &amp; Admin Account Creation</strong></summary>

```bash
# Start local PostgreSQL (optional, if using Docker)
docker compose up -d

# Generate Prisma Client & apply migrations
npm run db:generate
npx prisma migrate deploy

# Seed 4 dining zones, 36 tables, 144 seats, and operating hours
npm run db:seed

# Create or update an administrator account (minimum 10-character password)
npm run admin:create -- --email "admin@example.com" --name "Restaurant Director" --password "ReplaceWithStrongPassword!" --role ADMIN
```

</details>

<details>
<summary><strong>Running the Application &amp; Notification Worker</strong></summary>

```bash
# Development server (Turbopack)
npm run dev

# Production build & server
npm run build
npm run start

# Optional standalone outbox worker loop for local SMTP testing
npx tsx --env-file=.env scripts/notification-worker.ts --loop
```

</details>

<details>
<summary><strong>Testing &amp; Verification Commands</strong></summary>

```bash
# Static checks
npm run typecheck
npm run lint

# Unit & PostgreSQL integration suite (49 tests; run against isolated test DB)
npx vitest run --no-file-parallelism

# Browser E2E & WCAG 2.2 AA verification (against running server)
npm run test:e2e
node tests/e2e-admin.mjs
node tests/verify-seo-a11y.mjs
```

</details>

<details>
<summary><strong>Deployment Architecture &amp; Notification Processing</strong></summary>

- **Vercel Hobby Cron (`vercel.json`):** Configured at `"0 6 * * *"` calling `/api/internal/notifications/process` with `Authorization: Bearer $CRON_SECRET`.
- **Immediate Dispatch:** Booking, rescheduling, cancellation, and admin actions call `dispatchOutboxAfterResponse()` via Next.js `after()` to process due emails immediately without blocking HTTP responses.
- **Bundle Hygiene:** `.vercelignore` excludes `docs/`, `backups/`, `blender/`, `tests/artifacts/`, and `*.log` so documentation assets never bloat the serverless deployment.

</details>

---

## Licensing and Asset Credits

All 3D models, PBR textures, and sky HDRIs bundled into `public/the_asthetics.glb` and `public/hdris/` are **CC0 1.0 Public Domain** (Poly Haven & ambientCG) or independently authored procedural Blender geometry, making the deployed WebGL venue compliant for public web delivery.

See **[THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md)** for the full inventory of Poly Haven & ambientCG creators, Google Draco (`Apache-2.0`), `@phosphor-icons/react` (`MIT`), and `Manrope`/`Inter` (`SIL Open Font License 1.1`). All rights to the application codebase remain reserved unless an explicit license is granted by the author.

---

## Known Limitations

- **GPU-Dependent WebGL Performance:** Frame rates depend on client hardware; integrated GPUs run ~`47 FPS` on `High` quality and `76.4 FPS` on `Low` quality, while severely constrained devices fall back gracefully to `/reserve`.
- **Emulated Mobile Benchmarks:** The `27.0 FPS` mobile metric was measured under headless Chromium `390×844` emulation on desktop hardware rather than physical smartphone telemetry.
- **Free-Tier Infrastructure Limits:** Gmail SMTP enforces ~`500` recipients/day (guarded via `EMAIL_DAILY_LIMIT="400"`), and Neon/Vercel free tiers impose connection and serverless execution limits.
- **Vercel Hobby Cron Cadence:** Vercel Hobby limits scheduled cron execution to once per day (`0 6 * * *`), meaning between-cron retry recovery relies on `after()` sweeps or an external scheduler calling `/api/internal/notifications/process`.
- **Browser Test Coverage:** Automated WebGL, Admin, and axe-core checks were executed on headless Chromium (Chrome & Edge); Safari/WebKit and physical iOS/Android devices require manual verification.

---

<div align="center">

<br />

**THE ASTHETICS**

*Architecture meets interaction.*  
*Interaction meets engineering.*

<br />

<a href="https://asthetics-seven.vercel.app/">Explore the Live Pavilion</a> · Created by **Chakshu Arora**

<br />

</div>
