import { describe, it, expect, beforeAll, beforeEach, afterAll } from "vitest";
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import { ADMIN_SESSION_COOKIE, verifyCsrfOrigin } from "@/lib/auth/session";
import { validateProductionEnv } from "@/lib/config/env";
import { generateBookingReference } from "@/lib/reservations/tokens";
import { readJsonBodyWithLimit } from "./http";
import {
  checkPersistentRateLimit,
  checkRateLimit,
  getClientIp,
  pruneExpiredInMemoryBuckets,
  pruneExpiredPersistentRateLimits,
  resetRateLimitsForTests,
} from "./rateLimit";
import { POST as loginRoute } from "@/app/api/admin/auth/login/route";
import { POST as logoutRoute } from "@/app/api/admin/auth/logout/route";
import { GET as meRoute } from "@/app/api/admin/auth/me/route";
import { POST as publicReservationPost } from "@/app/api/reservations/route";
import { POST as manageCancelPost } from "@/app/api/reservations/manage/cancel/route";
import { POST as adminReservationPost } from "@/app/api/admin/reservations/route";

const TEST_DOMAIN = "@test-sec.asthetics.local";
const SEC_ADMIN_EMAIL = `sec-admin${TEST_DOMAIN}`;
const SEC_PASS = "Asthetics#SecurityTest!2026";

