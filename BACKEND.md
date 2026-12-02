# THE ASTHETICS — Backend & Reservation Engine Documentation

This document describes the PostgreSQL, Prisma ORM, Next.js Route Handler, Zod validation, and Phase 2 Live Availability & Reservation Engine for **THE ASTHETICS**.

---

## 1. Environment & Setup

### Prerequisites
- Node.js 20+ (tested on Node v24.22.0)
- PostgreSQL 15+ with `btree_gist` extension support (running locally via WSL2 Ubuntu PostgreSQL 18 on `127.0.0.1:5432`, or Docker Compose)

### Environment Variables
Copy `.env.example` to `.env` and configure:

```env
DATABASE_URL="postgresql://asthetics:asthetics@127.0.0.1:5432/asthetics_db"

# Restaurant scheduling & timezone configuration
RESTAURANT_TIMEZONE="Asia/Kolkata"
RESERVATION_DURATION_MINUTES="120"
RESERVATION_SLOT_INTERVAL_MINUTES="30"
RESERVATION_MIN_LEAD_MINUTES="15"
RESERVATION_MAX_ADVANCE_DAYS="60"
```

All reservation timestamps are converted from `RESTAURANT_TIMEZONE` to **UTC** (`Intl.DateTimeFormat` iterative offset conversion) and persisted in UTC in PostgreSQL.

### Migrations & Seed
```bash
npm install
npx prisma generate
npx prisma migrate deploy
npx prisma db seed
```

`prisma/seed.ts` reads `public/seat_coordinates.json` directly and idempotently upserts:
- **4** `DiningZone` records (`Window`, `Dining`, `Terrace`, `Sunset`)
- **36** `Table` records (`T01`–`T36`, capacity `4` each)
- **144** `Seat` records (`T01-S01`–`T36-S04`, raw Blender Z-up `position` and `lookAt` coordinates)
- **7** `OperatingHours` records (Tue–Sun `18:00–23:00`, Monday closed)

---

## 2. Database Schema & Migrations

### Applied Migrations
1. `20261130224448_init` — Initial normalized tables (`dining_zones`, `tables`, `seats`, `operating_hours`, `table_availability_rules`, `customers`, `reservations`).
2. `20261201000000_phase2_reservation_engine` — Adds `bookingReference`, `cancellationTokenHash`, `idempotencyKey`, `seatCodePreference`, `cancelledAt`, enables `btree_gist`, adds `CHECK ("endsAt" > "startsAt")`, and enforces PostgreSQL GiST double-booking prevention.
3. `20261201010000_phase3_admin_management` — Adds `ReservationSource` (`ONLINE`, `PHONE`, `WALK_IN`), `AdminRole` (`ADMIN`, `STAFF`), `SEATED`/`COMPLETED`/`NO_SHOW` statuses, `admin_users`, `restaurant_settings`, `special_holidays`, and `audit_logs`.
4. `20261201010001_phase3_gist_seated_constraint` — Updates the partial GiST exclusion constraint to `WHERE ("status" IN ('PENDING', 'CONFIRMED', 'SEATED'))` so seated tables remain protected while `COMPLETED`, `NO_SHOW`, and `CANCELLED` release the table.
5. `20261201020000_phase4_notification_outbox` — Adds `NotificationType`, `NotificationStatus`, and `notification_outbox` for atomic transactional emails and scheduled reminders (see `NOTIFICATIONS.md`).

```sql
ALTER TABLE "reservations"
ADD CONSTRAINT "reservations_no_overlapping_active_table_excl"
EXCLUDE USING gist (
  "tableId" WITH =,
  tsrange("startsAt", "endsAt", '[)') WITH &&
)
WHERE ("status" IN ('PENDING', 'CONFIRMED'));
```

- Half-open intervals `[startsAt, endsAt)` allow adjacent non-overlapping reservations (e.g. `18:00–20:00` and `20:00–22:00`).
- Overlapping active bookings for the same `tableId` raise PostgreSQL `23P01` (`exclusion_violation`), which the reservation service maps cleanly to HTTP `409 Conflict`.
- Cancelling a reservation sets `status = 'CANCELLED'` and `cancelledAt`, immediately releasing the table in the partial GiST index.

