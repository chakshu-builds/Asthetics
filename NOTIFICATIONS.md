# THE ASTHETICS — Transactional Emails & Notification Infrastructure (`NOTIFICATIONS.md`)

## 1. Email Provider Abstraction

Implemented in `src/lib/notifications/provider.ts`:
- **`PreviewEmailProvider`** (`EMAIL_MODE="preview"` or when `RESEND_API_KEY` is unset): Safe development/testing mode that records rendered emails in memory without sending to real guests.
- **`ResendEmailProvider`** (`EMAIL_MODE="resend"` + `RESEND_API_KEY`): Uses the official `resend` SDK and passes `idempotencyKey` to Resend so provider retries never send duplicate emails.
- **Templates** (`src/lib/notifications/templates.ts`): Accessible, responsive HTML + plain-text alternatives in THE ASTHETICS palette (Warm Ivory `#EDE9DF`, Deep Forest `#263B34`, Obsidian `#141817`, Muted Champagne `#B6A183`) for:
  - `RESERVATION_CONFIRMATION`
  - `RESERVATION_CANCELLATION`
  - `RESERVATION_RESCHEDULED`
  - `RESERVATION_REMINDER`
  - `STAFF_NEW_RESERVATION`

---

## 2. Transactional Outbox & Worker Concurrency

- **Migration**: `20261201020000_phase4_notification_outbox` (`notification_outbox` table).
- **Atomic Enqueue**: `createReservation`, `rescheduleReservation`, `cancelReservation`, and `updateReservationStatus` enqueue/cancel outbox events inside the **same PostgreSQL transaction** as the reservation mutation.
- **Email Failure Isolation**: Email delivery happens asynchronously via the outbox worker (`src/lib/notifications/outbox.ts`), so provider failures never roll back a committed reservation.
- **Worker Concurrency**: Claims due rows atomically with `FOR UPDATE SKIP LOCKED`, checks `attempts < maxAttempts` (5), and applies exponential backoff (`min(60 * 2^(attempts-1), 3600)` seconds) with sanitized error logging.
- **Duplicate Prevention**: Unique `idempotencyKey` per `(reservationId, type, scheduleVersion)` prevents duplicate rows.

### Running the Worker
- **Local / One-Shot Drain (Cron)**:
  ```bash
  npm run notifications:worker
  ```
- **Continuous Background Worker (10s polling)**:
  ```bash
  npx tsx scripts/notification-worker.ts --loop
  ```
- **Production Setup**: Run `npm run notifications:worker` on a 1-minute cron / managed scheduler, or run `npx tsx scripts/notification-worker.ts --loop` as a dedicated worker process alongside Next.js.

---

## 3. Secure Management Links & Reminders

- **Management Links** (`src/lib/notifications/links.ts`): Signed dynamically at dispatch time using `jose` (`HS256`, `RESERVATION_LINK_SECRET`), scoped to `bookingReference`:
  `/reservations/manage?ref=AST-XXXXXX&m=<signed-jwt>`
- **Zero Plaintext Token Storage**: Neither raw `cancellationToken` nor `manageToken` is persisted in `notification_outbox`.
- **Scanner-Safe Cancellation**: `GET /reservations/manage` is strictly read-only; cancellation requires an explicit `POST /api/reservations/manage/cancel`.
- **Reminders**: Scheduled at `startsAt - RESERVATION_REMINDER_HOURS_BEFORE` (default `24` hours). Rescheduling cancels the old `PENDING` reminder and schedules a new one; cancelling, completing, or marking no-show cancels any `PENDING` reminder.

---

## 4. Verified Resend Live Delivery & Custom Domain Setup

### Live Verification (Sandbox Sender)
Verified end-to-end against the Resend API (`EMAIL_MODE="resend"`, `EMAIL_FROM="THE ASTHETICS <onboarding@resend.dev>"`) exclusively to the authorized Resend account email (`chakshuarora860@gmail.com`) for booking `AST-CACUYT`:
- `RESERVATION_CONFIRMATION`: `SENT` (`providerMessageId: 01a22f19-b5c9-733c-8eb9-6022327a7d88`)
- `RESERVATION_RESCHEDULED`: `SENT` (`providerMessageId: 01a22f19-bb66-7cfe-9ba7-8e23f2f0ea01`, prior reminder `CANCELLED`)
- `RESERVATION_CANCELLATION`: `SENT` (`providerMessageId: 01a22f19-bd06-7be9-9f76-0485481ca71b`, updated reminder `CANCELLED`)
- `GET /reservations/manage?ref=AST-CACUYT&m=...`: returned HTTP `200` (read-only; did not cancel on `GET`).
- `EMAIL_MODE` was restored to `"preview"` in `.env` after verification.

### Production Custom Domain Setup
`onboarding@resend.dev` can only deliver to the Resend account owner's email. Before sending to external guests in production:
1. Add your domain in the Resend Dashboard (**Domains → Add Domain**).
2. Publish the DNS **SPF** (`TXT`) and **DKIM** (`TXT`/`CNAME`) records provided by Resend at your DNS provider and wait for **Verified** status.
3. Update `.env`:
   - `EMAIL_MODE="resend"`
   - `EMAIL_FROM="THE ASTHETICS <reservations@yourdomain.com>"`
   - `STAFF_NOTIFICATION_EMAIL="concierge@yourdomain.com"`
   - `APP_BASE_URL="https://yourdomain.com"`
