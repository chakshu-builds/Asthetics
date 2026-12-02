import type { NextRequest } from "next/server";
import { db } from "@/lib/db";

interface RateBucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, RateBucket>();

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

/**
 * In-memory sliding-reset rate limiter per (scope + clientKey).
 */
export function checkRateLimit(
  scope: string,
  clientKey: string,
  maxRequests: number,
  windowMs: number
): RateLimitResult {
  const now = Date.now();
  const key = `${scope}:${clientKey}`;
  const existing = buckets.get(key);

  if (!existing || existing.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return {
      allowed: true,
      remaining: Math.max(0, maxRequests - 1),
      retryAfterSeconds: 0,
    };
  }

  if (existing.count >= maxRequests) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }

  existing.count += 1;
  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - existing.count),
    retryAfterSeconds: 0,
  };
}

/**
 * PostgreSQL-backed persistent rate limiter for multi-instance production deployments.
 * Uses an atomic UPSERT on `rate_limits`.
 */
export async function checkPersistentRateLimit(
  scope: string,
  clientKey: string,
  maxRequests: number,
  windowMs: number
): Promise<RateLimitResult> {
  const key = `${scope}:${clientKey}`;
  const now = new Date();
  const nextReset = new Date(now.getTime() + windowMs);

  const rows = await db.$queryRaw<Array<{ count: number; resetAt: Date }>>`
    INSERT INTO "rate_limits" ("key", "count", "resetAt", "updatedAt")
    VALUES (${key}, 1, ${nextReset}, ${now})
    ON CONFLICT ("key") DO UPDATE
    SET
      "count" = CASE
        WHEN "rate_limits"."resetAt" <= ${now} THEN 1
        ELSE "rate_limits"."count" + 1
      END,
      "resetAt" = CASE
        WHEN "rate_limits"."resetAt" <= ${now} THEN ${nextReset}
        ELSE "rate_limits"."resetAt"
      END,
      "updatedAt" = ${now}
    RETURNING "count", "resetAt";
  `;

  const row = rows[0];
  if (!row || row.count <= maxRequests) {
    return {
      allowed: true,
      remaining: Math.max(0, maxRequests - (row?.count ?? 1)),
      retryAfterSeconds: 0,
    };
  }

  return {
    allowed: false,
    remaining: 0,
    retryAfterSeconds: Math.max(
      1,
      Math.ceil((new Date(row.resetAt).getTime() - now.getTime()) / 1000)
    ),
  };
}

/**
 * Extracts client IP safely. Only trusts X-Forwarded-For / X-Real-IP when
 * TRUST_PROXY=true (prevents header spoofing to bypass rate limits).
 */
export function getClientIp(req: NextRequest): string {
  if (process.env.TRUST_PROXY === "true") {
    const forwarded = req.headers.get("x-forwarded-for");
    if (forwarded) {
      const first = forwarded.split(",")[0]?.trim();
      if (first) return first;
    }
    const realIp = req.headers.get("x-real-ip")?.trim();
    if (realIp) return realIp;
  }
  return "direct";
}

export function resetRateLimitsForTests(): void {
  buckets.clear();
}
