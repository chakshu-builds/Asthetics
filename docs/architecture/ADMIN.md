# THE ASTHETICS — Administrator & Operations Guide (`ADMIN.md`)

## 1. Initial Administrator Setup

No administrator credentials are hardcoded in the repository and public administrator registration is disabled.

### Bootstrap via CLI
Set `DATABASE_URL` and `ADMIN_SESSION_SECRET` (32+ random characters) in `.env`, then run:

```bash
npm run admin:create -- \
  --email "director@theasthetics.example" \
  --name "Restaurant Director" \
  --password "your-strong-unique-password" \
  --role ADMIN
```

You may also create `STAFF` accounts using `--role STAFF`, or pass credentials via `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME`, and `ADMIN_ROLE` environment variables.

---

## 2. Authentication, Session & Security

- **Password Hashing**: Node `crypto.scryptSync` with 16-byte random salt (`N=16384, r=8, p=1`) and `crypto.timingSafeEqual` verification.
- **Session Cookies**: `HS256` JWT signed via `jose` (`ADMIN_SESSION_SECRET`), stored in `HttpOnly`, `SameSite=Lax`, `Secure` (in production) cookie (`asthetics_admin_session`, 12h TTL).
- **Server-Side Verification**: Every `/admin` page and `/api/admin/*` route validates the JWT AND verifies `adminUser.isActive` and `role` in PostgreSQL.
- **CSRF Protection**: `SameSite=Lax` cookies + `Origin`/`Host` verification on mutating `/api/admin/*` routes.
- **Login Rate Limiting**: 5 attempts per 15 minutes per `(IP + email)`.

---

## 3. Role-Based Access Control (RBAC)

| Capability | `ADMIN` | `STAFF` |
| :--- | :---: | :---: |
| Overview KPIs, trends & zone occupancy | Yes | Yes |
| View, search & filter reservations | Yes | Yes |
| Create manual bookings (`PHONE` / `WALK_IN`) | Yes | Yes |
| Seat (`SEATED`), Complete, No-show, Cancel, Reschedule | Yes | Yes |
| View 36-table floor plan & block/unblock table days | Yes | Yes |
| Activate / deactivate tables (`setActive`) | Yes | **No (`403`)** |
| Read restaurant config, operating hours & holidays | Yes | Yes |
| Modify restaurant config, operating hours & holidays | Yes | **No (`403`)** |
| Customer directory & booking history | Yes | Yes |
| View administrative audit logs | Yes | **No (`403`)** |

---

## 4. Admin API Endpoints

| Method & Path | Role | Purpose |
| :--- | :--- | :--- |
| `POST /api/admin/auth/login` | Public (rate-limited) | Authenticate & set HTTP-only session cookie |
| `POST /api/admin/auth/logout` | Any | Clear session cookie & record logout audit event |
| `GET /api/admin/auth/me` | `ADMIN` \| `STAFF` | Return current authenticated user |
| `GET /api/admin/stats` | `ADMIN` \| `STAFF` | Live DB metrics, 7-day trends, zone occupancy |
| `GET /api/admin/reservations` | `ADMIN` \| `STAFF` | Paginated search & filter (`date`, `zone`, `tableId`, `status`, `source`) |
| `POST /api/admin/reservations` | `ADMIN` \| `STAFF` | Create manual reservation (`PHONE`, `WALK_IN`, `ONLINE`) |
| `GET /api/admin/reservations/[id]` | `ADMIN` \| `STAFF` | Detailed reservation view |
| `PATCH /api/admin/reservations/[id]` | `ADMIN` \| `STAFF` | Atomic reschedule/table reassignment or status transition |
| `DELETE /api/admin/reservations/[id]` | `ADMIN` \| `STAFF` | Cancel reservation with optional reason |
| `GET /api/admin/tables` | `ADMIN` \| `STAFF` | All 36 tables with live status & active reservation |
| `PATCH /api/admin/tables/[id]` | `STAFF` (block) / `ADMIN` (`setActive`) | Conflict-guarded table block/unblock or activation |
| `GET /api/admin/config` | `ADMIN` \| `STAFF` | Live settings, weekly operating hours, special holidays |
| `PATCH /api/admin/config` | `ADMIN` | Update scheduling settings, hours, and special holidays |
| `GET /api/admin/customers` | `ADMIN` \| `STAFF` | Paginated customer lookup & recent booking history |
| `GET /api/admin/audit-logs` | `ADMIN` | Paginated audit trail (sensitive fields redacted) |
| `GET /api/admin/notifications` | `ADMIN` \| `STAFF` | Paginated `NotificationOutbox` status & delivery summary |
| `POST /api/admin/notifications` | `ADMIN` | Drain due outbox (`process`) or retry failed notification (`retry`) |

---

## 5. Production Limitations

- **In-memory rate limiting** (`src/lib/security/rateLimit.ts`) resets on process restart and is per-instance; multi-node production deployments should use Redis.
- **No external email/SMS delivery or payment processing** is enabled in Phase 3.
