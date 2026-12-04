import { describe, it, expect, beforeAll, beforeEach, afterAll } from "vitest";
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import { ADMIN_SESSION_COOKIE } from "@/lib/auth/session";
import { formatZonedDate, getZonedDayOfWeek } from "@/lib/config/restaurant";
import { resetRateLimitsForTests } from "@/lib/security/rateLimit";
import {
  clearPreviewEmails,
  getEmailProvider,
  getPreviewEmails,
  setEmailProviderForTests,
  SMTPEmailProvider,
} from "./provider";
import {
  processNotificationOutbox,
  retryOutboxNotification,
} from "./outbox";
import {
  createReservation,
  rescheduleReservation,
  cancelReservation,
} from "@/lib/reservations/service";
import { POST as loginRoute } from "@/app/api/admin/auth/login/route";
import {
  GET as adminNotificationsGet,
  POST as adminNotificationsPost,
} from "@/app/api/admin/notifications/route";
import { POST as manageCancelPost } from "@/app/api/reservations/manage/cancel/route";

const TEST_DOMAIN = "@test-phase4.asthetics.local";
const ADMIN_EMAIL = `notif-admin${TEST_DOMAIN}`;
const STAFF_EMAIL = `notif-staff${TEST_DOMAIN}`;
const TEST_PASS = "Asthetics#Phase4Test!2026";

function nextFutureDate(targetDayOfWeek: number): string {
  const d = new Date(Date.now() + 7 * 86_400_000); // 7 days ahead -> reminder > 24h in future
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
  init?: { method?: string; body?: unknown }
): NextRequest {
  return new NextRequest(url, {
    method: init?.method ?? "GET",
    headers: {
      ...(init?.body ? { "content-type": "application/json" } : {}),
      cookie: `${ADMIN_SESSION_COOKIE}=${cookieValue}`,
    },
    ...(init?.body ? { body: JSON.stringify(init.body) } : {}),
  });
}

async function cleanupPhase4() {
  const custs = await db.customer.findMany({
    where: { email: { endsWith: TEST_DOMAIN } },
    select: { id: true },
  });
  const custIds = custs.map((c) => c.id);
  if (custIds.length > 0) {
    const resIds = (
      await db.reservation.findMany({
        where: { customerId: { in: custIds } },
        select: { id: true },
      })
    ).map((r) => r.id);
    if (resIds.length > 0) {
      await db.notificationOutbox.deleteMany({
        where: { reservationId: { in: resIds } },
      });
      await db.reservation.deleteMany({ where: { id: { in: resIds } } });
    }
    await db.customer.deleteMany({ where: { id: { in: custIds } } });
  }
  await db.auditLog.deleteMany({ where: { actorEmail: { endsWith: TEST_DOMAIN } } });
}

