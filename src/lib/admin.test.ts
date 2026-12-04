import { describe, it, expect, beforeAll, beforeEach, afterAll } from "vitest";
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import { ADMIN_SESSION_COOKIE } from "@/lib/auth/session";
import { formatZonedDate, getZonedDayOfWeek } from "@/lib/config/restaurant";
import { resetRateLimitsForTests } from "@/lib/security/rateLimit";

import { POST as loginRoute } from "@/app/api/admin/auth/login/route";
import { POST as logoutRoute } from "@/app/api/admin/auth/logout/route";
import { GET as meRoute } from "@/app/api/admin/auth/me/route";
import { GET as statsRoute } from "@/app/api/admin/stats/route";
import {
  GET as adminReservationsGet,
  POST as adminReservationsPost,
} from "@/app/api/admin/reservations/route";
import { PATCH as adminReservationPatch } from "@/app/api/admin/reservations/[id]/route";
import { PATCH as adminTablePatch } from "@/app/api/admin/tables/[id]/route";
import {
  GET as adminConfigGet,
  PATCH as adminConfigPatch,
} from "@/app/api/admin/config/route";
import { GET as adminCustomersGet } from "@/app/api/admin/customers/route";
import { GET as adminAuditGet } from "@/app/api/admin/audit-logs/route";
import { GET as publicAvailabilityGet } from "@/app/api/availability/route";
import { POST as publicReservationPost } from "@/app/api/reservations/route";

const TEST_DOMAIN = "@test-phase3.asthetics.local";
const ADMIN_EMAIL = `director${TEST_DOMAIN}`;
const STAFF_EMAIL = `host${TEST_DOMAIN}`;
const TEST_PASS = "Asthetics#Phase3Test!2026";

function nextFutureDate(targetDayOfWeek: number): string {
  const d = new Date(Date.now() + 5 * 86_400_000);
  for (let i = 0; i < 14; i++) {
    const candidate = formatZonedDate(d, "Asia/Kolkata");
    if (getZonedDayOfWeek(candidate, "Asia/Kolkata") === targetDayOfWeek) {
      return candidate;
    }
    d.setTime(d.getTime() + 86_400_000);
  }
  throw new Error("Could not find future date");
}

function makeAuthedReq(
  url: string,
  cookieValue: string,
  init?: { method?: string; body?: unknown; headers?: Record<string, string> }
): NextRequest {
  return new NextRequest(url, {
    method: init?.method ?? "GET",
    headers: {
      ...(init?.body ? { "content-type": "application/json" } : {}),
      cookie: `${ADMIN_SESSION_COOKIE}=${cookieValue}`,
      ...(init?.headers ?? {}),
    },
    ...(init?.body ? { body: JSON.stringify(init.body) } : {}),
  });
}

async function cleanupPhase3Data() {
  const custs = await db.customer.findMany({
    where: { email: { endsWith: TEST_DOMAIN } },
    select: { id: true },
  });
  const custIds = custs.map((c) => c.id);
  if (custIds.length > 0) {
    await db.reservation.deleteMany({ where: { customerId: { in: custIds } } });
    await db.customer.deleteMany({ where: { id: { in: custIds } } });
  }
  await db.tableAvailabilityRule.deleteMany({ where: { notes: "PHASE3_TEST_BLOCK" } });
  await db.specialHoliday.deleteMany({ where: { name: "PHASE3_TEST_HOLIDAY" } });
  await db.auditLog.deleteMany({ where: { actorEmail: { endsWith: TEST_DOMAIN } } });
  await db.table.updateMany({ where: { id: { in: [15, 16] } }, data: { isActive: true } });
  await db.restaurantSettings.upsert({
    where: { id: 1 },
    create: {
      id: 1,
      timezone: "Asia/Kolkata",
      durationMinutes: 120,
      slotIntervalMinutes: 30,
      minLeadMinutes: 15,
      maxAdvanceDays: 60,
    },
    update: {
      timezone: "Asia/Kolkata",
      durationMinutes: 120,
      slotIntervalMinutes: 30,
      minLeadMinutes: 15,
      maxAdvanceDays: 60,
    },
  });
}

