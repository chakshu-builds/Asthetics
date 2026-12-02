# THE ASTHETICS — Interactive 3D Coastal Dining & Reservation Platform

> **Portfolio Demonstration**: This application is deployed as a non-commercial portfolio demonstration. Reservations are simulated against a demo PostgreSQL database (`EMAIL_MODE="preview"`) and do not book a real restaurant.

**THE ASTHETICS** is a full-stack interactive 3D restaurant exploration and table reservation web application built with **Next.js 16 (App Router)**, **React Three Fiber / Three.js**, **Prisma 7**, and **PostgreSQL**. Guests can explore the coastal pavilion in first-person 3D, switch atmospheres (*Golden hour*, *Daylight*, *After dark*), inspect live table sightlines across **36 tables and 144 seat viewpoints**, or book via an accessible **non-WebGL reservation flow (`/reserve`)**.

---

## Features

- **Interactive 3D Architecture (`/`):**
  - Draco-compressed GLB venue (`public/the_asthetics.glb`, `10.4 MB`) with instanced geometry batching, 3 HDRI lighting presets (`/hdris/{sunset,day,night}.hdr`), animated ocean water, and proximity-triggered sliding doors.
  - Guided architectural tour, zone quick-travel (*The Bar*, *Dining Hall*, *Ocean Terrace*, *Sunset Deck*), WASD/arrow walking, touch virtual joystick on mobile, and 144 seated camera viewpoints.
  - Dedicated lightweight mobile rendering profile (`dpr: [0.75, 1]`, disabled MSAA/shadows/point lights/Bloom) plus adaptive quality step-down and automatic `/reserve` fallback notice on severely constrained GPUs.
- **Accessible Non-WebGL Fallback (`/reserve`):**
  - Full keyboard and screen-reader booking and self-service cancellation across all 36 tables without requiring WebGL.
  - Focus-trapped drawers (`useFocusTrap`), `prefers-reduced-motion` support, and WCAG 2.2 AA checked via `@axe-core/playwright`.
- **PostgreSQL Reservation Engine:**
  - Timezone-aware slot generation (`Asia/Kolkata` configurable), live table availability, idempotency keys, signed reservation management links (`/reservations/manage`), and database-level **GiST exclusion constraints** (`reservations_no_overlapping_active_table_excl`) preventing concurrent double-bookings.
- **Administration Workspace (`/admin`):**
  - Role-based access control (`ADMIN` / `STAFF`), server-side JWT revocation (`tokenVersion`), CSRF `Origin`/`Referer` verification, rate limiting, Recharts reservation analytics, live floor-plan occupancy, table/schedule management, and audit logging.
  - Private routes (`/admin`, `/admin/login`, `/reservations/manage`) are marked `noindex` and disallowed in `/robots.txt`.
- **Transactional Email Outbox:**
  - Persistent `NotificationOutbox` queue supporting `EMAIL_MODE="preview"` (safe demo mode) and Resend (`EMAIL_MODE="resend"`).

---

## Technology Stack

- **Frontend & 3D:** Next.js `16.4.6` (React `19.3.1`), TypeScript, Three.js `0.187.0`, `@react-three/fiber`, `@react-three/drei`, `@react-three/postprocessing`, GSAP, Zustand, Phosphor Icons, Recharts.
- **Backend & Database:** Next.js Route Handlers, PostgreSQL 15+ (`btree_gist`), Prisma `7.10.1` (`@prisma/adapter-pg` + `pg`), Zod, `jose`.
- **Testing & Quality:** Vitest (43 integration/unit tests), Playwright + `@axe-core/playwright`, ESLint, `tsc --noEmit`.

---

## Architecture Overview

```text
Browser (Desktop / Mobile / Non-WebGL /reserve)
  ├── Static 3D Assets (/public: the_asthetics.glb, /hdris/*, /draco/*)
  └── Next.js App Router (Vercel Serverless)
        ├── Public SEO: /, /reserve, /sitemap.xml, /robots.txt, /opengraph-image
        ├── Reservation & Admin APIs (/api/availability, /api/reservations, /api/admin/*)
        └── Prisma 7 (@prisma/adapter-pg)
              ├── Pooled Runtime (DATABASE_URL) ──► Neon Free PostgreSQL (PgBouncer)
              └── Direct Migrations (DIRECT_URL) ─► Neon Direct Postgres (btree_gist)
```

---

## Screenshots

Captured from the production build (`tests/artifacts/`):