describe("Phase 4: Transactional Emails & Notification Outbox", () => {
  const fridayDate = nextFutureDate(5);
  const saturdayDate = nextFutureDate(6);
  let adminCookie = "";
  let staffCookie = "";

  beforeAll(async () => {
    await cleanupPhase4();
    const passwordHash = hashPassword(TEST_PASS);
    await db.adminUser.upsert({
      where: { email: ADMIN_EMAIL },
      create: { email: ADMIN_EMAIL, name: "Notif Admin", passwordHash, role: "ADMIN", isActive: true },
      update: { passwordHash, role: "ADMIN", isActive: true },
    });
    await db.adminUser.upsert({
      where: { email: STAFF_EMAIL },
      create: { email: STAFF_EMAIL, name: "Notif Staff", passwordHash, role: "STAFF", isActive: true },
      update: { passwordHash, role: "STAFF", isActive: true },
    });
  });

  beforeEach(async () => {
    resetRateLimitsForTests();
    await db.rateLimitBucket.deleteMany({
      where: { key: { startsWith: "admin_login:" } },
    });
    clearPreviewEmails();
    setEmailProviderForTests(null);
    process.env.EMAIL_MODE = "preview";
    process.env.STAFF_NOTIFICATION_EMAIL = `concierge${TEST_DOMAIN}`;
    await cleanupPhase4();

    const adminLogin = await loginRoute(
      new NextRequest("http://localhost:3000/api/admin/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: ADMIN_EMAIL, password: TEST_PASS }),
      })
    );
    adminCookie = adminLogin.cookies.get(ADMIN_SESSION_COOKIE)!.value;

    const staffLogin = await loginRoute(
      new NextRequest("http://localhost:3000/api/admin/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: STAFF_EMAIL, password: TEST_PASS }),
      })
    );
    staffCookie = staffLogin.cookies.get(ADMIN_SESSION_COOKIE)!.value;
  });

  afterAll(async () => {
    setEmailProviderForTests(null);
    await cleanupPhase4();
    await db.adminUser.deleteMany({ where: { email: { endsWith: TEST_DOMAIN } } });
    await db.$disconnect();
  });

  it("atomically enqueues confirmation, staff alert, and future reminder; renders secure link without token leakage", async () => {
    const guestEmail = `guest1${TEST_DOMAIN}`;
    const booking = await createReservation({
      tableId: 4,
      seatCode: "T04-S01",
      date: fridayDate,
      time: "19:00",
      guests: 2,
      firstName: "Ananya",
      lastName: "Roy",
      email: guestEmail,
    });

    const outboxRows = await db.notificationOutbox.findMany({
      where: { reservation: { bookingReference: booking.bookingReference } },
      orderBy: { type: "asc" },
    });

    expect(outboxRows.map((r) => r.type).sort()).toEqual([
      "RESERVATION_CONFIRMATION",
      "RESERVATION_REMINDER",
      "STAFF_NEW_RESERVATION",
    ]);

    // Raw cancellationToken must NEVER appear in outbox payload
    const outboxText = JSON.stringify(outboxRows);
    expect(outboxText).not.toContain(booking.cancellationToken!);

    // Concurrent worker execution must send each due notification exactly once (reminder is in future)
    const [w1, w2] = await Promise.all([
      processNotificationOutbox({ workerId: "w1" }),
      processNotificationOutbox({ workerId: "w2" }),
    ]);

    expect(w1.sent + w2.sent).toBeGreaterThanOrEqual(2); // confirmation + staff alert
    const previews = getPreviewEmails().filter(
      (e) => e.to === guestEmail || e.to === `concierge${TEST_DOMAIN}`
    );
    expect(previews.filter((e) => e.to === guestEmail)).toHaveLength(1);
    expect(previews.filter((e) => e.to === `concierge${TEST_DOMAIN}`).length).toBeGreaterThanOrEqual(1);

    const customerEmail = previews.find((e) => e.to === guestEmail)!;
    expect(customerEmail.html).toContain("THE ASTHETICS");
    expect(customerEmail.html).toContain(booking.bookingReference);
    expect(customerEmail.html).toContain("/reservations/manage?ref=");
    expect(customerEmail.html).not.toContain(booking.cancellationToken!);
    expect(customerEmail.text).toContain(booking.bookingReference);
  });

  it("keeps reservation committed when email delivery fails, applies exponential backoff, and supports retry", async () => {
    setEmailProviderForTests({
      name: "mock",
      async send() {
        throw new Error("SMTP timeout Bearer re_secret_12345");
      },
    });

    const booking = await createReservation({
      tableId: 6,
      date: fridayDate,
      time: "19:00",
      guests: 2,
      firstName: "Vikram",
      lastName: "Das",
      email: `vikram${TEST_DOMAIN}`,
    });

    const res = await processNotificationOutbox();
    expect(res.failed).toBeGreaterThanOrEqual(2);

    // Reservation remains CONFIRMED despite email failure
    const dbRes = await db.reservation.findUnique({
      where: { bookingReference: booking.bookingReference },
    });
    expect(dbRes?.status).toBe("CONFIRMED");

    const failedRow = await db.notificationOutbox.findFirst({
      where: {
        reservationId: dbRes!.id,
        type: "RESERVATION_CONFIRMATION",
      },
    });
    expect(failedRow?.status).toBe("FAILED");
    expect(failedRow?.attempts).toBe(1);
    expect(failedRow?.nextAttemptAt.getTime()).toBeGreaterThan(Date.now());
    expect(failedRow?.lastError).not.toContain("re_secret_12345");

    // Restore healthy preview provider and retry via helper
    setEmailProviderForTests(null);
    await retryOutboxNotification(failedRow!.id);
    const retryRes = await processNotificationOutbox();
    expect(retryRes.sent).toBeGreaterThanOrEqual(1);

    const retriedRow = await db.notificationOutbox.findUnique({
      where: { id: failedRow!.id },
    });
    expect(retriedRow?.status).toBe("SENT");
  });

  it("updates reminder schedule on reschedule and cancels pending reminders on cancellation", async () => {
    const booking = await createReservation({
      tableId: 8,
      date: fridayDate,
      time: "19:00",
      guests: 2,
      firstName: "Sara",
      lastName: "Ali",
      email: `sara${TEST_DOMAIN}`,
    });

    const dbRes = await db.reservation.findUnique({
      where: { bookingReference: booking.bookingReference },
    });

    // Reschedule to Saturday -> old reminder cancelled, new reminder + rescheduled email queued
    await rescheduleReservation({
      reservationId: dbRes!.id,
      tableId: 8,
      date: saturdayDate,
      time: "20:00",
      guests: 2,
    });

    const afterResched = await db.notificationOutbox.findMany({
      where: { reservationId: dbRes!.id },
      orderBy: { createdAt: "asc" },
    });
    const remindersAfterResched = afterResched.filter(
      (r) => r.type === "RESERVATION_REMINDER"
    );
    expect(remindersAfterResched.filter((r) => r.status === "CANCELLED")).toHaveLength(1);
    expect(remindersAfterResched.filter((r) => r.status === "PENDING")).toHaveLength(1);
    expect(
      afterResched.some((r) => r.type === "RESERVATION_RESCHEDULED")
    ).toBe(true);

    // Cancel via raw cancellationToken -> remaining reminder cancelled, cancellation email queued
    await cancelReservation({
      bookingReference: booking.bookingReference,
      cancellationToken: booking.cancellationToken!,
    });

    const afterCancel = await db.notificationOutbox.findMany({
      where: { reservationId: dbRes!.id },
    });
    expect(
      afterCancel.filter(
        (r) => r.type === "RESERVATION_REMINDER" && r.status === "PENDING"
      )
    ).toHaveLength(0);
    expect(
      afterCancel.some((r) => r.type === "RESERVATION_CANCELLATION")
    ).toBe(true);
  });

  it("cancels safely via signed email manage link POST and rejects tampered tokens", async () => {
    const booking = await createReservation({
      tableId: 9,
      date: fridayDate,
      time: "19:00",
      guests: 2,
      firstName: "Kabir",
      lastName: "Joshi",
      email: `kabir${TEST_DOMAIN}`,
    });

    await processNotificationOutbox();
    const email = getPreviewEmails().find((e) => e.to === `kabir${TEST_DOMAIN}`)!;
    const match = email.text.match(/m=([^\s]+)/);
    expect(match).not.toBeNull();
    const manageToken = decodeURIComponent(match![1]);

    // Tampered token -> 403
    const badRes = await manageCancelPost(
      new NextRequest("http://localhost:3000/api/reservations/manage/cancel", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          bookingReference: booking.bookingReference,
          manageToken: `${manageToken}tampered`,
        }),
      })
    );
    expect(badRes.status).toBe(403);

    // Valid token -> cancels reservation
    const okRes = await manageCancelPost(
      new NextRequest("http://localhost:3000/api/reservations/manage/cancel", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          bookingReference: booking.bookingReference,
          manageToken,
        }),
      })
    );
    expect(okRes.status).toBe(200);
    expect((await okRes.json()).data.status).toBe("CANCELLED");
  });

  it("enforces RBAC and audit logging on /api/admin/notifications", async () => {
    // STAFF can read outbox
    const staffGet = await adminNotificationsGet(
      makeAuthedReq("http://localhost:3000/api/admin/notifications", staffCookie)
    );
    expect(staffGet.status).toBe(200);

    // STAFF cannot trigger outbox processing -> 403
    const staffPost = await adminNotificationsPost(
      makeAuthedReq("http://localhost:3000/api/admin/notifications", staffCookie, {
        method: "POST",
        body: { action: "process" },
      })
    );
    expect(staffPost.status).toBe(403);

    // ADMIN can trigger processing and audit log is created
    const adminPost = await adminNotificationsPost(
      makeAuthedReq("http://localhost:3000/api/admin/notifications", adminCookie, {
        method: "POST",
        body: { action: "process" },
      })
    );
    expect(adminPost.status).toBe(200);

    const audit = await db.auditLog.findFirst({
      where: {
        actorEmail: ADMIN_EMAIL,
        action: "NOTIFICATION_OUTBOX_PROCESSED",
      },
    });
    expect(audit).not.toBeNull();
  });

  it("supports SMTPEmailProvider via EMAIL_MODE=smtp with recipient allowlist and header sanitization", async () => {
    const prevMode = process.env.EMAIL_MODE;
    const prevRecipientMode = process.env.EMAIL_RECIPIENT_MODE;
    const prevHost = process.env.SMTP_HOST;
    const prevUser = process.env.SMTP_USER;
    const prevPass = process.env.SMTP_PASSWORD;
    const prevAllow = process.env.EMAIL_ALLOWED_RECIPIENTS;

    try {
      process.env.EMAIL_MODE = "smtp";
      process.env.EMAIL_RECIPIENT_MODE = "restricted";
      process.env.SMTP_HOST = "smtp.gmail.com";
      process.env.SMTP_USER = "owner@gmail.com";
      process.env.SMTP_PASSWORD = "app-password-test";
      process.env.EMAIL_ALLOWED_RECIPIENTS = "authorized@gmail.com";

      const selected = getEmailProvider();
      expect(selected.name).toBe("smtp");

      const sentPayloads: Array<Record<string, unknown>> = [];
      const mockTransporter = {
        sendMail: async (mail: Record<string, unknown>) => {
          sentPayloads.push(mail);
          return { messageId: "<smtp-msg-1@gmail.com>" };
        },
      };

      const provider = new SMTPEmailProvider(
        {
          host: "smtp.gmail.com",
          port: 465,
          secure: true,
          user: "owner@gmail.com",
          pass: "app-password-test",
          from: "THE ASTHETICS <owner@gmail.com>",
        },
        mockTransporter as unknown as import("nodemailer").Transporter
      );

      const ok = await provider.send({
        to: "authorized@gmail.com",
        subject: "Confirmed\r\nInjected: bad",
        html: "<p>Hello</p>",
        text: "Hello",
        idempotencyKey: "smtp-test-1",
      });
      expect(ok.provider).toBe("smtp");
      expect(ok.messageId).toBe("<smtp-msg-1@gmail.com>");
      expect(sentPayloads[0].subject).toBe("Confirmed Injected: bad");

      await expect(
        provider.send({
          to: "unauthorized@example.com",
          subject: "Blocked",
          html: "<p>Blocked</p>",
          text: "Blocked",
          idempotencyKey: "smtp-test-2",
        })
      ).rejects.toThrow("EMAIL_RECIPIENT_MODE=restricted");

      // Public mode allows any valid customer email even if EMAIL_ALLOWED_RECIPIENTS is set
      process.env.EMAIL_RECIPIENT_MODE = "public";
      const publicOk = await provider.send({
        to: "customer@example.com",
        subject: "Public Confirmed",
        html: "<p>Public</p>",
        text: "Public",
        idempotencyKey: "smtp-test-3",
      });
      expect(publicOk.provider).toBe("smtp");
      expect(sentPayloads[1].to).toBe("customer@example.com");
    } finally {
      process.env.EMAIL_MODE = prevMode;
      process.env.EMAIL_RECIPIENT_MODE = prevRecipientMode;
      process.env.SMTP_HOST = prevHost;
      process.env.SMTP_USER = prevUser;
      process.env.SMTP_PASSWORD = prevPass;
      process.env.EMAIL_ALLOWED_RECIPIENTS = prevAllow;
    }
  });

  it("enforces EMAIL_DAILY_LIMIT atomically across simultaneous workers without exceeding the cap", async () => {
    const prevDailyLimit = process.env.EMAIL_DAILY_LIMIT;
    const todayKey = `email_daily_limit:${new Date().toISOString().slice(0, 10)}`;
    await db.rateLimitBucket.deleteMany({ where: { key: todayKey } });

    process.env.EMAIL_DAILY_LIMIT = "2";
    let sendCalls = 0;
    setEmailProviderForTests({
      name: "smtp",
      async send(msg) {
        sendCalls += 1;
        await new Promise((r) => setTimeout(r, 15));
        return { provider: "smtp", messageId: `<concurrent-${msg.idempotencyKey}@test>` };
      },
    });

    try {
      const now = new Date();
      for (let i = 0; i < 5; i++) {
        await db.notificationOutbox.create({
          data: {
            type: "RESERVATION_CONFIRMATION",
            recipientEmail: `quota-${i}${TEST_DOMAIN}`,
            subject: `Quota Test ${i}`,
            status: "PENDING",
            idempotencyKey: `notif:quota-test-${Date.now()}-${i}`,
            nextAttemptAt: now,
            payload: {
              type: "RESERVATION_CONFIRMATION",
              bookingReference: `AST-Q${i}000`,
              guestName: `Guest ${i}`,
              tableNumber: "T01",
              zoneName: "Dining Hall",
              date: fridayDate,
              time: "19:00",
              timezone: "Asia/Kolkata",
              durationMinutes: 120,
              guests: 2,
            },
          },
        });
      }

      const results = await Promise.all([
        processNotificationOutbox({ workerId: "quota-w1", batchSize: 2 }),
        processNotificationOutbox({ workerId: "quota-w2", batchSize: 2 }),
        processNotificationOutbox({ workerId: "quota-w3", batchSize: 2 }),
      ]);

      const totalSent = results.reduce((s, r) => s + r.sent, 0);
      const totalFailed = results.reduce((s, r) => s + r.failed, 0);
      expect(totalSent).toBe(2);
      expect(totalFailed).toBe(3);
      expect(sendCalls).toBe(2);
    } finally {
      setEmailProviderForTests(null);
      if (prevDailyLimit === undefined) delete process.env.EMAIL_DAILY_LIMIT;
      else process.env.EMAIL_DAILY_LIMIT = prevDailyLimit;
      await db.rateLimitBucket.deleteMany({ where: { key: todayKey } });
    }
  });
});