describe("Phase 3: Admin Auth, RBAC, Management, Config & Audit", () => {
  const wednesdayDate = nextFutureDate(3); // Wednesday
  const thursdayDate = nextFutureDate(4); // Thursday
  let adminCookie = "";
  let staffCookie = "";

  beforeAll(async () => {
    await cleanupPhase3Data();
    const passwordHash = hashPassword(TEST_PASS);
    await db.adminUser.upsert({
      where: { email: ADMIN_EMAIL },
      create: { email: ADMIN_EMAIL, name: "Director", passwordHash, role: "ADMIN", isActive: true },
      update: { passwordHash, role: "ADMIN", isActive: true },
    });
    await db.adminUser.upsert({
      where: { email: STAFF_EMAIL },
      create: { email: STAFF_EMAIL, name: "Host", passwordHash, role: "STAFF", isActive: true },
      update: { passwordHash, role: "STAFF", isActive: true },
    });
  });

  beforeEach(async () => {
    resetRateLimitsForTests();
    await db.rateLimitBucket.deleteMany({
      where: { key: { startsWith: "admin_login:" } },
    });
    await cleanupPhase3Data();

    const adminLoginRes = await loginRoute(
      new NextRequest("http://localhost:3000/api/admin/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: ADMIN_EMAIL, password: TEST_PASS }),
      })
    );
    expect(adminLoginRes.status).toBe(200);
    adminCookie = adminLoginRes.cookies.get(ADMIN_SESSION_COOKIE)!.value;

    const staffLoginRes = await loginRoute(
      new NextRequest("http://localhost:3000/api/admin/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: STAFF_EMAIL, password: TEST_PASS }),
      })
    );
    expect(staffLoginRes.status).toBe(200);
    staffCookie = staffLoginRes.cookies.get(ADMIN_SESSION_COOKIE)!.value;
  });

  afterAll(async () => {
    await cleanupPhase3Data();
    await db.adminUser.deleteMany({ where: { email: { endsWith: TEST_DOMAIN } } });
    await db.$disconnect();
  });

  it("rejects unauthenticated requests and supports login, me, and logout", async () => {
    // Unauthenticated access returns 401
    const unauthStats = await statsRoute(new NextRequest("http://localhost:3000/api/admin/stats"));
    expect(unauthStats.status).toBe(401);

    const unauthRes = await adminReservationsGet(
      new NextRequest("http://localhost:3000/api/admin/reservations")
    );
    expect(unauthRes.status).toBe(401);

    const unauthCust = await adminCustomersGet(
      new NextRequest("http://localhost:3000/api/admin/customers")
    );
    expect(unauthCust.status).toBe(401);

    // Valid session works
    const meRes = await meRoute(makeAuthedReq("http://localhost:3000/api/admin/auth/me", adminCookie));
    expect(meRes.status).toBe(200);
    const meBody = await meRes.json();
    expect(meBody.data.user.role).toBe("ADMIN");

    // Wrong password returns 401
    const badLogin = await loginRoute(
      new NextRequest("http://localhost:3000/api/admin/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: ADMIN_EMAIL, password: "wrong-password" }),
      })
    );
    expect(badLogin.status).toBe(401);

    // Logout clears cookie
    const outRes = await logoutRoute(
      makeAuthedReq("http://localhost:3000/api/admin/auth/logout", adminCookie, { method: "POST" })
    );
    expect(outRes.status).toBe(200);
    expect(outRes.cookies.get(ADMIN_SESSION_COOKIE)?.value).toBe("");
  });

  it("enforces role-based permissions (STAFF vs ADMIN)", async () => {
    // STAFF can read config and reservations
    const staffConfigGet = await adminConfigGet(
      makeAuthedReq("http://localhost:3000/api/admin/config", staffCookie)
    );
    expect(staffConfigGet.status).toBe(200);

    // STAFF CANNOT mutate global config, read audit logs, or deactivate tables
    const staffConfigPatch = await adminConfigPatch(
      makeAuthedReq("http://localhost:3000/api/admin/config", staffCookie, {
        method: "PATCH",
        body: { settings: { durationMinutes: 90 } },
      })
    );
    expect(staffConfigPatch.status).toBe(403);

    const staffAudit = await adminAuditGet(
      makeAuthedReq("http://localhost:3000/api/admin/audit-logs", staffCookie)
    );
    expect(staffAudit.status).toBe(403);

    const staffDeactivate = await adminTablePatch(
      makeAuthedReq("http://localhost:3000/api/admin/tables/15", staffCookie, {
        method: "PATCH",
        body: { action: "setActive", isActive: false },
      }),
      { params: Promise.resolve({ id: "15" }) }
    );
    expect(staffDeactivate.status).toBe(403);
  });

  it("supports manual admin booking, SEATED occupancy, atomic rescheduling, and cancellation", async () => {
    // 1. Create two manual bookings on Table 15 (19:00) and Table 16 (19:00)
    const r1Res = await adminReservationsPost(
      makeAuthedReq("http://localhost:3000/api/admin/reservations", staffCookie, {
        method: "POST",
        body: {
          tableId: 15,
          date: wednesdayDate,
          time: "19:00",
          guests: 2,
          source: "PHONE",
          firstName: "Nikhil",
          lastName: "Verma",
          email: `nikhil${TEST_DOMAIN}`,
        },
      })
    );
    expect(r1Res.status).toBe(201);
    const r1 = (await r1Res.json()).data;

    const r2Res = await adminReservationsPost(
      makeAuthedReq("http://localhost:3000/api/admin/reservations", staffCookie, {
        method: "POST",
        body: {
          tableId: 16,
          date: wednesdayDate,
          time: "19:00",
          guests: 2,
          source: "WALK_IN",
          firstName: "Priya",
          lastName: "Nair",
          email: `priya${TEST_DOMAIN}`,
        },
      })
    );
    expect(r2Res.status).toBe(201);
    const r2 = (await r2Res.json()).data;

    // 2. Mark r2 as SEATED -> must STILL block overlapping bookings via GiST constraint
    const seatRes = await adminReservationPatch(
      makeAuthedReq(`http://localhost:3000/api/admin/reservations/${r2.id}`, staffCookie, {
        method: "PATCH",
        body: { action: "status", status: "SEATED" },
      }),
      { params: Promise.resolve({ id: r2.id }) }
    );
    expect(seatRes.status).toBe(200);
    expect((await seatRes.json()).data.status).toBe("SEATED");

    // 3. Atomic reschedule of r1 into occupied Table 16 @ 19:00 MUST FAIL (409) and preserve r1 on Table 15!
    const failResched = await adminReservationPatch(
      makeAuthedReq(`http://localhost:3000/api/admin/reservations/${r1.id}`, staffCookie, {
        method: "PATCH",
        body: {
          action: "reschedule",
          tableId: 16,
          date: wednesdayDate,
          time: "19:00",
          guests: 2,
        },
      }),
      { params: Promise.resolve({ id: r1.id }) }
    );
    expect(failResched.status).toBe(409);

    const r1AfterFail = await db.reservation.findUnique({ where: { id: r1.id } });
    expect(r1AfterFail?.tableId).toBe(15);

    // 4. Reschedule r1 to Table 15 @ 21:00 succeeds
    const okResched = await adminReservationPatch(
      makeAuthedReq(`http://localhost:3000/api/admin/reservations/${r1.id}`, staffCookie, {
        method: "PATCH",
        body: {
          action: "reschedule",
          tableId: 15,
          date: wednesdayDate,
          time: "21:00",
          guests: 4,
        },
      }),
      { params: Promise.resolve({ id: r1.id }) }
    );
    expect(okResched.status).toBe(200);
    expect((await okResched.json()).data.guests).toBe(4);

    // 5. Verify dashboard stats reflect real DB counts
    const statsRes = await statsRoute(
      makeAuthedReq(
        `http://localhost:3000/api/admin/stats?date=${wednesdayDate}&time=19:00`,
        adminCookie
      )
    );
    expect(statsRes.status).toBe(200);
    const statsBody = (await statsRes.json()).data;
    expect(statsBody.todayReservations).toBe(2);
    expect(statsBody.expectedGuests).toBe(6);
    expect(statsBody.slotSummary.reserved).toBe(1); // Table 16 at 19:00

    // 6. Cancel r2 with reason -> releases Table 16
    const cancelRes = await adminReservationPatch(
      makeAuthedReq(`http://localhost:3000/api/admin/reservations/${r2.id}`, staffCookie, {
        method: "PATCH",
        body: {
          action: "status",
          status: "CANCELLED",
          cancellationReason: "Guest called to cancel",
        },
      }),
      { params: Promise.resolve({ id: r2.id }) }
    );
    expect(cancelRes.status).toBe(200);

    const availAfter = await publicAvailabilityGet(
      new NextRequest(
        `http://localhost:3000/api/availability?date=${wednesdayDate}&time=19:00&guests=2`
      )
    );
    const availData = (await availAfter.json()).data;
    expect(availData.tables.find((t: { tableId: number }) => t.tableId === 16)?.status).toBe(
      "available"
    );
  });

  it("prevents blocking or deactivating a table with active reservations, and applies live config + holiday rules", async () => {
    // Create active reservation on Table 15
    const createdRes = await adminReservationsPost(
      makeAuthedReq("http://localhost:3000/api/admin/reservations", adminCookie, {
        method: "POST",
        body: {
          tableId: 15,
          date: wednesdayDate,
          time: "19:00",
          guests: 2,
          source: "PHONE",
          firstName: "Conflict",
          lastName: "Guard",
          email: `guard${TEST_DOMAIN}`,
        },
      })
    );
    expect(createdRes.status).toBe(201);

    // Deactivating Table 15 must return 409 conflict
    const deactRes = await adminTablePatch(
      makeAuthedReq("http://localhost:3000/api/admin/tables/15", adminCookie, {
        method: "PATCH",
        body: { action: "setActive", isActive: false },
      }),
      { params: Promise.resolve({ id: "15" }) }
    );
    expect(deactRes.status).toBe(409);

    // Blocking Table 15 on Wednesday (day 3) must return 409 conflict
    const blockConflict = await adminTablePatch(
      makeAuthedReq("http://localhost:3000/api/admin/tables/15", adminCookie, {
        method: "PATCH",
        body: { action: "blockDay", dayOfWeek: 3, notes: "PHASE3_TEST_BLOCK" },
      }),
      { params: Promise.resolve({ id: "15" }) }
    );
    expect(blockConflict.status).toBe(409);

    // Blocking Table 16 (no active bookings) succeeds
    const blockOk = await adminTablePatch(
      makeAuthedReq("http://localhost:3000/api/admin/tables/16", adminCookie, {
        method: "PATCH",
        body: { action: "blockDay", dayOfWeek: 3, notes: "PHASE3_TEST_BLOCK" },
      }),
      { params: Promise.resolve({ id: "16" }) }
    );
    expect(blockOk.status).toBe(200);

    // Admin adds SpecialHoliday for thursdayDate -> public availability must immediately report closed
    const holRes = await adminConfigPatch(
      makeAuthedReq("http://localhost:3000/api/admin/config", adminCookie, {
        method: "PATCH",
        body: {
          upsertHoliday: {
            date: thursdayDate,
            name: "PHASE3_TEST_HOLIDAY",
            isClosed: true,
          },
        },
      })
    );
    expect(holRes.status).toBe(200);

    const holAvail = await publicAvailabilityGet(
      new NextRequest(
        `http://localhost:3000/api/availability?date=${thursdayDate}&time=19:00&guests=2`
      )
    );
    const holData = (await holAvail.json()).data;
    expect(holData.restaurantOpen).toBe(false);
    expect(holData.reason).toContain("PHASE3_TEST_HOLIDAY");
  });

  it("records audit logs without secrets and rejects idempotency-key misuse on public booking", async () => {
    const idemKey = `idem-sec-${Date.now()}`;
    const res1 = await publicReservationPost(
      new NextRequest("http://localhost:3000/api/reservations", {
        method: "POST",
        headers: { "content-type": "application/json", "idempotency-key": idemKey },
        body: JSON.stringify({
          tableId: 2,
          date: wednesdayDate,
          time: "19:00",
          guests: 2,
          firstName: "Alice",
          lastName: "One",
          email: `alice${TEST_DOMAIN}`,
        }),
      })
    );
    expect(res1.status).toBe(201);

    // Reusing the same idempotency key for a DIFFERENT customer/table must fail with 409
    const res2 = await publicReservationPost(
      new NextRequest("http://localhost:3000/api/reservations", {
        method: "POST",
        headers: { "content-type": "application/json", "idempotency-key": idemKey },
        body: JSON.stringify({
          tableId: 3,
          date: wednesdayDate,
          time: "19:00",
          guests: 2,
          firstName: "Bob",
          lastName: "Two",
          email: `bob${TEST_DOMAIN}`,
        }),
      })
    );
    expect(res2.status).toBe(409);

    // Audit log contains login & admin events and no passwords/tokens
    const auditRes = await adminAuditGet(
      makeAuthedReq("http://localhost:3000/api/admin/audit-logs?page=1&pageSize=20", adminCookie)
    );
    expect(auditRes.status).toBe(200);
    const auditText = await auditRes.text();
    expect(auditText).toContain("ADMIN_LOGIN_SUCCESS");
    expect(auditText).not.toContain(TEST_PASS);
  });
});