---

## 3. API Endpoints

All routes live under `src/app/api/`, set `export const dynamic = "force-dynamic"`, validate inputs with Zod, apply in-memory IP rate limiting (`429` with `Retry-After`), and return structured JSON errors (`{ error, code, details? }`).

### Phase 1 Read-Only Metadata APIs
| Method & Path | Query / Params | Response |
| :--- | :--- | :--- |
| `GET /api/health` | — | Database connectivity check + `{ zones, tables, seats }` counts |
| `GET /api/zones` | — | Ordered list of 4 dining zones with `tableCount` |
| `GET /api/tables` | `?zone=...&active=...` | Filtered list of tables with zone metadata and `seatCount` |
| `GET /api/tables/[id]` | `id` (`1`–`36`) | Single table with all 4 seats |
| `GET /api/seats` | `?tableId=1..36` | All 144 seats or 4 seats for the specified table |

### Phase 2 Live Availability & Reservation APIs
| Method & Path | Input | Behavior & Security |
| :--- | :--- | :--- |
| `GET /api/availability` | `?date=YYYY-MM-DD&time=HH:mm&guests=1..4&zone=...` | Evaluates operating hours, `TableAvailabilityRule`, `isActive`, `capacity`, and overlapping active reservations. Returns `{ restaurantOpen, reason, operatingHours, slot, guests, summary, tables }`. **Never exposes customer PII or reservation records.** |
| `POST /api/reservations` | JSON body (`tableId`, optional `seatCode`, `date`, `time`, `guests`, `firstName`, `lastName`, `email`, optional `phone`, optional `specialRequests`, optional `idempotencyKey` or `Idempotency-Key` header) | Transactional reservation creation guarded by PostgreSQL GiST exclusion constraint. Returns `201` with `bookingReference` (`AST-XXXXXX`) and one-time `cancellationToken` (or `200` with `idempotentReplay: true` and no token on idempotent replay). |
| `POST /api/reservations/lookup` | JSON body (`bookingReference`, `cancellationToken`) | Constant-time SHA-256 verification (`timingSafeEqual`). Uses `POST` so tokens never appear in URL query logs. Returns `403` on mismatch to prevent enumeration. |
| `POST /api/reservations/cancel` | JSON body (`bookingReference`, `cancellationToken`) | Constant-time token verification; marks reservation `CANCELLED` and releases the table for future bookings. |

---

## 4. Verification & Test Results

- `npx tsc --noEmit`: Passed (0 errors)
- `npm run lint`: Passed (0 errors/warnings)
- `npm test` (`vitest run`): **26/26 tests passed** across 4 suites:
  - `src/lib/db.test.ts` (7 tests) — PostgreSQL connectivity, seeded counts, Zod schemas
  - `src/app/api/__tests__/api.test.ts` (5 tests) — Phase 1 metadata routes
  - `src/lib/reservations/reservation.test.ts` (8 tests) — Timezone UTC conversion, reservation creation + token hashing, 5-way concurrent double-booking prevention (PostgreSQL `23P01` GiST constraint, exactly 1 succeeds), overlapping vs adjacent intervals, operating-hour/closed-day/past/capacity validation, `TableAvailabilityRule` blocking, lookup/unauthorized rejection/cancellation/table release, and idempotent `POST /api/reservations`
  - `src/lib/navigation.test.ts` (6 tests) — 3D navigation engine across all 144 seats
- `npm run build`: Verified after final edits (see latest run).

---

## 5. Remaining Limitations

- **Payments & Admin Dashboard**: Intentionally out of scope for Phase 2.
- **Rate Limiter**: Currently in-memory per Node process (`src/lib/security/rateLimit.ts`); multi-instance production deployments should swap in a Redis-backed rate limiter.
- **Notifications**: No email/SMS delivery yet; the booking confirmation UI displays `bookingReference` and the one-time `cancellationToken` directly to the guest.
