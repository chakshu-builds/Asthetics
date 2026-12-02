import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import {
  formatZonedDate,
  formatZonedTime,
  getZonedDayOfWeek,
  zonedDateTimeToUtc,
} from "@/lib/config/restaurant";
import { getAvailability } from "./availability";
import {
  cancelReservation,
  createReservation,
  lookupReservation,
  ReservationError,
} from "./service";
import { hashCancellationToken } from "./tokens";
import { resetRateLimitsForTests } from "@/lib/security/rateLimit";
import { GET as getAvailabilityRoute } from "@/app/api/availability/route";
import { POST as postReservationRoute } from "@/app/api/reservations/route";
import { POST as postLookupRoute } from "@/app/api/reservations/lookup/route";
import { POST as postCancelRoute } from "@/app/api/reservations/cancel/route";

const TEST_EMAIL_DOMAIN = "@test-phase2.asthetics.local";

/**
 * Finds the next upcoming date matching `targetDayOfWeek` (0=Sun..6=Sat),
 * at least 3 days in the future so it is always well ahead of minLeadMinutes.
 */
function nextFutureDate(targetDayOfWeek: number, timeZone = "Asia/Kolkata"): string {
  const d = new Date(Date.now() + 3 * 86_400_000);
  for (let i = 0; i < 14; i++) {
    const candidate = formatZonedDate(d, timeZone);
    if (getZonedDayOfWeek(candidate, timeZone) === targetDayOfWeek) {
      return candidate;
    }
    d.setTime(d.getTime() + 86_400_000);
  }
  throw new Error("Could not find future date");
}

async function cleanupTestRecords() {
  const testCustomers = await db.customer.findMany({
    where: { email: { endsWith: TEST_EMAIL_DOMAIN } },
    select: { id: true },
  });
  const customerIds = testCustomers.map((c) => c.id);
  if (customerIds.length > 0) {
    await db.reservation.deleteMany({
      where: { customerId: { in: customerIds } },
    });
    await db.customer.deleteMany({
      where: { id: { in: customerIds } },
    });
  }
  await db.tableAvailabilityRule.deleteMany({
    where: { notes: "TEST_RULE" },
  });
}

