# THE ASTHETICS — Technical SEO Implementation

This document summarizes the technical SEO implementation for **THE ASTHETICS** (`the_asthetics_v6`), verified against the production Next.js 16.4.6 build and `tests/verify-seo-a11y.mjs`.

## 1. Metadata, Canonical URLs & Social Assets

- **Root Metadata (`src/app/layout.tsx`)**:
  - Configures `metadataBase`, `title.template` (`%s | THE ASTHETICS`), `alternates.canonical`, `openGraph`, `twitter`, `robots`, and `icons`.
  - Branded SVG favicon at `src/app/icon.svg` (`/icon.svg`).
- **Dynamic Open Graph Image (`src/app/opengraph-image.tsx`)**:
  - Generates a `1200×630` PNG social sharing image via `ImageResponse` at `/opengraph-image`.

## 2. Crawl Control & Private Routes

- **`src/app/robots.ts` (`/robots.txt`)**:
  - Allows crawling of `/` and `/reserve`.
  - Disallows `/admin`, `/reservations/manage`, and `/api/`.
- **`src/app/sitemap.ts` (`/sitemap.xml`)**:
  - Publishes `/` and `/reserve`.
- **No-Index Directives**:
  - `src/app/admin/page.tsx`, `src/app/admin/login/page.tsx`, and `src/app/reservations/manage/page.tsx` export `robots: { index: false, follow: false }` so private operational and booking-management routes are excluded from search indexing.

## 3. Server-Rendered Semantic Content & Structured Data

- **`src/app/page.tsx`**:
  - Renders a `Restaurant` JSON-LD `<script type="application/ld+json">` block using live `db.operatingHours` from PostgreSQL without inventing external addresses, reviews, or pricing.
  - Provides a server-rendered `.sr-only-seo` semantic summary of the restaurant, zones, seating capacity (36 tables / 144 seat viewpoints), and a direct link to the non-WebGL `/reserve` route so search engines can index the experience without executing WebGL.

## 4. Verification

All SEO checks passed against the production build (`npm run build` + `npx next start -p 3000`) via `node tests/verify-seo-a11y.mjs`:
- `/robots.txt` (`200`): disallows `/admin` and `/reservations/manage`.
- `/sitemap.xml` (`200`): includes `/reserve`.
- `/opengraph-image` (`200`, `image/png`).
- `/` (`200`): includes `application/ld+json`, `og:title`, and `rel="canonical"`.
- `/admin/login` and `/reservations/manage`: include `noindex`.
