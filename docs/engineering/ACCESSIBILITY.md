# THE ASTHETICS — Accessibility (WCAG 2.2 AA) & Cross-Browser Readiness

This document summarizes the accessibility, non-WebGL fallback, and cross-browser verification for **THE ASTHETICS** (`the_asthetics_v6`).

## 1. WCAG 2.2 AA Enhancements

- **Keyboard Navigation, Focus Trapping & Restoration (`src/lib/useFocusTrap.ts`)**:
  - Traps `Tab` / `Shift+Tab` focus inside open modal drawers (`FloorPlanDrawer`, `ReservationDrawer`, `HelpPanel`).
  - Handles `Escape` to close the active drawer and restores focus to the triggering element (e.g., `#mapToggle`).
  - Uses visible `:focus-visible` outlines (`src/app/globals.css`).
- **Accessible Labels & Landmarks**:
  - `src/components/scene/RestaurantCanvas.tsx`: adds `role="region"` on `.canvas-stage` and a `/reserve` fallback link inside `WebGLErrorBoundary`.
  - `src/components/ui/AstheticsExperience.tsx`: adds `.skip-to-reserve` skip link to `/reserve`.
  - `src/components/ui/AtmosphereSelector.tsx`, `src/components/ui/QualityControl.tsx`, and `src/components/ui/BrandMark.tsx`: align `aria-label` attributes with visible control text.
- **Colour Contrast**:
  - `src/app/globals.css`: adjusted `--mist` to `#9BA99F`.
  - `src/app/admin/admin.css` & `src/components/admin/AdminShell.tsx`: darkened `--ad-muted` and `Open seating` label text to `#4A534D`.
- **Main-Thread Responsiveness (`src/components/scene/SceneContent.tsx`)**:
  - Yields to the main thread (`yieldToMain()`) between geometry batching, navigation initialization, and deferred `gl.compile()` to keep UI controls responsive during 3D startup.

## 2. Non-WebGL Reservation Experience (`/reserve`)

- **Routes & Components**: `src/app/reserve/page.tsx` and `src/components/ui/AccessibleReserveClient.tsx`.
- Provides full keyboard and screen-reader accessible date, time, party-size, and table selection (without relying on WebGL or colour alone), live availability checks, booking confirmation with booking reference and cancellation token, and self-service cancellation.

## 3. Cross-Browser & Automated Verification Results

Executed against the production server (`npx next start -p 3000`):

- **TypeScript, Lint, Unit & Build**:
  - `tsc --noEmit`: passed (exit code `0`).
  - `npm run lint`: passed (exit code `0`).
  - `vitest run --no-file-parallelism`: 7 test files, **43 tests passed**.
  - `npm run build`: succeeded.
- **`node tests/verify-seo-a11y.mjs`** (`@axe-core/playwright` with tags `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa`):
  - **Chrome** (`1440×900`): `0` violations on `/`, `/reserve`, `/admin/login`, `/admin`. Focus trap & `Escape` restoration verified on `#map` / `#mapToggle`. Non-WebGL `/reserve` booking & cancellation verified.
  - **Microsoft Edge** (`1440×900`): `0` violations on `/`, `/reserve`, `/admin/login`, `/admin`. Focus trap & `Escape` restoration verified on `#map` / `#mapToggle`. Non-WebGL `/reserve` booking & cancellation verified.
- **`node tests/e2e-admin.mjs`**: `{"ok":true,"adminAuthE2E":"passed"}`.
- **`npm run test:e2e`** (`tests/e2e-webgl.mjs`): passed on desktop (`1440×900`) and mobile (`390×844`) viewports with `0` console/page errors and `0` failed requests (`36` map tables, `4` seats on Table 05, `24.5` FPS dining hall high, `16.3` FPS dining hall low).