describe("Phase 5: Security & Reliability Regression Suite", () => {
  beforeAll(async () => {
    const passwordHash = hashPassword(SEC_PASS);
    await db.adminUser.upsert({
      where: { email: SEC_ADMIN_EMAIL },
      create: {
        email: SEC_ADMIN_EMAIL,
        name: "Sec Admin",
        passwordHash,
        role: "ADMIN",
        isActive: true,
      },
      update: { passwordHash, role: "ADMIN", isActive: true, tokenVersion: 1 },
    });
  });

  beforeEach(async () => {
    resetRateLimitsForTests();
    await db.rateLimitBucket.deleteMany({
      where: {
        OR: [
          { key: { startsWith: "sec_test:" } },
          { key: { contains: SEC_ADMIN_EMAIL } },
        ],
      },
    });
  });

  afterAll(async () => {
    await db.rateLimitBucket.deleteMany({
      where: {
        OR: [
          { key: { startsWith: "sec_test:" } },
          { key: { contains: SEC_ADMIN_EMAIL } },
          { key: { contains: "bruteforce-" } },
        ],
      },
    });
    await db.auditLog.deleteMany({ where: { actorEmail: SEC_ADMIN_EMAIL } });
    await db.adminUser.deleteMany({ where: { email: SEC_ADMIN_EMAIL } });
    await db.$disconnect();
  });

  it("revokes JWT session server-side immediately upon logout (tokenVersion bump)", async () => {
    const loginRes = await loginRoute(
      new NextRequest("http://localhost:3000/api/admin/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: SEC_ADMIN_EMAIL, password: SEC_PASS }),
      })
    );
    expect(loginRes.status).toBe(200);
    const jwtCookie = loginRes.cookies.get(ADMIN_SESSION_COOKIE)!.value;

    // Works before logout
    const meBefore = await meRoute(
      new NextRequest("http://localhost:3000/api/admin/auth/me", {
        headers: { cookie: `${ADMIN_SESSION_COOKIE}=${jwtCookie}` },
      })
    );
    expect(meBefore.status).toBe(200);

    // Logout increments tokenVersion in DB
    const outRes = await logoutRoute(
      new NextRequest("http://localhost:3000/api/admin/auth/logout", {
        method: "POST",
        headers: { cookie: `${ADMIN_SESSION_COOKIE}=${jwtCookie}` },
      })
    );
    expect(outRes.status).toBe(200);

    // Replaying the stolen JWT after logout MUST fail with 401
    const meAfter = await meRoute(
      new NextRequest("http://localhost:3000/api/admin/auth/me", {
        headers: { cookie: `${ADMIN_SESSION_COOKIE}=${jwtCookie}` },
      })
    );
    expect(meAfter.status).toBe(401);
  });

  it("blocks cross-origin CSRF attempts on mutating admin routes", async () => {
    const loginRes = await loginRoute(
      new NextRequest("http://localhost:3000/api/admin/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: SEC_ADMIN_EMAIL, password: SEC_PASS }),
      })
    );
    const jwtCookie = loginRes.cookies.get(ADMIN_SESSION_COOKIE)!.value;

    const csrfAttempt = await adminReservationPost(
      new NextRequest("http://localhost:3000/api/admin/reservations", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          host: "localhost:3000",
          origin: "https://evil-attacker.example",
          cookie: `${ADMIN_SESSION_COOKIE}=${jwtCookie}`,
        },
        body: JSON.stringify({ tableId: 1 }),
      })
    );
    expect(csrfAttempt.status).toBe(403);
    expect((await csrfAttempt.json()).code).toBe("CSRF_FORBIDDEN");
  });

  it("enforces brute-force login rate limiting (429 after 5 failed attempts)", async () => {
    for (let i = 0; i < 5; i++) {
      const res = await loginRoute(
        new NextRequest("http://localhost:3000/api/admin/auth/login", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ email: SEC_ADMIN_EMAIL, password: "wrong-pass" }),
        })
      );
      expect(res.status).toBe(401);
    }

    const blocked = await loginRoute(
      new NextRequest("http://localhost:3000/api/admin/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: SEC_ADMIN_EMAIL, password: SEC_PASS }),
      })
    );
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("retry-after")).toBeTruthy();
  });

  it("ignores spoofed X-Forwarded-For unless TRUST_PROXY=true", () => {
    const prev = process.env.TRUST_PROXY;
    process.env.TRUST_PROXY = "false";
    const req = new NextRequest("http://localhost:3000/api/availability", {
      headers: { "x-forwarded-for": "203.0.113.99" },
    });
    expect(getClientIp(req)).toBe("direct");

    process.env.TRUST_PROXY = "true";
    expect(getClientIp(req)).toBe("203.0.113.99");
    process.env.TRUST_PROXY = prev;
  });

  it("rejects oversized JSON payloads with 413 Payload Too Large", async () => {
    const hugeBody = JSON.stringify({
      tableId: 1,
      date: "2027-06-01",
      time: "19:00",
      guests: 2,
      firstName: "A",
      lastName: "B",
      email: "a@b.com",
      specialRequests: "x".repeat(25_000),
    });

    const res = await publicReservationPost(
      new NextRequest("http://localhost:3000/api/reservations", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: hugeBody,
      })
    );
    expect(res.status).toBe(413);
    expect((await res.json()).code).toBe("PAYLOAD_TOO_LARGE");
  });

  it("supports PostgreSQL-backed persistent rate limiting", async () => {
    const key = `client-${Date.now()}`;
    const r1 = await checkPersistentRateLimit("sec_test", key, 2, 60_000);
    const r2 = await checkPersistentRateLimit("sec_test", key, 2, 60_000);
    const r3 = await checkPersistentRateLimit("sec_test", key, 2, 60_000);

    expect(r1.allowed).toBe(true);
    expect(r2.allowed).toBe(true);
    expect(r3.allowed).toBe(false);
    expect(r3.retryAfterSeconds).toBeGreaterThan(0);
  });

  it("enforces PostgreSQL-backed persistent rate limiting on admin login across in-memory resets", async () => {
    const email = `bruteforce-${Date.now()}${TEST_DOMAIN}`;
    const ip = "203.0.113.42";

    for (let i = 0; i < 5; i++) {
      const attempt = await loginRoute(
        new NextRequest("http://localhost:3000/api/admin/auth/login", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-forwarded-for": ip,
          },
          body: JSON.stringify({ email, password: "WrongPassword#123" }),
        })
      );
      expect(attempt.status).toBe(401);
    }

    // Clear in-memory rate-limit map to simulate a fresh serverless instance
    resetRateLimitsForTests();

    const blocked = await loginRoute(
      new NextRequest("http://localhost:3000/api/admin/auth/login", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": ip,
        },
        body: JSON.stringify({ email, password: "WrongPassword#123" }),
      })
    );
    expect(blocked.status).toBe(429);
    expect((await blocked.json()).code).toBe("RATE_LIMITED");
    expect(Number(blocked.headers.get("retry-after"))).toBeGreaterThan(0);
  });

  it("validates production environment requirements", () => {
    const bad = validateProductionEnv({
      NODE_ENV: "production",
      DATABASE_URL: "",
      ADMIN_SESSION_SECRET: "short",
      EMAIL_MODE: "resend",
    });
    expect(bad.valid).toBe(false);
    expect(bad.errors.length).toBeGreaterThanOrEqual(3);

    const good = validateProductionEnv({
      NODE_ENV: "production",
      DATABASE_URL: "postgresql://u:p@localhost:5432/db",
      ADMIN_SESSION_SECRET: "a".repeat(32),
      RESERVATION_LINK_SECRET: "b".repeat(32),
      EMAIL_MODE: "resend",
      RESEND_API_KEY: "re_live_123",
    });
    expect(good.valid).toBe(true);
    expect(good.errors).toHaveLength(0);
  });

  it("generates unbiased booking references using valid alphabet characters", () => {
    for (let i = 0; i < 100; i++) {
      const ref = generateBookingReference();
      expect(ref).toMatch(/^AST-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/);
    }
  });

  it("rejects oversized JSON payloads on /api/reservations/manage/cancel with 413", async () => {
    const hugeBody = JSON.stringify({
      bookingReference: "AST-7K4M9P",
      manageToken: "x".repeat(10_000),
    });

    const res = await manageCancelPost(
      new NextRequest("http://localhost:3000/api/reservations/manage/cancel", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": "203.0.113.88",
        },
        body: hugeBody,
      })
    );
    expect(res.status).toBe(413);
    expect((await res.json()).code).toBe("PAYLOAD_TOO_LARGE");
  });

  it("enforces streaming byte limits when Content-Length header is omitted", async () => {
    const encoder = new TextEncoder();
    let chunksSent = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        chunksSent += 1;
        controller.enqueue(encoder.encode("a".repeat(2048)));
        if (chunksSent >= 20) {
          controller.close();
        }
      },
    });

    const req = new NextRequest("http://localhost:3000/api/reservations", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: stream,
      duplex: "half",
    } as unknown as ConstructorParameters<typeof NextRequest>[1]);

    await expect(readJsonBodyWithLimit(req, 4096)).rejects.toMatchObject({
      name: "RequestBodyError",
      code: "PAYLOAD_TOO_LARGE",
      statusCode: 413,
    });
    expect(chunksSent).toBeLessThan(20);
  });

  it("prunes expired in-memory and PostgreSQL rate-limit entries safely", async () => {
    const expiredKey = `expired-${Date.now()}`;
    const activeKey = `active-${Date.now()}`;

    checkRateLimit("sec_test", expiredKey, 5, 1);
    checkRateLimit("sec_test", activeKey, 5, 60_000);
    const removedMem = pruneExpiredInMemoryBuckets(Date.now() + 50);
    expect(removedMem).toBeGreaterThanOrEqual(1);
    expect(checkRateLimit("sec_test", activeKey, 5, 60_000).remaining).toBe(3);

    await db.rateLimitBucket.create({
      data: {
        key: `sec_test:${expiredKey}`,
        count: 1,
        resetAt: new Date(Date.now() - 10_000),
      },
    });
    await checkPersistentRateLimit("sec_test", activeKey, 5, 60_000);

    const removedDb = await pruneExpiredPersistentRateLimits(new Date());
    expect(removedDb).toBeGreaterThanOrEqual(1);

    const stillActive = await db.rateLimitBucket.findUnique({
      where: { key: `sec_test:${activeKey}` },
    });
    expect(stillActive).not.toBeNull();
  });

  it("identifies client IP safely for Vercel vs untrusted proxy headers and blocks cross-site Sec-Fetch-Site", () => {
    const prevVercel = process.env.VERCEL;
    const prevTrust = process.env.TRUST_PROXY;
    try {
      delete process.env.VERCEL;
      delete process.env.TRUST_PROXY;
      const untrustedReq = new NextRequest("http://localhost:3000/api/reservations", {
        headers: {
          "x-forwarded-for": "1.2.3.4",
          "x-real-ip": "5.6.7.8",
        },
      });
      expect(getClientIp(untrustedReq)).toBe("direct");

      process.env.VERCEL = "1";
      const vercelReq = new NextRequest("http://localhost:3000/api/reservations", {
        headers: {
          "x-forwarded-for": "9.9.9.9",
          "x-vercel-forwarded-for": "198.51.100.22, 10.0.0.1",
          "x-real-ip": "198.51.100.10",
        },
      });
      expect(getClientIp(vercelReq)).toBe("198.51.100.10");

      const crossSiteReq = new NextRequest("http://localhost:3000/api/admin/config", {
        method: "PATCH",
        headers: {
          host: "localhost:3000",
          "sec-fetch-site": "cross-site",
        },
      });
      expect(verifyCsrfOrigin(crossSiteReq)).toBe(false);
    } finally {
      if (prevVercel === undefined) delete process.env.VERCEL;
      else process.env.VERCEL = prevVercel;
      if (prevTrust === undefined) delete process.env.TRUST_PROXY;
      else process.env.TRUST_PROXY = prevTrust;
    }
  });
});