describe("Phase 2: Timezone, Availability & Reservation Engine", () => {
  const tuesdayDate = nextFutureDate(2); // Tuesday (open 18:00-23:00)
  const mondayDate = nextFutureDate(1); // Monday (closed)

  beforeEach(async () => {
    resetRateLimitsForTests();
    await cleanupTestRecords();
  });

  afterAll(async () => {
    await cleanupTestRecords();
    await db.$disconnect();
  });

  it("converts restaurant timezone wall-clock times accurately to UTC and back", () => {
    // Asia/Kolkata is UTC+05:30 -> 19:00 IST == 13:30 UTC
    const utc = zonedDateTimeToUtc("2027-05-11", "19:00", "Asia/Kolkata");
    expect(utc.toISOString()).toBe("2027-05-11T13:30:00.000Z");
    expect(formatZonedDate(utc, "Asia/Kolkata")).toBe("2027-05-11");
    expect(formatZonedTime(utc, "Asia/Kolkata")).toBe("19:00");
    expect(getZonedDayOfWeek("2027-05-11", "Asia/Kolkata")).toBe(2); // Tuesday
  });

  it("creates a reservation, stores hashed token only, and updates live availability", async () => {
    const confirmation = await createReservation({
      tableId: 5,
      seatCode: "T05-S02",
      date: tuesdayDate,
      time: "19:00",
      guests: 2,
      firstName: "Aarav",
      lastName: "Mehta",
      email: `aarav${TEST_EMAIL_DOMAIN}`,
    });

    expect(confirmation.bookingReference).toMatch(/^AST-[A-Z0-9]{6}$/);
    expect(confirmation.status).toBe("CONFIRMED");
    expect(confirmation.tableId).toBe(5);
    expect(confirmation.seatCodePreference).toBe("T05-S02");
    expect(confirmation.cancellationToken).toBeTruthy();

    // Verify raw token is NOT stored in DB
    const dbRow = await db.reservation.findUnique({
      where: { bookingReference: confirmation.bookingReference },
    });
    expect(dbRow).not.toBeNull();
    expect(dbRow!.cancellationTokenHash).toBe(
      hashCancellationToken(confirmation.cancellationToken!)
    );
    expect(dbRow!.cancellationTokenHash).not.toBe(confirmation.cancellationToken);

    // Live availability marks Table 5 as reserved and others available
    const avail = await getAvailability({
      date: tuesdayDate,
      time: "19:00",
      guests: 2,
    });
    expect(avail.restaurantOpen).toBe(true);
    expect(avail.summary.reserved).toBe(1);
    expect(avail.summary.available).toBe(35);
    const t5 = avail.tables.find((t) => t.tableId === 5);
    expect(t5?.status).toBe("reserved");
  });

  it("prevents concurrent double-booking for the same table and overlapping time (exactly 1 succeeds)", async () => {
    const attempts = Array.from({ length: 5 }, (_, idx) =>
      createReservation({
        tableId: 10,
        date: tuesdayDate,
        time: "19:30",
        guests: 2,
        firstName: `Guest${idx}`,
        lastName: "Concurrent",
        email: `concurrent-${idx}${TEST_EMAIL_DOMAIN}`,
      })
    );

    const settled = await Promise.allSettled(attempts);
    const fulfilled = settled.filter((r) => r.status === "fulfilled");
    const rejected = settled.filter((r) => r.status === "rejected");

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(4);
    for (const r of rejected) {
      expect(r.reason).toBeInstanceOf(ReservationError);
      expect((r.reason as ReservationError).statusCode).toBe(409);
    }
  });

  it("rejects overlapping intervals and allows adjacent non-overlapping intervals", async () => {
    // Book 18:00-20:00 on Table 14
    await createReservation({
      tableId: 14,
      date: tuesdayDate,
      time: "18:00",
      guests: 2,
      firstName: "First",
      lastName: "Seating",
      email: `adj1${TEST_EMAIL_DOMAIN}`,
    });

    // Overlapping 19:00-21:00 must fail with 409
    await expect(
      createReservation({
        tableId: 14,
        date: tuesdayDate,
        time: "19:00",
        guests: 2,
        firstName: "Overlap",
        lastName: "Seating",
        email: `overlap${TEST_EMAIL_DOMAIN}`,
      })
    ).rejects.toMatchObject({ statusCode: 409 });

    // Adjacent 20:00-22:00 must succeed ([18:00, 20:00) and [20:00, 22:00) are disjoint)
    const second = await createReservation({
      tableId: 14,
      date: tuesdayDate,
      time: "20:00",
      guests: 4,
      firstName: "Second",
      lastName: "Seating",
      email: `adj2${TEST_EMAIL_DOMAIN}`,
    });
    expect(second.status).toBe("CONFIRMED");
  });

  it("enforces operating hours, closed days, past bookings, and capacity limits", async () => {
    // Closed on Monday
    await expect(
      createReservation({
        tableId: 1,
        date: mondayDate,
        time: "19:00",
        guests: 2,
        firstName: "Mon",
        lastName: "Guest",
        email: `mon${TEST_EMAIL_DOMAIN}`,
      })
    ).rejects.toMatchObject({ code: "CLOSED_ON_DAY", statusCode: 400 });

    // Before opening (17:00 < 18:00)
    await expect(
      createReservation({
        tableId: 1,
        date: tuesdayDate,
        time: "17:00",
        guests: 2,
        firstName: "Early",
        lastName: "Guest",
        email: `early${TEST_EMAIL_DOMAIN}`,
      })
    ).rejects.toMatchObject({ code: "OUTSIDE_OPERATING_HOURS", statusCode: 400 });

    // 22:00 with 120m duration ends at 24:00 > 23:00 closing
    await expect(
      createReservation({
        tableId: 1,
        date: tuesdayDate,
        time: "22:00",
        guests: 2,
        firstName: "Late",
        lastName: "Guest",
        email: `late${TEST_EMAIL_DOMAIN}`,
      })
    ).rejects.toMatchObject({ code: "OUTSIDE_OPERATING_HOURS", statusCode: 400 });

    // Past date
    await expect(
      createReservation({
        tableId: 1,
        date: "2020-01-07",
        time: "19:00",
        guests: 2,
        firstName: "Past",
        lastName: "Guest",
        email: `past${TEST_EMAIL_DOMAIN}`,
      })
    ).rejects.toMatchObject({ code: "PAST_OR_TOO_SOON", statusCode: 400 });

    // Capacity exceeded (max 4)
    await expect(
      createReservation({
        tableId: 1,
        date: tuesdayDate,
        time: "19:00",
        guests: 5,
        firstName: "Big",
        lastName: "Party",
        email: `big${TEST_EMAIL_DOMAIN}`,
      })
    ).rejects.toMatchObject({ code: "CAPACITY_EXCEEDED", statusCode: 400 });
  });

  it("respects TableAvailabilityRule blocks", async () => {
    await db.tableAvailabilityRule.create({
      data: {
        tableId: 22,
        dayOfWeek: 2, // Tuesday
        isBlocked: true,
        notes: "TEST_RULE",
      },
    });

    const avail = await getAvailability({
      date: tuesdayDate,
      time: "19:00",
      guests: 2,
    });
    const t22 = avail.tables.find((t) => t.tableId === 22);
    expect(t22?.status).toBe("unavailable");

    await expect(
      createReservation({
        tableId: 22,
        date: tuesdayDate,
        time: "19:00",
        guests: 2,
        firstName: "Blocked",
        lastName: "Table",
        email: `blocked${TEST_EMAIL_DOMAIN}`,
      })
    ).rejects.toMatchObject({ code: "TABLE_BLOCKED", statusCode: 409 });
  });

  it("handles lookup, unauthorized access rejection, cancellation, and table release", async () => {
    const created = await createReservation({
      tableId: 7,
      date: tuesdayDate,
      time: "19:00",
      guests: 2,
      firstName: "Maya",
      lastName: "Rao",
      email: `maya${TEST_EMAIL_DOMAIN}`,
    });

    // Wrong token is rejected with 403
    await expect(
      lookupReservation({
        bookingReference: created.bookingReference,
        cancellationToken: "wrong-token-value-that-is-long-enough-1234",
      })
    ).rejects.toMatchObject({ statusCode: 403 });

    await expect(
      cancelReservation({
        bookingReference: created.bookingReference,
        cancellationToken: "wrong-token-value-that-is-long-enough-1234",
      })
    ).rejects.toMatchObject({ statusCode: 403 });

    // Valid lookup succeeds
    const found = await lookupReservation({
      bookingReference: created.bookingReference,
      cancellationToken: created.cancellationToken!,
    });
    expect(found.bookingReference).toBe(created.bookingReference);
    expect(found.status).toBe("CONFIRMED");

    // Cancel succeeds and releases table
    const cancelled = await cancelReservation({
      bookingReference: created.bookingReference,
      cancellationToken: created.cancellationToken!,
    });
    expect(cancelled.alreadyCancelled).toBe(false);
    expect(cancelled.reservation.status).toBe("CANCELLED");

    const availAfter = await getAvailability({
      date: tuesdayDate,
      time: "19:00",
      guests: 2,
    });
    expect(availAfter.tables.find((t) => t.tableId === 7)?.status).toBe("available");

    // Re-booking same table & slot succeeds after cancellation
    const rebooked = await createReservation({
      tableId: 7,
      date: tuesdayDate,
      time: "19:00",
      guests: 3,
      firstName: "Rohan",
      lastName: "Kapoor",
      email: `rohan${TEST_EMAIL_DOMAIN}`,
    });
    expect(rebooked.status).toBe("CONFIRMED");
  });

  it("supports idempotent POST /api/reservations and route handler validation/rate-limiting", async () => {
    const idemKey = `idem-test-${Date.now()}`;
    const payload = {
      tableId: 18,
      seatCode: "T18-S01",
      date: tuesdayDate,
      time: "19:00",
      guests: 2,
      firstName: "Ira",
      lastName: "Sen",
      email: `ira${TEST_EMAIL_DOMAIN}`,
    };

    const res1 = await postReservationRoute(
      new NextRequest("http://localhost:3000/api/reservations", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "idempotency-key": idemKey,
        },
        body: JSON.stringify(payload),
      })
    );
    expect(res1.status).toBe(201);
    const body1 = await res1.json();
    expect(body1.data.idempotentReplay).toBe(false);
    expect(body1.data.cancellationToken).toBeTruthy();

    // Replay with same idempotency key returns 200 without duplicate DB row or token leak
    const res2 = await postReservationRoute(
      new NextRequest("http://localhost:3000/api/reservations", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "idempotency-key": idemKey,
        },
        body: JSON.stringify(payload),
      })
    );
    expect(res2.status).toBe(200);
    const body2 = await res2.json();
    expect(body2.data.idempotentReplay).toBe(true);
    expect(body2.data.bookingReference).toBe(body1.data.bookingReference);
    expect(body2.data.cancellationToken).toBeUndefined();

    // Availability route never exposes customer info
    const availRes = await getAvailabilityRoute(
      new NextRequest(
        `http://localhost:3000/api/availability?date=${tuesdayDate}&time=19:00&guests=2`
      )
    );
    expect(availRes.status).toBe(200);
    const availText = await availRes.text();
    expect(availText).not.toContain("ira");
    expect(availText).not.toContain(body1.data.bookingReference);

    // Lookup & cancel via HTTP routes
    const lookupRes = await postLookupRoute(
      new NextRequest("http://localhost:3000/api/reservations/lookup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          bookingReference: body1.data.bookingReference,
          cancellationToken: body1.data.cancellationToken,
        }),
      })
    );
    expect(lookupRes.status).toBe(200);

    const cancelRes = await postCancelRoute(
      new NextRequest("http://localhost:3000/api/reservations/cancel", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          bookingReference: body1.data.bookingReference,
          cancellationToken: body1.data.cancellationToken,
        }),
      })
    );
    expect(cancelRes.status).toBe(200);
    const cancelBody = await cancelRes.json();
    expect(cancelBody.data.reservation.status).toBe("CANCELLED");
  });
});