| Desktop 3D Arrival | Interior Dining Hall |
| --- | --- |
| ![Desktop Arrival](tests/artifacts/desktop_arrival_sunset.png) | ![Dining Hall](tests/artifacts/desktop_hall.png) |

| Accessible Non-WebGL `/reserve` | Admin Dashboard |
| --- | --- |
| ![Accessible Reserve](tests/artifacts/reserve_accessible.png) | ![Admin Overview](tests/artifacts/admin_overview.png) |

---

## Local Setup

1. **Install dependencies:**
   ```bash
   npm install
   ```
2. **Configure environment:**
   Copy `.env.example` to `.env` and fill in `DATABASE_URL`, `DIRECT_URL` (optional locally), `ADMIN_SESSION_SECRET`, and `RESERVATION_LINK_SECRET`. Keep `EMAIL_MODE="preview"`.
3. **Run migrations & seed demo data:**
   ```bash
   npx prisma migrate deploy
   npx prisma db seed
   ```
4. **Create an admin user (never commit credentials):**
   ```bash
   ADMIN_EMAIL="admin@yourdomain.example" ADMIN_PASSWORD="<strong-password>" ADMIN_NAME="Portfolio Admin" npm run admin:create
   ```
5. **Run verification or start locally:**
   ```bash
   npm run build && npm run start
   ```

---

## Portfolio Deployment (Vercel Hobby + Neon Free PostgreSQL)

1. **Neon PostgreSQL (Free Tier):**
   - Create a Neon project and copy both the **pooled** connection string (`-pooler` -> `DATABASE_URL`) and the **direct** connection string (`DIRECT_URL`).
   - Run `npx prisma migrate deploy` and `npx prisma db seed` against your Neon database (via `DIRECT_URL`).
   - Bootstrap your admin account with `npm run admin:create` using a strong unique password.
2. **Vercel Hobby:**
   - Import the GitHub repository into Vercel (`Root Directory`: project folder containing `package.json`).
   - `.vercelignore` excludes `public/the_asthetics_original.glb` (`25.8 MB` local rollback asset) and `tests/artifacts/` from the deployment bundle while preserving them locally.
   - Set environment variables in Vercel: `DATABASE_URL`, `DIRECT_URL`, `NEXT_PUBLIC_SITE_URL`, `APP_BASE_URL`, `ADMIN_SESSION_SECRET` (32+ chars), `RESERVATION_LINK_SECRET` (32+ chars), `EMAIL_MODE="preview"`, `TRUST_PROXY="true"`, and `RESTAURANT_TIMEZONE="Asia/Kolkata"`.
   - Deploy (`postinstall` runs `prisma generate` automatically before `next build`).

---

## Third-Party Asset & Dependency Licensing

- **3D Venue Model (`public/the_asthetics.glb`) & Seat/Tour Datasets:** Project-authored / bespoke demonstration assets.
- **Draco Decoder (`public/draco/*`):** Apache-2.0 (`google/draco`).
- **HDRIs (`public/hdris/{day,night,sunset}.hdr`):** Standard equirectangular environment maps used for non-commercial portfolio lighting; verify provenance/CC0 licensing before any commercial redistribution.
- **npm Dependencies:** MIT / Apache-2.0 (`next`, `react`, `three`, `@react-three/*`, `@phosphor-icons/react`, `recharts`, `prisma`, `jose`, `zod`, `pg`). `gsap` is used under the standard Webflow/GSAP license (note: commercial resale/multi-user SaaS products should review GSAP's licensing terms).

---

## Known Limitations

- **Portfolio Demo Mode:** `EMAIL_MODE="preview"` records notifications in `NotificationOutbox` without sending live emails; a background worker (`npm run notifications:worker`) is not bundled on Vercel Hobby serverless.
- **Neon Free Auto-Suspend:** Neon Free computes auto-suspend after 5 minutes of inactivity, adding a ~0.5–2 s cold wakeup on the first database query.
- **WebGL & GPU Performance:** The retained Blender model has ~7.98M triangles; integrated GPUs run around `22–26 FPS` with a ~`6.5 s` first-frame ANGLE D3D11 shader compile/upload task, and mobile metrics (`12.1 FPS`) were measured in headless Chrome mobile emulation rather than physical mobile hardware.
- **Cross-Browser Coverage:** Automated Playwright + `axe-core` tests ran on Chrome and Microsoft Edge on Windows; Firefox and Safari/WebKit were not available on the test host.
